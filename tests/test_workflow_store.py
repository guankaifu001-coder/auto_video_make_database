import tempfile,unittest,threading,time
from pathlib import Path
from pipeline.workflow_store import WorkflowStore,Conflict
from pipeline.workflow_jobs import JobRunner
class StoreTests(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.store=WorkflowStore(Path(self.tmp.name))
 def tearDown(self):self.tmp.cleanup()
 def test_projects_conflict_preserves_previous_version(self):
  saved=self.store.save_project('p',{'name':'First','sources':[]},0)
  self.assertEqual(saved['revision'],1)
  with self.assertRaises(Conflict):self.store.save_project('p',{'name':'Stale'},0)
  self.assertEqual(self.store.get_project('p')['state']['name'],'First')
 def test_job_items_cancellation_retry_and_idempotency(self):
  a=self.store.create_job('reverse',{'items':[{'url':'a'},{'url':'b'}]},'same');b=self.store.create_job('reverse',{'items':[{'url':'a'},{'url':'b'}]},'same')
  self.assertEqual(a['id'],b['id']);self.store.cancel_job(a['id']);self.assertEqual(self.store.get_job(a['id'])['status'],'cancelled')
  retry=self.store.retry_job(a['id']);self.assertNotEqual(a['id'],retry['id'])
 def test_reused_idempotency_key_with_different_input_rejected(self):
  self.store.create_job('reverse',{'items':[1]},'key')
  with self.assertRaises(Conflict):self.store.create_job('reverse',{'items':[2]},'key')
 def test_runner_serializes_jobs_and_records_real_failure(self):
  entered=[]
  def execute(job,progress,cancelled):
   entered.append(job['id']);time.sleep(.02)
   if job['payload'].get('fail'):raise ValueError('real failure')
   return {'results':[{'ok':True}]}
  runner=JobRunner(self.store,execute);runner.start()
  jobs=[self.store.create_job('reverse',{'fail':i==1}) for i in range(3)]
  deadline=time.time()+3
  while time.time()<deadline and any(self.store.get_job(j['id'])['status'] in ('queued','running') for j in jobs):time.sleep(.01)
  runner.stop();self.assertEqual(entered,[j['id'] for j in jobs]);self.assertEqual(self.store.get_job(jobs[1]['id'])['status'],'failed')
 def test_restart_marks_interrupted_job_and_retains_output(self):
  j=self.store.create_job('reverse',{});self.store.claim_next();self.store.update_job(j['id'],partial={'results':[{'ok':True}]})
  self.store.recover_interrupted();job=self.store.get_job(j['id']);self.assertEqual(job['status'],'interrupted');self.assertEqual(len(job['partial']['results']),1)
if __name__=='__main__':unittest.main()
