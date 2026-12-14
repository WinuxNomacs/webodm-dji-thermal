"""
DJI's own Thermal SDK in place of dji-thermal-cli's built-in port, where an administrator gives one: the folder
set at deployment in DJI_THERMAL_SDK_DIR (it wins), else the one uploaded on the plugin's page, kept in the
plugin's persistent folder. dji-thermal-cli loads DJI's library only in a child process of its own, so a crash
there fails a photo, never WebODM.

An upload is DJI's zip as downloaded. Only what the plugin needs is kept: the libraries for this system, DJI's
License.txt and one sample image per camera, to check the SDK with. It is checked in a staging folder before it
replaces the SDK in place.

On Windows, the process dji-thermal-cli runs DJI's library in keeps the SDK's folder from being replaced or removed,
and with it the plugin's, which WebODM moves to update the plugin and deletes to remove it. So none outlives its use:
the worker ends its own after each job (used_by_job), the web process its own before replacing the SDK, when the
plugin is disabled (close), and once it was not used for a while (_close_when_idle). Only a job that is measuring
stands in the way, which is said (IN_USE).
"""

import datetime
import json
import os
import platform
import shutil
import tempfile
import threading
import zipfile
from contextlib import contextmanager

from . import portable

ENV = 'DJI_THERMAL_SDK_DIR'
INFO_FILE = 'dji-thermal-sdk.json'      # beside an installed SDK: its version, and where it came from
LICENSE_FILE = 'License.txt'
SAMPLES_DIR = 'samples'
LIB_PREFIX = 'tsdk-core/lib/'
DATASET_PREFIX = 'dataset/'
MAX_EXTRACTED_BYTES = 512 * 1024 * 1024
STAGING_PREFIX = '.staging-'
OLD_PREFIX = '.old-'
# The processors DJI's libraries are built for (x64 and x86): none for ARM, which an Apple Silicon Mac's Docker runs
# WebODM on
SDK_MACHINES = ('x86_64', 'amd64', 'x86', 'i386', 'i686')


IN_USE = ("DJI's SDK in place is in use and is kept as it was ({}): wait for the analyses, worksets and mosaics being "
          "made to finish, then try again")

_jobs = 0       # the worker's jobs running in this process (used_by_job)
# How long after its last use the web process ends the SDK's process (Windows): far longer than measuring one photo,
# the most a request does with the settings current() gave it
IDLE_SECONDS = 60
_idle = None    # the timer that does
_idle_lock = threading.Lock()


class SdkError(ValueError):
    """DJI's SDK cannot be installed or used, with the reason"""


def deploy_dir():
    """The folder set at deployment, or None"""
    return os.environ.get(ENV, '').strip() or None


def uploaded_dir():
    from app.plugins.functions import get_plugins_persistent_path
    from .converter import PLUGIN_NAME
    return get_plugins_persistent_path(PLUGIN_NAME, 'sdk')


def target_dir():
    """Where an upload goes: the folder set at deployment, else the plugin's persistent folder"""
    return deploy_dir() or uploaded_dir()


def _library():
    """dji-thermal-cli
    :raises SdkError: it can't be loaded (its install failed): why, as the plugin logs it"""
    from .converter import decoder_status, library
    try:
        return library()
    except Exception:  # noqa: BLE001 - whatever stops it loading is reported
        raise SdkError(decoder_status()[1]) from None


def _close(folder):
    """Ends the process this one runs the SDK in folder in, if any; the next photo measured starts another"""
    try:
        close_sdk = getattr(_library(), 'close_sdk', None)
    except SdkError:        # dji-thermal-cli doesn't load: it runs nothing
        return
    if close_sdk is not None:       # a dji-thermal-cli pip couldn't update (no internet access) has none
        close_sdk(folder)


def close():
    """Ends the process this one runs the SDK in, where it would keep the SDK, and the plugin, from being replaced"""
    if portable.OPEN_HOLDS_FILES:
        _close(target_dir())


def _close_when_idle(folder):
    """The SDK in folder is about to be used: its process ends IDLE_SECONDS after the last such use. Not for a job,
    which measures for as long as it takes and ends it itself (used_by_job)"""
    global _idle
    if not portable.OPEN_HOLDS_FILES or _jobs:
        return
    with _idle_lock:
        if _idle is not None:
            _idle.cancel()
        _idle = threading.Timer(IDLE_SECONDS, _close, (folder,))
        _idle.daemon = True
        _idle.start()


