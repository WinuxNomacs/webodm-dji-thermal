"""
Tests of the file handling that differs between Linux, macOS and Windows (portable.py): the records' lock between
processes, and replacing a file another process has open. They import nothing of WebODM, so that they also run
with WebODM's native Windows Python, from this folder:

    python -m unittest test_portable
"""
import importlib.util
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from unittest import mock

PATH = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "portable.py")
_spec = importlib.util.spec_from_file_location("portable", PATH)
portable = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(portable)

# A process that says it is ready, takes the lock and says how long it waited for it
TAKE_LOCK = """
import importlib.util, sys, time
spec = importlib.util.spec_from_file_location("portable", sys.argv[1])
portable = importlib.util.module_from_spec(spec)
spec.loader.exec_module(portable)
print("ready", flush=True)
start = time.monotonic()
with open(sys.argv[2], "a+") as f, portable.exclusive(f):
    print(time.monotonic() - start, flush=True)
"""

# A process that writes a record again and again for 2 seconds, as a job's progress and heartbeat
WRITE_RECORD = """
import importlib.util, sys, time
spec = importlib.util.spec_from_file_location("portable", sys.argv[1])
portable = importlib.util.module_from_spec(spec)
spec.loader.exec_module(portable)
end = time.monotonic() + 2
while time.monotonic() < end:
    with open(sys.argv[2] + ".part", "w") as f:
        f.write("a record")
    portable.replace(sys.argv[2] + ".part", sys.argv[2])
"""
# WebODM's native Windows worker: its threads are eventlet's green threads, in one OS thread. What follows runs in it.
GREEN = """
import eventlet
eventlet.monkey_patch()
import importlib.util, sys, time
spec = importlib.util.spec_from_file_location("portable", sys.argv[1])
portable = importlib.util.module_from_spec(spec)
spec.loader.exec_module(portable)
"""
# A job computing for 2 seconds without a pause, a thread beside it counting every 0.1 s under the file lock
BUSY_JOB = GREEN + """
threading, beats = portable.threads(), []
stop = threading.Event()
def beat():
    while True:
        with open(sys.argv[2], "a+") as f, portable.exclusive(f):
            beats.append(1)
        if stop.wait(0.1):
            break
threading.Thread(target=beat, daemon=True).start()
end = time.monotonic() + 2
while time.monotonic() < end:
    sum(range(1000))
stop.set()
print(len(beats), flush=True)
"""
# Two jobs: one pauses while it holds the file lock, the other asks for it meanwhile
TWO_JOBS = GREEN + """
def job():
    with open(sys.argv[2], "a+") as f, portable.exclusive(f):
        time.sleep(0.3)
jobs = [eventlet.spawn(job) for _ in range(2)]
for j in jobs:
    j.wait()
print("done", flush=True)
"""
# A job that computes without a pause but at its photos, and the worker's other work, which takes many turns
PHOTOS = GREEN + """
turns = []
def other_work():
    while True:
        turns.append(1)
        time.sleep(0)
eventlet.spawn(other_work)
for photo in range(5):
    sum(range(100000))
    portable.let_others_in()
print(len(turns), flush=True)
"""
HAS_EVENTLET = importlib.util.find_spec("eventlet") is not None


