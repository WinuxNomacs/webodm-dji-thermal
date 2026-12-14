"""
Files the web app and the worker share, handled the same on Linux, macOS and Windows (WebODM's native Windows
install runs the plugin's Python on Windows). Kept free of Django, so that its tests run with any Python.
"""

import os
import sys
import threading
import time
from contextlib import contextmanager

try:
    import fcntl
except ImportError:  # Windows
    fcntl = None
    import msvcrt

# Whether a file that is open, or a folder a program runs from, can't be replaced or removed, nor a file opened while it
# is replaced
OPEN_HOLDS_FILES = os.name == 'nt'
# How long replace() waits for another process to close the file it replaces, and read() for a file being replaced
# (Windows)
REPLACE_TRIES = 20
REPLACE_WAIT = 0.05
# How often exclusive() tries again for a lock another holds (Windows)
LOCK_WAIT = 0.02
# Whether WebODM's worker answers while it runs a job: its Linux workers (Docker) are processes whose parent answers;
# its native Windows install runs them as eventlet green threads, which a job busy computing holds up, its answers
# included (see datasets.check_stale); its heartbeat runs on in a thread of the system's (threads)
BUSY_WORKER_ANSWERS = os.name != 'nt'
# How long a job lets the worker's other work in at each photo, where it would wait for the job's end (let_others_in)
BREATH = 0.02
SEP = os.sep


def _green():
    """eventlet's patcher in a worker whose threads are its green threads (native Windows), else None"""
    patcher = sys.modules.get('eventlet.patcher')
    return patcher if patcher and patcher.is_monkey_patched('thread') else None


def threads():
    """
    The threading module whose threads run beside a job that computes without a pause: the standard one. In WebODM's
    native Windows worker eventlet replaces it with green threads, which take turns only when the job pauses; there,
    the one it replaced.
    """
    patcher = _green()
    return patcher.original('threading') if patcher else threading


def let_others_in():
    """
    Called by a job at each photo: WebODM's native Windows worker runs everything in one thread, so its other work
    (sending a task's photos to a processing node, following it, fetching its results) waits while a job computes.
    Nothing is held meanwhile that the other work could wait for (the records' lock). Nothing to do elsewhere.
    """
    if _green():
        time.sleep(BREATH)


def slashed(path):
    """A path within a folder as the plugin's records and pages have it, with / on Windows too (dji-thermal-cli's
    names are so)"""
    return path.replace('\\', '/') if SEP == '\\' and isinstance(path, str) else path


def within(path, root):
    """A file's path within root, with /"""
    return slashed(os.path.relpath(path, root))


@contextmanager
def exclusive(f):
    """
    Holds the exclusive lock on the open file f (opened with 'a+') while in the block, waiting as long as another
    process holds it.
    """
    if fcntl:
        fcntl.flock(f, fcntl.LOCK_EX)
        try:
            yield
        finally:
            fcntl.flock(f, fcntl.LOCK_UN)
        return

    # Windows: the file's first byte locked. Asked again after a sleep, never waited for in the system's call
    # (LK_LOCK): that stops all of WebODM's eventlet worker, the job holding the lock included, so for good
    f.seek(0)
    while True:
        try:
            msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK, 1)
            break
        except PermissionError:
            time.sleep(LOCK_WAIT)
    try:
        yield
    finally:
        f.seek(0)
        msvcrt.locking(f.fileno(), msvcrt.LK_UNLCK, 1)


def replace(src, dst):
    """
    os.replace, tried again for about a second where Windows refuses it while another process has dst open (a
    record being read, a cached picture being sent).
    """
    for _ in range(REPLACE_TRIES - 1):
        try:
            os.replace(src, dst)
            return
        except PermissionError:
            if not OPEN_HOLDS_FILES:
                raise
            time.sleep(REPLACE_WAIT)
    os.replace(src, dst)


def read(path):
    """
    A text file's content. Windows refuses to open one in the instant another process replaces it (measured: 6 % of
    the reads of a record written all the time, for up to 14 ms): tried again for about a second there.
    """
    for _ in range(REPLACE_TRIES - 1):
        try:
            with open(path) as f:
                return f.read()
        except PermissionError:
            if not OPEN_HOLDS_FILES:
                raise
            time.sleep(REPLACE_WAIT)
    with open(path) as f:
        return f.read()


def move_all(moves):
    """
    Files and folders moved, [(from, to)], all or none: when one can't be (on Windows, a file open in it), those moved
    before are put back.
    :raises OSError: why one couldn't be moved
    """
    done = []
    try:
        for src, dst in moves:
            replace(src, dst)
            done.append((src, dst))
    except OSError:
        for src, dst in reversed(done):
            replace(dst, src)
        raise
