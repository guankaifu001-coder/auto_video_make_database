"""One dispatcher owns the browser and media encoder; failures are persisted, never hidden."""
import threading
class Cancelled(RuntimeError):pass
class NeedsAttention(RuntimeError):pass
class JobRunner:
 def __init__(self,store,execute):self.store=store;self.execute=execute;self.stopping=threading.Event();self.thread=None
 def start(self):
  self.store.recover_interrupted();self.thread=threading.Thread(target=self.run,daemon=True);self.thread.start()
 def stop(self):
  self.stopping.set()
  if self.thread:self.thread.join(timeout=5)
 def run(self):
  while not self.stopping.is_set():
   job=self.store.claim_next()
   if not job:self.stopping.wait(.2);continue
   cancelled=lambda:self.store.get_job(job['id'])['cancel']==1
   try:
    result=self.execute(job,lambda d:self.store.update_job(job['id'],partial=d),cancelled)
    status='cancelled' if cancelled() else 'done'
    self.store.update_job(job['id'],status=status,result=result)
   except Cancelled as e:self.store.update_job(job['id'],status='cancelled',error=str(e))
   except NeedsAttention as e:self.store.update_job(job['id'],status='needs_attention',error=str(e))
   except Exception as e:self.store.update_job(job['id'],status='failed',error=str(e)[:2000])