@contextmanager
def used_by_job():
    """Around a job of WebODM's worker: the last one running in this process ends the SDK's process, where it would
    keep the SDK from being replaced"""
    global _jobs
    _jobs += 1
    try:
        yield
    finally:
        _jobs -= 1
        if not _jobs:
            close()


def _has_library(folder):
    try:
        _library().native.find_library(folder)
    except (FileNotFoundError, OSError):
        return False
    return True


def current():
    """
    The SDK folder conversions use, or None for the built-in port.
    :raises SdkError: DJI_THERMAL_SDK_DIR is set to a folder without the SDK (photos then fail with this reason
        rather than being measured by another SDK than the one deployed)
    """
    deployed = deploy_dir()
    if deployed:
        if not _has_library(deployed):
            raise SdkError("{} is set to {}, which has no DJI Thermal SDK: upload one on the DJI Thermal page"
                           .format(ENV, deployed))
        _close_when_idle(deployed)
        return deployed
    uploaded = uploaded_dir()
    if not _has_library(uploaded):
        return None
    _close_when_idle(uploaded)
    return uploaded


def read_info(folder):
    try:
        with open(os.path.join(folder, INFO_FILE)) as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def samples(folder):
    """The sample images kept with an installed SDK"""
    d = os.path.join(folder, SAMPLES_DIR)
    if not os.path.isdir(d):
        return []
    return sorted(os.path.join(d, n) for n in os.listdir(d) if n.lower().endswith(('.jpg', '.jpeg')))


def unsupported_machine():
    """Why DJI's SDK can't run on this server's processor, or ''"""
    machine = platform.machine()
    if machine.lower() in SDK_MACHINES:
        return ''
    return ("DJI's Thermal SDK has no libraries for this server's processor ({}), only for x64 and x86: temperatures "
            "come from the built-in port, which gives the same results").format(machine or "unknown")


def status():
    """What the plugin's page shows: {'source': 'builtin', 'deployment' or 'upload', 'folder', 'info' (from the
    install: version, revisions, zip, when, by whom), 'problem', 'deploy_dir', 'writable', 'unsupported' (see
    unsupported_machine)}; 'source' is None when dji-thermal-cli can't be loaded (the problem says why)"""
    result = {'source': 'builtin', 'folder': None, 'info': {}, 'problem': '', 'deploy_dir': deploy_dir(),
              'library_version': None, 'port_sdk_version': None}
    try:
        dtc = _library()
        result.update(library_version=dtc.__version__, port_sdk_version=dtc.native.SDK_VERSION)
    except SdkError as e:
        result.update(source=None, problem=str(e))
    try:
        folder = current()
    except SdkError as e:
        result['problem'] = str(e)
        folder = None
    if folder and result['source']:
        result.update(source='deployment' if deploy_dir() else 'upload', folder=folder, info=read_info(folder))
    target = target_dir()
    probe = target if os.path.isdir(target) else os.path.dirname(target)
    result['writable'] = os.access(probe, os.W_OK)
    result['unsupported'] = unsupported_machine()
    return result


def check(folder=None):
    """
    The SDK measuring its own samples (see dji-thermal-cli's check_sdk).
    :return: {'library', 'sdk_version', 'api_revisions', 'measured'}
    :raises SdkError: with the reason
    """
    dtc = _library()
    folder = folder or current()
    if not folder:
        raise SdkError("No DJI Thermal SDK is installed: temperatures come from the built-in port")
    images = samples(folder)
    if not images:
        raise SdkError("{} has no sample images to check the SDK with: update it with DJI's zip".format(folder))
    try:
        return dtc.check_sdk(folder, images)
    except (dtc.SettingsError, dtc.NativeError, FileNotFoundError) as e:
        raise SdkError(str(e)) from None


def _platform_dirs():
    osname, arch = _library().native.bindings.platform_dirs()
    return '{}/{}/'.format(osname, arch)


