"""One dispatcher owns the browser and media encoder; failures are persisted, never hidden."""
import threading
class Cancelled(RuntimeError):pass
class NeedsAttention(RuntimeError):pass
class AwaitingReply(RuntimeError):pass
class JobRunner:
 def __init__(self,store,execute):self.store=store;self.execute=execute;self.stopping=threading.Event();self.thread=None;self.batch_threads=[]
 def start(self):
  self.store.recover_interrupted();self.thread=threading.Thread(target=self.run,daemon=True);self.thread.start()
  if hasattr(self.store,'job_table'):
   for i in range(2):
    worker=threading.Thread(target=self.run,args=('catalog',),name=f'catalog-{i}',daemon=True)
    self.batch_threads.append(worker);worker.start()
 def stop(self):
  self.stopping.set()
  if self.thread:self.thread.join(timeout=5)
  for worker in self.batch_threads:worker.join(timeout=5)
 def run(self,scope='default'):
  while not self.stopping.is_set():
   job=self.store.claim_next(scope) if hasattr(self.store,'job_table') else self.store.claim_next()
   if not job:self.stopping.wait(.2);continue
   cancelled=lambda:self.store.get_job(job['id'])['cancel']==1
   try:
    result=self.execute(job,lambda d:self.store.update_job(job['id'],partial=d),cancelled)
    status='cancelled' if cancelled() else 'done'
    self.store.update_job(job['id'],status=status,result=result)
   except AwaitingReply:self.store.defer_reply(job['id'])
   except Cancelled as e:self.store.update_job(job['id'],status='cancelled',error=str(e))
   except NeedsAttention as e:self.store.update_job(job['id'],status='needs_attention',error=str(e))
   except Exception as e:self.store.update_job(job['id'],status='failed',error=str(e)[:2000])
