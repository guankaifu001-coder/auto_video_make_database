"""One process owns a durable queue even if different HTTP ports are used."""
import os
from pathlib import Path

class WorkerLock:
 def __init__(self,path):self.path=Path(path);self.file=None
 def __enter__(self):
  self.path.parent.mkdir(parents=True,exist_ok=True);self.file=self.path.open('a+b')
  self.file.seek(0,2)
  if not self.file.tell():self.file.write(b'0');self.file.flush()
  self.file.seek(0)
  try:
   if os.name=='nt':
    import msvcrt
    msvcrt.locking(self.file.fileno(),msvcrt.LK_NBLCK,1)
   else:
    import fcntl
    fcntl.flock(self.file,fcntl.LOCK_EX|fcntl.LOCK_NB)
  except OSError:
   self.file.close();self.file=None
   raise RuntimeError('同一任务库已有后台运行，请使用现有工作台后台，不要通过其他端口重复启动。') from None
  return self
 def __exit__(self,*args):
  if self.file:
   self.file.seek(0)
   if os.name=='nt':
    import msvcrt
    msvcrt.locking(self.file.fileno(),msvcrt.LK_UNLCK,1)
   else:
    import fcntl
    fcntl.flock(self.file,fcntl.LOCK_UN)
   self.file.close();self.file=None
