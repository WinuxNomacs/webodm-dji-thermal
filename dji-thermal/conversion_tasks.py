"""
A WebODM task from a conversion: its temperature TIFFs in degrees C (one per frame it kept) in a normal task of the
dataset's project, with a name and the ODM options of the dataset's WebODM plan (dji-thermal-cli's check, see
analysis) as the user ticks them. The task is made without a processing node: WebODM lists it with "Set a processing
node", whose Edit panel (WebODM's own) sets the node and the options, and processing starts once it is saved.

The TIFFs are hard links where the storage allows (copies otherwise), so a task keeps its images when the conversion
is deleted; WebODM's size count counts them in each task, so the quota shows what each task holds. The tasks made
from a conversion are kept as a list of ids in its folder:

    thermal/conversions/<id>/tasks.json   [task id, ...], those since deleted dropped when read

Such a task also has a hidden tag naming its dataset, `.dji-thermal-from-<dataset id>`, so the dashboard's Thermal
dataset button (main.js) links back to it without asking the server; listing the tasks puts it back on one without it
(made, e.g. a task made before the tag existed), and it goes when the dataset does (unlink_made). A task made by the
Thermal Task button (tagged THERMAL_TASK_TAG) becomes a dataset itself when one is made for it (link_dataset), to hold
the flight's photos.

A conversion can also be sent to the dataset's own task, its "parent task" (use_for_parent): its TIFFs replace the
images sent there before (the folder's root holds no other image: the dataset is under thermal/, which WebODM's
processing never reads) and what the task processed from them, and it waits for a processing node as a task made
from a conversion does. One task is processed again and again, rather than a new one for each conversion:

    thermal/parent.json                   {conversion, sent_at, sent_by}: what the dataset's task holds

A task's thermal orthophoto opens on WebODM's map in its palette, one of DJI's (the Thermal Inspector's, for a user
whose own preference is each image's palette): chosen in DJI Thermal Task, or the workset's it was made from.

    thermal/task.json                     {palette}
"""

import os
import re
import shutil
import tempfile
import time

from django.core.exceptions import SuspiciousFileOperation
from django.db import transaction

from app.models import Task
from app.security import path_traversal_check
from nodeodm import status_codes
from pyodx.exceptions import GenericError

from . import analysis, conversions, datasets, measurements

TASKS_FILE = 'tasks.json'
PARENT_FILE = 'parent.json'
TIFF_SUFFIX = '_temp_c.tiff'
MIN_FRAMES = 2      # as WebODM's own task creation
NODE_TIMEOUT = 5    # seconds a processing node may take to remove a task's old run (remove_old_run)
ANALYSIS_WAIT_SECONDS = 10 * 60     # a converted DJI Thermal Task's wait for the analysis its options come from
FROM_TAG = '.dji-thermal-from-'     # then the dataset's id; hidden, as datasets.TAG
THERMAL_TASK_TAG = '.dji-thermal-task'  # a task made by the Thermal Task button (public/thermal/upload.js)
TASK_FILE = 'task.json'
INCOMING_PREFIX = '.dji-thermal-'     # the folder in a task's where the TIFFs replacing its images wait (use_for_parent)
TASK_KEEPS = (TASK_FILE, measurements.FILE)    # what the task's thermal orthophoto keeps when its dataset goes (release)


def task_palette(task):
    """The DJI palette a task's thermal orthophoto opens in, or ''"""
    palette = datasets.read_json(datasets.data_path(task, TASK_FILE), {}).get('palette') or ''
    return palette if palette in conversions.palettes() else ''


def set_task_palette(task, palette):
    """
    The DJI palette a task's thermal orthophoto opens in ('' or None: none)
    :raises ValueError: not one of DJI's palettes
    """
    palette = palette or ''
    if palette and palette not in conversions.palettes():
        raise ValueError("Not one of DJI's palettes: {}".format(palette))
    if palette == task_palette(task):
        return
    os.makedirs(datasets.data_path(task), exist_ok=True)
    with datasets.locked(task):
        path = datasets.data_path(task, TASK_FILE)
        datasets.write_json(path, dict(datasets.read_json(path, {}), palette=palette or None))


def plan_of(task):
    return analysis.with_plugin_options(datasets.analysis(task)).get('webodm') or {}


