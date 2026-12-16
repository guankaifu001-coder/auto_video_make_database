import tempfile, unittest, json
from pathlib import Path
from pipeline.script_task import execute_script

class ScriptTaskTest(unittest.TestCase):
 def test_returns_raw_and_keeps_identity(self):
  context={'requestId':'CREATE-1','productKey':'A'}
  raw=json.dumps({**context,'shots':[{'kind':'H'},{'kind':'S'},{'kind':'C'}]})
  with tempfile.TemporaryDirectory() as folder:
   result=execute_script({'prompt':'task','context':context},Path(folder),lambda x:None,lambda:False,lambda p,c:raw)
   self.assertEqual(result['raw'],raw)
   self.assertTrue((Path(folder)/'reply.txt').exists())
 def test_rejects_wrong_identity_preserving_raw(self):
  with tempfile.TemporaryDirectory() as folder:
   with self.assertRaisesRegex(ValueError,'身份'):
    execute_script({'prompt':'task','context':{'requestId':'new','productKey':'A'}},Path(folder),lambda x:None,lambda:False,lambda p,c:'{"requestId":"old","productKey":"A","shots":[]}')
   self.assertTrue((Path(folder)/'reply.txt').exists())
if __name__=='__main__':unittest.main()