def _members(names):
    """
    The zip members to keep, as (name in the zip, path in the installed folder), from DJI's zip, which may have
    one folder around everything.
    :raises SdkError: not DJI's SDK, or no libraries for this system
    """
    if unsupported_machine():
        raise SdkError(unsupported_machine())
    lib_names = [n for n in names if LIB_PREFIX in n]
    if not lib_names:
        raise SdkError("This is not DJI's Thermal SDK: the zip has no {}".format(LIB_PREFIX))
    root = lib_names[0][:lib_names[0].index(LIB_PREFIX)]
    platform_prefix = root + LIB_PREFIX + _platform_dirs()
    keep = [(n, n[len(root):]) for n in names if n.startswith(platform_prefix) and not n.endswith('/')]
    if not keep:
        raise SdkError("The zip has no DJI Thermal SDK libraries for this server ({})".format(_platform_dirs()[:-1]))
    if root + LICENSE_FILE in names:
        keep.append((root + LICENSE_FILE, LICENSE_FILE))
    cameras = {}
    for n in sorted(names):
        parts = n[len(root):].split('/') if n.startswith(root + DATASET_PREFIX) else []
        if len(parts) == 3 and parts[2].lower().endswith(('.jpg', '.jpeg')) and parts[1] not in cameras:
            cameras[parts[1]] = n
    keep += [(n, '{}/{}.jpg'.format(SAMPLES_DIR, camera)) for camera, n in cameras.items()]
    return keep


def _extract(archive, keep, dest):
    size = 0
    for name, rel in keep:
        info = archive.getinfo(name)
        size += info.file_size
        if size > MAX_EXTRACTED_BYTES:
            raise SdkError("The zip's SDK files are larger than expected: not DJI's Thermal SDK")
        path = os.path.realpath(os.path.join(dest, rel))
        if os.path.commonpath([path, os.path.realpath(dest)]) != os.path.realpath(dest):
            raise SdkError("The zip has a file outside its folder: {}".format(name))
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with archive.open(info) as src, open(path, 'wb') as out:
            shutil.copyfileobj(src, out, 1024 * 1024)


def install(zip_path, zip_name='', user=''):
    """
    Installs DJI's SDK from its zip in target_dir(), replacing the SDK there once the new one is checked.
    :return: the new SDK's info (as read_info)
    :raises SdkError: with the reason; the SDK in place is then left as it was
    """
    target = target_dir()
    try:
        os.makedirs(target, exist_ok=True)
        stage = tempfile.mkdtemp(prefix=STAGING_PREFIX, dir=target)
    except OSError as e:
        raise SdkError("Cannot write to {}: {}".format(target, e.strerror or e)) from None
    try:
        try:
            with zipfile.ZipFile(zip_path) as archive:
                _extract(archive, _members(archive.namelist()), stage)
        except (zipfile.BadZipFile, OSError) as e:
            raise SdkError("Not a zip file DJI's Thermal SDK can be read from: {}".format(e)) from None
        try:
            found = check(stage)
        finally:
            _close(stage)
        info = {'sdk_version': found['sdk_version'], 'api_revisions': found['api_revisions'],
                'checked_with': found['measured'], 'zip': os.path.basename(zip_name or zip_path),
                'installed_at': datetime.datetime.now(datetime.UTC).isoformat(timespec='seconds'),
                'installed_by': user}
        try:
            with open(os.path.join(stage, INFO_FILE), 'w') as f:
                json.dump(info, f, indent=2)
        except OSError as e:
            raise SdkError("Cannot write to {}: {}".format(target, e.strerror or e)) from None
        _replace(target, stage)
    finally:
        shutil.rmtree(stage, ignore_errors=True)
    return info


def _replace(target, stage):
    """
    The SDK in target replaced by stage's files (none: removed): the old ones moved aside first, then deleted
    :raises SdkError: they can't be moved (in use, on Windows): the SDK is left as it was
    """
    _close(target)
    old = None
    try:
        old = tempfile.mkdtemp(prefix=OLD_PREFIX, dir=target)
        moves = [(os.path.join(target, name), os.path.join(old, name)) for name in os.listdir(target)
                 if not name.startswith((STAGING_PREFIX, OLD_PREFIX))]
        portable.move_all(moves + [(os.path.join(stage, name), os.path.join(target, name))
                                   for name in (os.listdir(stage) if stage else [])])
    except OSError as e:
        raise SdkError(IN_USE.format(e.strerror or e)) from None
    finally:
        if old:
            shutil.rmtree(old, ignore_errors=True)


def remove():
    """
    Removes the uploaded SDK: temperatures then come from the built-in port.
    :raises SdkError: the SDK in use was set at deployment (it is the deployment's to remove), or a job is using it
    """
    if deploy_dir():
        raise SdkError("The SDK is set at deployment ({}): it is removed by unsetting it there".format(ENV))
    folder = uploaded_dir()
    if os.path.isdir(folder):
        _replace(folder, None)
        shutil.rmtree(folder, ignore_errors=True)