def plan_settings(process_args):
    """The settings the plan's process command sets (as dji-thermal-cli's CLI takes them) that change the
    temperatures a task gets: {normalize, max_pitch, emissivity, humidity}, None for those it leaves out"""
    args = [str(a) for a in (process_args or [])]
    out = {'normalize': '--normalize' in args, 'max_pitch': None, 'emissivity': None, 'humidity': None}
    for i, a in enumerate(args[:-1]):
        key = a[2:].replace('-', '_')
        if a.startswith('--') and key in out and key != 'normalize':
            try:
                out[key] = float(args[i + 1])
            except ValueError:
                pass
    return out


def tiffs(task, cid):
    """The conversion's temperature TIFFs in degrees C, as paths in its output folder, one per frame it kept"""
    found = []
    for f in conversions.results(task, cid).get('files') or []:
        if f.get('ok'):
            found += [o for o in f.get('outputs') or [] if o.endswith(TIFF_SUFFIX)]
    return found


def frames(task, cid):
    """[(path in the output folder, name in the task)]: a task's images folder is flat, so a name that two subfolders
    share keeps its folders in its name"""
    paths = tiffs(task, cid)
    counts = {}
    for p in paths:
        counts[os.path.basename(p)] = counts.get(os.path.basename(p), 0) + 1
    return [(p, os.path.basename(p) if counts[os.path.basename(p)] == 1 else p.replace('\\', '/').replace('/', '_'))
            for p in paths]


def checks(task, cid):
    """(problems, warnings): what stops a task being made from the conversion, and where its settings differ from the
    plan's process command"""
    problems, warnings = [], []
    settings = conversions.record(task, cid).get('settings') or {}
    if conversions.job(task, cid)['status'] != 'ready':
        problems.append("The workset is not finished converting")
    if settings.get('strip_location'):
        problems.append("The workset stripped the frames' location: ODM needs it to place them")
    count = len(tiffs(task, cid))
    if not count:
        problems.append("The workset has no temperature TIFFs in °C (temp_c, TIFF)")
    elif count < MIN_FRAMES:
        problems.append("A task needs at least {} frames".format(MIN_FRAMES))

    plan = plan_settings(plan_of(task).get('process_args'))
    if plan['normalize'] and not conversions.harmonized(settings):
        warnings.append("This workset isn't harmonized: the frames' offsets show as seams where ODM blends them")
    if plan['max_pitch'] is not None and settings.get('max_pitch') != plan['max_pitch']:
        if settings.get('max_pitch') is None:
            warnings.append("This workset kept its oblique frames; the plan leaves out frames above {:g}° pitch".format(
                plan['max_pitch']))
        else:
            warnings.append("This workset's pitch limit is {:g}°; the plan's is {:g}°".format(settings['max_pitch'], plan['max_pitch']))
    for key in ('emissivity', 'humidity'):
        if plan[key] is not None and settings.get(key) != plan[key]:
            used = "the recorded " + key if settings.get(key) is None else "{} {:g}".format(key, settings[key])
            warnings.append("This workset used {}; the plan's is {:g}".format(used, plan[key]))
    return problems, warnings


def plan_options(task):
    """The plan's ODM options, [{name, value, reason, recommended}]: the recommended ones first"""
    plan = plan_of(task)
    out = []
    for group, recommended in (('recommended', True), ('consider', False)):
        for name, o in (plan.get(group) or {}).items():
            out.append({'name': name, 'value': o.get('value'), 'reason': o.get('reason', ""), 'recommended': recommended})
    return out


def link_frames(task, cid, new_task, folder=None):
    """Puts the conversion's TIFFs in the new task's images folder (or in folder): hard links where the storage allows,
    copies otherwise. :return: how many"""
    src_dir = conversions.output_path(task, cid)
    os.makedirs(new_task.task_path(), exist_ok=True)
    count = 0
    for rel, name in frames(task, cid):
        try:
            src = path_traversal_check(os.path.join(src_dir, rel), src_dir)
        except SuspiciousFileOperation:
            continue
        if not os.path.isfile(src):
            continue
        dst = new_task.get_image_path(name) if folder is None else os.path.join(folder, name)
        try:
            os.link(src, dst)
        except OSError:
            shutil.copy2(src, dst)
        count += 1
    return count


