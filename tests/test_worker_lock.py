import tempfile,unittest
from pathlib import Path
from pipeline.worker_lock import WorkerLock

class WorkerLockTests(unittest.TestCase):
 def test_same_queue_cannot_start_two_workers_and_release_allows_restart(self):
  with tempfile.TemporaryDirectory() as folder:
   path=Path(folder)/'worker.lock'
   with WorkerLock(path):
    with self.assertRaisesRegex(RuntimeError,'后台'):WorkerLock(path).__enter__()
   with WorkerLock(path):pass