class TestPortable(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.dir)
        self.lock_path = os.path.join(self.dir, ".lock")

    def take_lock(self):
        return subprocess.Popen([sys.executable, "-c", TAKE_LOCK, PATH, self.lock_path], stdout=subprocess.PIPE,
                                text=True)

    def test_a_second_process_waits_for_the_lock_until_the_first_releases_it(self):
        with open(self.lock_path, "a+") as f, portable.exclusive(f):
            other = self.take_lock()
            self.assertEqual(other.stdout.readline().strip(), "ready")
            time.sleep(0.5)
        with other:
            self.assertGreater(float(other.stdout.readline()), 0.3)

    def run_green(self, code):
        done = subprocess.run([sys.executable, "-W", "ignore", "-c", code, PATH, self.lock_path],
                              check=False, capture_output=True, text=True, timeout=20)
        self.assertEqual(done.returncode, 0, done.stderr)
        return done.stdout.split()[-1]

    @unittest.skipUnless(HAS_EVENTLET, "eventlet comes with WebODM's native Windows install only")
    def test_a_thread_runs_beside_a_job_that_computes_without_a_pause_in_an_eventlet_worker(self):
        self.assertGreater(int(self.run_green(BUSY_JOB)), 5)

    @unittest.skipUnless(HAS_EVENTLET and os.name == "nt", "WebODM's native Windows worker only")
    def test_two_jobs_of_an_eventlet_worker_wait_for_the_lock_without_stopping_each_other(self):
        self.assertEqual(self.run_green(TWO_JOBS), "done")

    @unittest.skipUnless(HAS_EVENTLET, "eventlet comes with WebODM's native Windows install only")
    def test_an_eventlet_workers_other_work_goes_on_between_a_jobs_photos(self):
        self.assertGreater(int(self.run_green(PHOTOS)), 50)

    def test_a_job_goes_straight_on_where_the_worker_is_not_eventlets(self):
        start = time.monotonic()
        for _ in range(100):
            portable.let_others_in()
        self.assertLess(time.monotonic() - start, 100 * portable.BREATH)

    def test_a_record_is_read_while_another_process_writes_it_all_the_time(self):
        path = os.path.join(self.dir, "job.json")
        with open(path, "w") as f:
            f.write("a record")
        with subprocess.Popen([sys.executable, "-c", WRITE_RECORD, PATH, path]) as writer:
            while writer.poll() is None:
                self.assertEqual(portable.read(path), "a record")

    def test_a_record_being_replaced_is_read_once_it_is_on_windows(self):
        refusals = [PermissionError(13, "Permission denied")] * 3
        path = os.path.join(self.dir, "job.json")
        with open(path, "w") as f:
            f.write("a record")

        def refuse(name):
            if refusals:
                raise refusals.pop()
            return open(name)

        with mock.patch.object(portable, "open", refuse, create=True), mock.patch.object(portable, "OPEN_HOLDS_FILES", True):
            self.assertEqual(portable.read(path), "a record")

    def test_files_are_moved_all_or_none(self):
        a, b = os.path.join(self.dir, "a"), os.path.join(self.dir, "b")
        with open(a, "w") as f:
            f.write("kept")
        with self.assertRaises(FileNotFoundError):
            portable.move_all([(a, b), (os.path.join(self.dir, "gone"), a)])
        with open(a) as f:
            self.assertEqual(f.read(), "kept")
        self.assertFalse(os.path.exists(b))

    def test_threads_are_the_standard_ones_where_the_worker_is_not_eventlets(self):
        self.assertIs(portable.threads(), threading)

    def test_the_lock_is_free_once_the_block_ends(self):
        with open(self.lock_path, "a+") as f:
            with portable.exclusive(f):
                pass
            with self.take_lock() as other:
                other.stdout.readline()
                self.assertLess(float(other.stdout.readline()), 0.3)

    def test_a_file_being_read_is_replaced_once_it_is_closed(self):
        src, dst = os.path.join(self.dir, "new.part"), os.path.join(self.dir, "record.json")
        for path, text in ((src, "new"), (dst, "old")):
            with open(path, "w") as f:
                f.write(text)
        reader = open(dst)       # noqa: SIM115 - closed by the timer
        threading.Timer(0.2, reader.close).start()
        portable.replace(src, dst)
        with open(dst) as f:
            self.assertEqual(f.read(), "new")

    @unittest.skipUnless(os.name == "nt", "Linux and macOS replace a file that is open")
    def test_a_file_held_open_is_not_replaced_and_says_why(self):
        src, dst = os.path.join(self.dir, "new.part"), os.path.join(self.dir, "record.json")
        for path in (src, dst):
            open(path, "w").close()
        with open(dst), self.assertRaises(PermissionError):
            portable.replace(src, dst)


if __name__ == "__main__":
    unittest.main()