def create(task, cid, name, options):
    """
    A task in the dataset's project with the conversion's TIFFs, name and options ([{name, value}]), waiting for a
    processing node. WebODM's own serializer checks the name and options; the worker never sees the task before its
    images are in (it is made in one transaction).
    :return: the new task
    :raises ValueError: the TIFFs are no longer on the server
    """
    from app.api.tasks import TaskSerializer
    new_task = None
    try:
        with transaction.atomic():
            new_task = Task.objects.create(project=task.project, auto_processing_node=False, processing_node=None,
                                           tags=FROM_TAG + str(task.id))
            if link_frames(task, cid, new_task) < MIN_FRAMES:
                raise ValueError("The workset's TIFFs are no longer on the server")
            new_task.images_count = len(new_task.scan_images())
            serializer = TaskSerializer(new_task, data={'name': name, 'options': options}, partial=True)
            serializer.is_valid(raise_exception=True)
            serializer.save()
            new_task.update_size(commit=True)
        set_task_palette(new_task, (conversions.record(task, cid).get('settings') or {}).get('palette'))
    except Exception:
        if new_task is not None:
            shutil.rmtree(new_task.task_path(), ignore_errors=True)
        raise
    with datasets.locked(task):
        ids = datasets.read_json(conversions.path(task, cid, TASKS_FILE), [])
        datasets.write_json(conversions.path(task, cid, TASKS_FILE), ids + [str(new_task.id)])
    return new_task


def unlink_made(task):
    """The dataset going: the tasks made from its conversions lose the tag that links them to it (in any project,
    the tag edited around or not)"""
    tag = FROM_TAG + str(task.id)
    for t in Task.objects.filter(tags__contains=tag).exclude(pk=task.pk):
        Task.objects.filter(pk=t.pk).update(tags=" ".join(x for x in (t.tags or "").split() if x != tag))


def linked_dataset(task):
    """The dataset task is: itself, or the one its tag links it to, if it is still there"""
    if datasets.is_dataset(task):
        return task
    for t in (task.tags or "").split():
        pk = t[len(FROM_TAG):] if t.startswith(FROM_TAG) else ""
        if re.fullmatch(r'[0-9a-f-]{36}', pk):
            found = Task.objects.filter(pk=pk, project__deleting=False).first()
            if found is not None and datasets.is_dataset(found):
                return found
    return None


def link_dataset(task, user):
    """(dataset, made): the dataset task is or is linked to, or task itself made one (datasets.adopt; a stale link's
    tag dropped)"""
    found = linked_dataset(task)
    if found is not None:
        return found, False
    task.tags = " ".join(t for t in (task.tags or "").split() if not t.startswith(FROM_TAG))
    return datasets.adopt(task, user), True


def made(task, cid):
    """The tasks made from the conversion that are still in its project, oldest first; those made before the tag
    linking them to the dataset existed (or that lost it) get it back"""
    ids = datasets.read_json(conversions.path(task, cid, TASKS_FILE), [])
    if not ids:
        return []
    found = {str(t.id): t for t in Task.objects.filter(pk__in=ids, project=task.project)}
    tag = FROM_TAG + str(task.id)
    for t in found.values():
        tags = (t.tags or "").split()
        if tag not in tags:
            t.tags = " ".join(tags + [tag])
            Task.objects.filter(pk=t.pk).update(tags=t.tags)
    return [found[i] for i in ids if i in found]


def holding(task, cid):
    """The ids of the tasks whose images are the conversion's TIFFs: those made from it, and the dataset's own when
    the conversion was the last sent to it (read only: some may since have been deleted)"""
    ids = [str(i) for i in datasets.read_json(conversions.path(task, cid, TASKS_FILE), [])]
    if datasets.read_json(datasets.data_path(task, PARENT_FILE)).get('conversion') == cid:
        ids.append(str(task.id))
    return ids


def is_text(name):
    """WebODM's text files among a task's images: a GCP file, geo.txt, image_groups.txt"""
    return name.lower().endswith('.txt')


