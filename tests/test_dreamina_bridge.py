import tempfile,unittest
from pathlib import Path
from pipeline.dreamina_bridge import sync_canvas,stable_node,validate_packet,canvas_name,read_cli_receipt
from pipeline.workflow_jobs import NeedsAttention

class BridgeTest(unittest.TestCase):
 def test_use_short_name_without_changing_product_title(self):
  p=self.packet();p['product'].update(name='长标题和尺寸'*20,asin='B0F3DB3SX4',market='DE');p['requestId']='CREATE-3cb5d2ab'
  self.assertEqual(canvas_name(p),'B0F3DB3SX4 DE 3cb5d2ab')
  self.assertEqual(p['product']['name'],'长标题和尺寸'*20)
  p['product'].update(asin='-X'*80,market='market')
  self.assertLessEqual(len(canvas_name(p).encode()),30)
 def test_cli_error_on_stderr_is_an_error_receipt(self):
  error=b'{"schemaVersion":"2","ok":false,"error":{"code":2,"message":"The request parameters are invalid."},"meta":{"requestId":"request-01"}}'
  for out,err in [(error,b''),(b'',b'warning\n'+error),(b'{}',error)]:
   with self.assertRaisesRegex(NeedsAttention,'创建画布失败.*参数无效.*request-01'):
    read_cli_receipt(['canvas','create'],2,out,err)
  self.assertEqual(read_cli_receipt(['node','ls'],0,b'{"ok":true,"data":{"items":[]}}',b'warning'),{'items':[]})
  with self.assertRaisesRegex(NeedsAttention,'未收到可识别的回执'):
   read_cli_receipt(['node','create'],2,b'',b'bad output')
 def test_no_upload_if_returned_project_is_wrong(self):
  with tempfile.TemporaryDirectory() as folder:
   path=Path(folder)/'test.png';path.write_bytes(b'placeholder');calls=[]
   def cli(args,cancelled):
    calls.append(args);return {'project':{'projectId':'other'}}
   with self.assertRaisesRegex(NeedsAttention,'编号'):
    sync_canvas(self.packet(),Path(folder)/'journal',lambda _:path,lambda x:None,lambda:False,cli)
   self.assertEqual(len(calls),1)
 def packet(self):
  return {'schema':'meiying-generation-package-v1','status':'reviewed_handoff','requestId':'CREATE-1','productKey':'A','review':{'fingerprint':'abc'},'product':{'name':'产品','facts':[{'id':'P1','verified':True}]},'images':[{'id':'IMG01','mediaId':'media'}],'shots':[{'id':'H','kind':'H','title':'开场','imageIds':['IMG01'],'factIds':[],'visual':'画面','text':'','duration':3,'blockers':[]},{'id':'S','kind':'S','title':'卖点','imageIds':['IMG01'],'factIds':['P1'],'visual':'画面','text':'文案','duration':3,'blockers':[]},{'id':'C','kind':'C','title':'收尾','imageIds':['IMG01'],'factIds':[],'visual':'画面','text':'','duration':3,'blockers':[]}]}
 def test_refuses_unreviewed_or_missing_images(self):
  p=self.packet();p['status']='draft_not_ready'
  with self.assertRaises(ValueError):validate_packet(p)
  p=self.packet();p['images'][0].pop('mediaId')
  with self.assertRaises(ValueError):validate_packet(p)
 def test_sync_is_resumable_and_never_runs_generation(self):
  calls=[]
  def cli(args,cancelled):
   calls.append(args)
   if args[:2]==['canvas','create']:return {'project':{'projectId':args[args.index('--project-id')+1],'webUrl':'https://jimeng.jianying.com/canvas/test'}}
   if args[:2]==['resource','upload']:return {'resourceId':'resource'}
   return {'node':{'nodeId':args[args.index('--node-id')+1]}}
  with tempfile.TemporaryDirectory() as folder:
   root=Path(folder);img=root/'image.png';img.write_bytes(b'placeholder')
   result=sync_canvas(self.packet(),root/'journal',lambda _:img,lambda x:None,lambda:False,cli)
   count=len(calls);again=sync_canvas(self.packet(),root/'journal',lambda _:img,lambda x:None,lambda:False,cli)
   self.assertEqual(count,len(calls));self.assertEqual(result,again)
   self.assertEqual(result['generated'],False)
   self.assertFalse(any('--run' in call for call in calls))
   self.assertEqual(len(stable_node('example')),15)
 def test_no_canvas_write_if_image_unavailable(self):
  with tempfile.TemporaryDirectory() as folder:
   calls=[]
   with self.assertRaises(ValueError):sync_canvas(self.packet(),Path(folder),lambda _:Path(folder)/'missing',lambda x:None,lambda:False,lambda a,c:calls.append(a))
   self.assertEqual(calls,[])
if __name__=='__main__':unittest.main()
