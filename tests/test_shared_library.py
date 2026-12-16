import tempfile,unittest
from pipeline.workflow_store import WorkflowStore,Conflict
from pipeline.shared_library import SharedLibrary
class SharedLibraryTest(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.store=WorkflowStore(self.tmp.name);self.library=SharedLibrary(self.store)
  self.asset={'id':'LIB-test','type':'scene','subtype':'','title':'客厅','owner':{'projectId':'A','projectName':'项目A','productAsin':'A'},'payload':{'description':'暖色客厅'},'status':'reviewed','originKey':'one'}
 def tearDown(self):self.tmp.cleanup()
 def test_deduplicates_and_retains_original_owner_when_referenced(self):
  self.library.publish([self.asset]);self.library.publish([self.asset]);self.library.use('LIB-test',{'projectId':'B','projectName':'项目B'});self.library.use('LIB-test',{'projectId':'B','projectName':'项目B'})
  row=self.library.list()[0];self.assertEqual(len(self.library.list()),1);self.assertEqual(row['owner']['projectId'],'A');self.assertEqual(len(row['usedBy']),1)
 def test_owner_or_content_cannot_be_overwritten(self):
  self.library.publish([self.asset]);changed={**self.asset,'owner':{'projectId':'B','projectName':'项目B'}}
  with self.assertRaises(Conflict):self.library.publish([changed])
  self.assertEqual(self.library.list()[0]['owner']['projectId'],'A')
 def test_missing_ownership_and_unknown_types_are_rejected(self):
  with self.assertRaises(ValueError):self.library.publish([{**self.asset,'owner':{}}])
  with self.assertRaises(ValueError):self.library.publish([{**self.asset,'type':'other'}])
 def test_delete_hides_asset_without_destroying_usage_and_can_restore(self):
  self.library.publish([self.asset]);self.library.use('LIB-test',{'projectId':'B','projectName':'项目B'})
  self.library.trash('LIB-test')
  self.assertEqual(self.library.list(),[])
  deleted=self.library.list(include_deleted=True)[0];self.assertTrue(deleted['deletedAt']);self.assertEqual(len(deleted['usedBy']),1)
  with self.assertRaises(ValueError):self.library.use('LIB-test',{'projectId':'C','projectName':'项目C'})
  self.library.restore('LIB-test');self.assertEqual(len(self.library.list()),1)
 def test_project_resync_does_not_resurrect_deleted_asset(self):
  self.library.publish([self.asset]);self.library.trash('LIB-test');self.library.publish([self.asset]);self.assertEqual(self.library.list(),[])
 def test_edit_survives_resync_and_preserves_owner_and_original(self):
  self.library.publish([self.asset]);self.library.edit('LIB-test',{'title':'新名称','description':'新说明'},1)
  self.library.publish([self.asset]);a=self.library.list()[0];self.assertEqual(a['title'],'新名称');self.assertEqual(a['revision'],2);self.assertEqual(a['owner']['projectId'],'A');self.assertEqual(a['payload']['description'],'新说明')
  with self.assertRaises(Conflict):self.library.edit('LIB-test',{'title':'过期修改'},1)
 def test_deleted_asset_cannot_be_edited_and_foreign_ownership_cannot_be_changed(self):
  self.library.publish([self.asset])
  with self.assertRaises(ValueError):self.library.edit('LIB-test',{'owner':{'projectId':'B'}},1)
  self.library.trash('LIB-test')
  with self.assertRaises(ValueError):self.library.edit('LIB-test',{'title':'deleted'},1)
 def test_replace_product_image_keeps_original_record_and_uses_media_identity(self):
  original={**self.asset,'type':'product','payload':{'images':['http://old/image.jpg'],'rights':{'license':'old-license'}}}
  self.library.publish([original]);media=self.store.add_media('new.png','image/png',b'new image data')
  self.library.edit('LIB-test',{'mediaId':media['id']},1);a=self.library.list()[0];self.assertEqual(a['payload']['mediaId'],media['id']);self.assertEqual(a['payload']['source']['kind'],'user_upload');self.assertEqual(a['payload']['previousMedia']['rights']['license'],'old-license');self.assertNotIn('rights',a['payload'])
 def test_inherited_draft_name_is_corrected_and_new_index_id_does_not_duplicate(self):
  bad={**self.asset,'owner':{'projectId':'draft-old','projectName':'沙发素材研究 · 第01批','productAsin':'CAT','productName':'智能猫砂盆','market':'DE'}}
  self.library.publish([bad]);a=self.library.list()[0];self.assertNotIn('沙发',a['owner']['projectName']);self.assertIn('未保存项目',a['owner']['projectName'])
  corrected={**bad,'id':'LIB-new-index','owner':a['owner']};self.library.publish([corrected]);self.assertEqual(len(self.library.list()),1)
 def test_saved_project_name_is_authoritative_and_legitimate_sofa_project_is_preserved(self):
  self.store.save_project('real',{'batch':'真实沙发研究项目'},0)
  self.library.publish([{**self.asset,'owner':{'projectId':'real','projectName':'旧标题','productName':'猫砂盆'}}]);self.assertEqual(self.library.list()[0]['owner']['projectName'],'真实沙发研究项目')
 def test_saved_project_rename_updates_ownership_and_alias_keeps_deletion_effective(self):
  self.store.save_project('real',{'batch':'项目原名'},0)
  original={**self.asset,'owner':{'projectId':'real','projectName':'项目原名'}};self.library.publish([original])
  self.store.save_project('real',{'batch':'项目新名'},1);a=self.library.list()[0];self.assertEqual(a['owner']['projectName'],'项目新名')
  self.library.publish([{**original,'id':'LIB-alias','owner':a['owner']}]);self.library.trash('LIB-alias');self.assertEqual(self.library.list(),[]);self.library.restore('LIB-test');self.assertEqual(len(self.library.list()),1)
if __name__=='__main__':unittest.main()