def keep_texts(task, folder):
    """The text files sent to the task, copied into folder (its next images, a workset's TIFFs). They name the task's
    images: a photo converted as it is (DJI_0001_T.tif) becomes its TIFF in the workset (DJI_0001_T_temp_c.tiff)"""
    names = {os.fsencode(n[:-len(TIFF_SUFFIX)] + '.tif'): os.fsencode(n) for n in os.listdir(folder) if n.endswith(TIFF_SUFFIX)}
    for name in filter(is_text, task.scan_images()):
        with open(task.get_image_path(name), 'rb') as f:
            text = re.sub(rb'\S+', lambda m: names.get(m.group(), m.group()), f.read())
        with open(os.path.join(folder, name), 'wb') as f:
            f.write(text)


def parent_busy(task):
    """The dataset's task is queued, processing or has an action pending in WebODM: its images are in use. A partial
    task (DJI Thermal Task's, its images still to come) is not, though WebODM's upload gave it the node chosen"""
    return task.status in (status_codes.QUEUED, status_codes.RUNNING) or task.pending_action is not None or \
        (task.processing_node_id is not None and task.status is None and not task.partial)


def parent(task):
    """What the dataset's task holds: {images_count, status, processing_node, last_error, processed, conversion,
    sent_at, sent_by} (conversion: the one last sent to it, '' if none or since deleted)"""
    record = datasets.read_json(datasets.data_path(task, PARENT_FILE))
    from . import conversions as conversions_
    cid = record.get('conversion') or ''
    return {'id': str(task.id), 'project': task.project_id, 'name': task.name,
            'images_count': len([n for n in task.scan_images() if not is_text(n)]),
            'status': task.status, 'processing_node': task.processing_node_id, 'last_error': task.last_error or '',
            'processed': bool(task.available_assets), 'busy': parent_busy(task),
            'conversion': cid if cid in conversions_.ids(task) else '',
            'sent_at': record.get('sent_at'), 'sent_by': record.get('sent_by')}


def clear_parent(task):
    """The dataset's task without the images sent to it and what it processed from them, waiting for a processing
    node: as WebODM itself starts a task again (no node task, no status)
    :return: (processing node, uuid) of its old run, for remove_old_run once the task is saved
    """
    node, uuid = task.processing_node, task.uuid
    for name in task.scan_images():
        try:
            os.remove(task.get_image_path(name))
        except (OSError, SuspiciousFileOperation):
            pass
    shutil.rmtree(task.assets_path(""), ignore_errors=True)
    task.clear_task_assets_cache()
    task.console.reset()
    task.uuid = ''
    task.status = None
    task.last_error = None
    task.pending_action = None
    task.processing_node = None
    task.auto_processing_node = False
    task.processing_time = -1
    task.running_progress = 0
    task.upload_progress = 0
    task.available_assets = []
    task.orthophoto_extent = task.dsm_extent = task.dtm_extent = None
    task.epsg = None
    task.images_count = 0
    task.options = [o for o in task.options or [] if o.get('name') != 'rerun-from']
    return node, uuid


def remove_old_run(node, uuid):
    """A task's old run removed from its processing node, outside any transaction: a node that doesn't answer is
    given up on after NODE_TIMEOUT seconds (it purges its old tasks itself in time)"""
    if node is None or not uuid:
        return
    try:
        node.api_client(timeout=NODE_TIMEOUT).get_task(uuid).remove()
    except (GenericError, OSError) as e:
        datasets.logger.warning("Could not remove {} from its processing node: {}".format(uuid, e))


