import io,json,tempfile,unittest
from pathlib import Path
from pipeline.rewrite_provider import RewriteProvider
from pipeline.workflow_jobs import NeedsAttention
class FakeOpener:
 def __init__(self):self.calls=[]
 def open(self,request,timeout):
  self.calls.append((request,timeout));return io.BytesIO(json.dumps({'choices':[{'message':{'content':'{"shots":[]}'},'finish_reason':'stop'}],'usage':{'total_tokens':15}}).encode())
class ProviderTests(unittest.TestCase):
 def test_flash_reserves_budget_for_script_only_on_supported_chat_models(self):
  with tempfile.TemporaryDirectory() as folder:
   opener=FakeOpener();provider=RewriteProvider(folder,opener)
   for model in ('deepseek-flash','deepseek-v4-flash','company-model'):
    provider.configure({'baseUrl':'https://model.example/v1','model':model,'apiKey':'test','maxOutputTokens':8192})
    provider.chat('脚本')
    body=json.loads(opener.calls[-1][0].data)
    self.assertEqual(body['max_tokens'],8192)
    if model=='company-model':self.assertNotIn('thinking',body)
    else:self.assertEqual(body['thinking'],{'type':'disabled'})
 def test_truncated_empty_body_preserves_usage_for_diagnostics(self):
  class Empty:
   def open(self,*a,**kw):
    return io.BytesIO(b'{"choices":[{"message":{"content":null},"finish_reason":"length"}],"usage":{"completion_tokens":8192}}')
  with tempfile.TemporaryDirectory() as folder:
   provider=RewriteProvider(folder,Empty())
   provider.configure({'baseUrl':'https://model.example/v1','model':'deepseek-flash','apiKey':'test'})
   text,meta=provider.chat('script')
   self.assertFalse(text)
   self.assertEqual(meta['finishReason'],'length')
   self.assertEqual(meta['usage']['completion_tokens'],8192)
 def test_key_stays_out_of_status_config_and_prompt_and_request_is_once(self):
  with tempfile.TemporaryDirectory() as folder:
   opener=FakeOpener();provider=RewriteProvider(folder,opener);status=provider.configure({'baseUrl':'https://model.example/v1','model':'company-model','apiKey':'private-test-key','apiStyle':'chat_completions'})
   self.assertNotIn('private-test-key',json.dumps(status));self.assertNotIn('private-test-key',provider.config_path.read_text())
   text,meta=provider.chat('只按我方事实改写',expected_fingerprint=status['fingerprint']);self.assertEqual(len(opener.calls),1);self.assertEqual(meta['usage']['total_tokens'],15)
   request,_=opener.calls[0];self.assertEqual(request.full_url,'https://model.example/v1/chat/completions');self.assertEqual(json.loads(request.data)['model'],'company-model');self.assertNotIn(b'private-test-key',request.data)
 def test_changed_config_is_not_called_without_a_fresh_approval(self):
  with tempfile.TemporaryDirectory() as folder:
   opener=FakeOpener();provider=RewriteProvider(folder,opener);before=provider.configure({'baseUrl':'https://model.example/v1','model':'first','apiKey':'local-key'})
   provider.configure({'model':'second'})
   with self.assertRaises(NeedsAttention):provider.chat('test',expected_fingerprint=before['fingerprint'])
   self.assertEqual(opener.calls,[])
 def test_plaintext_remote_url_and_invalid_output_limit_are_rejected(self):
  with tempfile.TemporaryDirectory() as folder:
   provider=RewriteProvider(folder)
   with self.assertRaises(ValueError):provider.configure({'baseUrl':'http://model.example/v1','model':'m','apiKey':'key'})
   with self.assertRaises(ValueError):provider.configure({'baseUrl':'https://model.example/v1','model':'m','apiKey':'key','maxOutputTokens':999999})
