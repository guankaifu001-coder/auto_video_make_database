import unittest,tempfile,os
from pathlib import Path
from pipeline.workflow_speech import command,synthesize,voices
from pipeline.workflow_store import WorkflowStore
class SpeechTests(unittest.TestCase):
 def test_numeric_rate_and_quoted_paths(self):
  code=command(Rate=0,TextPath="C:/example's/file.txt")[-1]
  self.assertIn('$Rate=0;',code)
  self.assertIn("example''s",code)
 @unittest.skipUnless(os.name=='nt','Windows installed speech')
 def test_actual_installed_voice_creates_audio_file(self):
  available=voices()
  if not available:self.skipTest('No installed voices')
  with tempfile.TemporaryDirectory() as tmp:
   root=Path(tmp);store=WorkflowStore(root);out=root/'outputs';out.mkdir()
   result=synthesize({'text':'This is our product.','voice':available[-1]['name'],'rate':0},out,lambda p:None,lambda:False,store)
   self.assertGreater(result['duration'],0);self.assertGreater(result['media']['size'],1000)