def use_for_parent(task, cid, user=None, with_plan=False):
    """
    The conversion's TIFFs in the dataset's own task, in place of the images sent there before and what it processed
    from them, waiting for a processing node. Its text files (a GCP file) are kept (keep_texts). Its options are kept; a task without any gets the plan's recommended ones,
    and so does one with_plan (DJI Thermal Task's, left as its panel started them), over its own. A task still partial
    (a DJI Thermal Task whose own workset failed) no longer is: WebODM deletes those after CLEANUP_PARTIAL_TASKS hours.
    :return: the task
    :raises ValueError: the task is processing, or the TIFFs are no longer on the server
    """
    from app.api.tasks import TaskSerializer
    with transaction.atomic():
        t = Task.objects.select_for_update().get(pk=task.pk)
        if parent_busy(t):
            raise ValueError("The dataset's task is processing in WebODM: cancel it there first")
        os.makedirs(t.task_path(), exist_ok=True)
        # The TIFFs are all there before anything of the task goes: a disk full or files gone leave it as it was
        with tempfile.TemporaryDirectory(dir=t.task_path(), prefix=INCOMING_PREFIX) as incoming:
            count = link_frames(task, cid, t, incoming)
            if count < MIN_FRAMES:
                raise ValueError("The workset's TIFFs are no longer on the server")
            keep_texts(t, incoming)
            old_run = clear_parent(t)
            for name in os.listdir(incoming):
                os.replace(os.path.join(incoming, name), t.get_image_path(name))
        t.images_count = len(t.scan_images())
        t.partial = False
        if not t.options or with_plan:
            recommended = [{'name': o['name'], 'value': o['value']} for o in plan_options(task) if o['recommended']]
            names = {o['name'] for o in recommended}
            options = [o for o in t.options or [] if o.get('name') not in names] + recommended
            serializer = TaskSerializer(t, data={'options': options}, partial=True)
            serializer.is_valid(raise_exception=True)
            t.options = serializer.validated_data['options']
        t.save()
    remove_old_run(*old_run)
    t.update_size(commit=True)
    palette = (conversions.record(task, cid).get('settings') or {}).get('palette')
    if palette:
        set_task_palette(t, palette)
    with datasets.locked(task):
        datasets.write_json(datasets.data_path(task, PARENT_FILE), {
            'conversion': cid, 'sent_at': datasets.now(), 'sent_by': getattr(user, 'username', None)})
    return t


def awaits_plan(task, then):
    """The task's options wait for the dataset's analysis still running (api.py TaskWorkset: 'plan_options')"""
    return bool(then.get('plan_options')) and datasets.job(datasets.check_stale(task))['status'] == 'analyzing'


def wait_for_plan(task, then, timeout=ANALYSIS_WAIT_SECONDS):
    """The worker, its workset converted: waits up to timeout for the analysis the task's options come from. :return:
    whether it finished"""
    deadline = time.monotonic() + timeout
    while awaits_plan(task, then):
        if time.monotonic() > deadline:
            return False
        time.sleep(2)
    return True


def commit_parent(task, cid, then):
    """
    A DJI Thermal Task's task (the dataset's own, still partial) normalized or harmonized through a workset (api.py
    TaskWorkset), once the workset is converted: its TIFFs put in the task, which is committed to the processing node
    chosen when it was made (then: {processing_node, auto_processing_node}), as WebODM's own commit does. The worker
    does it at the end of the conversion, and the project page's progress (api.py TaskWorkset.get) when the worker
    didn't: the first one commits, the other finds the task committed. What goes wrong is the task's error, as WebODM
    shows one.
    :return: the task, or None when it could not start
    """
    from worker import tasks as worker_tasks
    with transaction.atomic():
        t = Task.objects.select_for_update().get(pk=task.pk)
        if not t.partial:
            return t
        try:
            t = use_for_parent(task, cid, with_plan=bool(then.get('plan_options')))
        except Exception as e:  # noqa: BLE001 - shown on the task
            Task.objects.filter(pk=task.pk).update(last_error=str(e) or type(e).__name__)
            return None
        t.processing_node_id = then.get('processing_node')
        t.auto_processing_node = bool(then.get('auto_processing_node'))
        t.partial = False
        t.update_size()
        t.save()
    worker_tasks.process_task.delay(t.id)
    return t


def release(task):
    """The dataset deleted, its task kept as an ordinary WebODM task with the images sent to it and what it processed:
    the dataset's jobs canceled, its folder removed, but for what belongs to the task's thermal orthophoto (its
    measurements and palette, TASK_KEEPS), its tag and name prefix dropped"""
    from . import conversions as conversions_
    datasets.cancel_analysis(task)
    for c in conversions_.ids(task):
        conversions_.cancel(task, c)
    root = datasets.data_path(task)
    for name in (os.listdir(root) if os.path.isdir(root) else []):
        if name in TASK_KEEPS:
            continue
        path = os.path.join(root, name)
        if os.path.isdir(path) and not os.path.islink(path):
            shutil.rmtree(path, ignore_errors=True)
        else:
            os.remove(path)
    if os.path.isdir(root) and not os.listdir(root):
        os.rmdir(root)
    unlink_made(task)
    task.tags = " ".join(t for t in (task.tags or "").split() if t != datasets.TAG)
    task.name = datasets.name_of(task)[:255]
    task.save()
    task.update_size(commit=True)
