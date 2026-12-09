import unittest,tempfile,json
from pathlib import Path
from pipeline.workflow_store import WorkflowStore
from pipeline.segment_store import SegmentStore
class SegmentStoreTests(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.store=WorkflowStore(Path(self.tmp.name));self.s=SegmentStore(self.store)
 def tearDown(self):self.tmp.cleanup()
 def payload(self):
  parts=[{'assetId':'H1','kind':'H','duration':3},{'assetId':'S1','kind':'S','duration':9},{'assetId':'C1','kind':'C','duration':3}]
  return {'context':{'productKey':'["A1","UK"]','productRev':1,'recipeId':'R1','product':{'asin':'A1','site':'UK','name':'Cat toilet','verifiedFacts':[{'id':'P1','text':'Auto clean'}]},'parts':parts},'style':'Same room','reviewed':True,'rows':[{**p,'title':'Our shot','text':'Our copy','visual':'Our product','factIds':['P1'] if p['kind']=='S' else [],'reviewed':True,'blockers':[],'prompt':'Generate own video'} for p in parts]}
 def test_stable_numbering_reuse_and_changed_product_separation(self):
  p=self.payload();one=self.s.create_plan(p);again=self.s.create_plan(p);self.assertEqual(one['id'],again['id']);self.assertEqual([s['code'] for s in one['segments']],['H001','S001','C001']);self.assertTrue((self.store.root/one['relativePath']/'manifest.json').is_file())
  p['rows'][1]['visual']='Changed action';two=self.s.create_plan(p);self.assertEqual(one['segments'][0]['id'],two['segments'][0]['id']);self.assertNotEqual(one['segments'][1]['id'],two['segments'][1]['id']);self.assertEqual(two['segments'][1]['code'],'S002')
  p['context']['product']['asin']='A2';p['context']['productKey']='["A2","UK"]';other=self.s.create_plan(p);self.assertNotEqual(one['segments'][0]['id'],other['segments'][0]['id'])
 def test_arbitrary_positive_plan_durations_are_accepted(self):
  for durations in ([2,4,2],[4,20,6],[5,80,5],[3,720,3]):
   p=self.payload()
   for row,part,d in zip(p['rows'],p['context']['parts'],durations):row['duration']=part['duration']=d
   plan=self.s.create_plan(p);self.assertEqual(sum(s['duration'] for s in plan['segments']),sum(durations))
 def test_unreviewed_missing_fact_bad_duration_are_rejected(self):
  for mutation in [lambda p:p.update(reviewed=False),lambda p:p['rows'][1].update(factIds=['BAD']),lambda p:p['rows'][0].update(reviewed=False),lambda p:p['rows'][0].update(duration=99)]:
   p=self.payload();mutation(p)
   with self.assertRaises(ValueError):self.s.create_plan(p)
 def test_mixing_rejects_unregistered_media_and_wrong_clip(self):
  plan=self.s.create_plan(self.payload())
  with self.assertRaises((ValueError,KeyError)):self.s.mix_payload({'planId':plan['id'],'productKey':plan['productKey'],'rows':[{'segmentId':s['id'],'clipId':'missing','in':0,'duration':s['duration']} for s in plan['segments']]})
 def test_non_fifteen_second_mix_has_actual_duration_in_file_and_manifest(self):
  import subprocess
  from pipeline.workflow_render import encoder
  from pipeline.workflow_executor import Executor
  from pipeline.segment_store import probe_video
  p=self.payload()
  for row,part,d in zip(p['rows'],p['context']['parts'],[6,7,6]):row['duration']=part['duration']=d
  plan=self.s.create_plan(p);file=Path(self.tmp.name)/'sample.mp4'
  subprocess.run([encoder(),'-y','-loglevel','error','-f','lavfi','-i','color=c=green:s=90x160:r=24','-t','8','-c:v','libx264','-preset','ultrafast','-pix_fmt','yuv420p',str(file)],check=True)
  media=self.store.add_media(file.name,'video/mp4',file.read_bytes());rows=[]
  for s in plan['segments']:
   clip=self.s.add_clip(s['id'],media['id']);self.s.review_clip(clip['id'],True,'Checked test clip')
   rows.append({'segmentId':s['id'],'clipId':clip['id'],'in':0,'duration':s['duration']})
  job=self.store.create_job('mix',{'planId':plan['id'],'productKey':plan['productKey'],'rows':rows})
  result=Executor(self.store)(job,lambda x:None,lambda:False);out=self.store.root/'outputs'/job['id']
  self.assertEqual(result['duration'],19);self.assertEqual(json.loads((out/'mix-manifest.json').read_text(encoding='utf-8'))['duration'],19)
  self.assertAlmostEqual(probe_video(out/'video.mp4')['duration'],19,delta=.1)
 def test_actual_version_files_review_guards_and_exact_trimmed_mix(self):
  import subprocess
  from pipeline.workflow_render import encoder
  from pipeline.workflow_executor import Executor
  plan=self.s.create_plan(self.payload());clips=[]
  for i,seg in enumerate(plan['segments']):
   file=Path(self.tmp.name)/('sample'+str(i)+'.mp4')
   subprocess.run([encoder(),'-y','-loglevel','error','-f','lavfi','-i','color=c='+['red','green','blue'][i]+':s=90x160:r=24','-t','10','-c:v','libx264','-preset','ultrafast','-pix_fmt','yuv420p',str(file)],check=True)
   media=self.store.add_media(file.name,'video/mp4',file.read_bytes());clip=self.s.add_clip(seg['id'],media['id']);self.assertTrue(Path(clip['path']).exists());self.assertEqual(clip['version'],1);clips.append(clip)
  payload={'planId':plan['id'],'productKey':plan['productKey'],'rows':[{'segmentId':s['id'],'clipId':v['id'],'in':.5,'duration':s['duration']} for s,v in zip(plan['segments'],clips)]}
  with self.assertRaisesRegex(ValueError,'审片'):self.s.mix_payload(payload)
  for c in clips:self.s.review_clip(c['id'],True,'Checked own product and action')
  bad={**payload,'productKey':'WRONG'}
  with self.assertRaisesRegex(ValueError,'商品'):self.s.mix_payload(bad)
  import copy
  bad=copy.deepcopy(payload);bad['rows'][0]['clipId']=clips[1]['id']
  with self.assertRaisesRegex(ValueError,'其他'):self.s.mix_payload(bad)
  bad=copy.deepcopy(payload);bad['rows'][1]['in']=2
  with self.assertRaisesRegex(ValueError,'越界'):self.s.mix_payload(bad)
  second=self.s.add_clip(plan['segments'][0]['id'],clips[0]['mediaId']);self.assertEqual(second['version'],2);self.assertFalse(second['reviewed']);self.assertTrue(Path(clips[0]['path']).exists())
  job=self.store.create_job('mix',payload);result=Executor(self.store)(job,lambda v:None,lambda:False);output=self.store.root/'outputs'/job['id']/'video.mp4';self.assertTrue(output.exists());self.assertEqual(result['duration'],15)
  from pipeline.segment_store import probe_video
  meta=probe_video(output);self.assertAlmostEqual(meta['duration'],15,places=1);self.assertEqual((meta['width'],meta['height']),(576,1024))
  # Verify video content order, not just container duration.
  for at,dominant in [(1,0),(5,1),(13,2)]:
   raw=subprocess.run([encoder(),'-v','error','-ss',str(at),'-i',str(output),'-frames:v','1','-vf','scale=1:1','-f','rawvideo','-pix_fmt','rgb24','-'],capture_output=True,check=True).stdout
   self.assertGreater(raw[dominant],max(raw[i] for i in range(3) if i!=dominant))
if __name__=='__main__':unittest.main()
