import tempfile,json,unittest
from pathlib import Path
from unittest.mock import patch
from pipeline import bridge
class BridgeRepairTests(unittest.TestCase):
 def test_job_preserves_source_identity_raw_and_requires_current_validation_policy(self):
  with tempfile.TemporaryDirectory() as tmp:
   root=Path(tmp);jobs=root/'jobs';analyses=root/'analyses';folder=jobs/'task';folder.mkdir(parents=True);analyses.mkdir()
   (folder/'job.json').write_text(json.dumps({'items':[{'videoId':'123','url':'https://example.com/video/123.mp4','sourceId':'P9_V2','sourceRev':3}]}),encoding='utf-8');(folder/'exit.txt').write_text('0')
   payload={'policy_version':2,'analysis':{'segments':[{'label':'B','start':0,'end':2}]}}
   (analyses/'123.json').write_text(json.dumps(payload),encoding='utf-8');(analyses/'123.md').write_text('Original full reply',encoding='utf-8')
   with patch.object(bridge,'JOBS',jobs),patch.object(bridge.rw,'ANALYSES',analyses):
    data=bridge.read_job('task');row=data['results'][0];self.assertTrue(row['ok']);self.assertEqual(row['sourceId'],'P9_V2');self.assertEqual(row['sourceRev'],3);self.assertEqual(row['raw'],'Original full reply')
    del payload['policy_version'];(analyses/'123.json').write_text(json.dumps(payload),encoding='utf-8');self.assertFalse(bridge.read_job('task')['results'][0]['ok'])
if __name__=='__main__':unittest.main()
