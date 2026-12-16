"""Isolated browser and temporary service; never publishes QA assets to the live library."""
import sys,json,tempfile,threading,urllib.parse
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from http.server import ThreadingHTTPServer
from pipeline import workflow_server as api
from pipeline.workflow_store import WorkflowStore
from pipeline.shared_library import SharedLibrary
from playwright.sync_api import sync_playwright
with tempfile.TemporaryDirectory() as folder:
 api.STORE=WorkflowStore(folder);api.LIBRARY=SharedLibrary(api.STORE)
 server=ThreadingHTTPServer(('127.0.0.1',0),api.Handler);threading.Thread(target=server.serve_forever,daemon=True).start();port=server.server_port
 with sync_playwright() as pw:
  b=pw.chromium.launch(channel='msedge',headless=True);page=b.new_page(viewport={'width':1600,'height':1100});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.route('**/api/**',lambda route:route.continue_(url='http://127.0.0.1:'+str(port)+urllib.parse.urlsplit(route.request.url).path+('?' + urllib.parse.urlsplit(route.request.url).query if urllib.parse.urlsplit(route.request.url).query else '')))
  page.goto('http://127.0.0.1:3014/canvas-design.html')
  def state(code):
   return {'batch':'项目'+code,'libraryProjectId':'project-'+code,'product':{'asin':code,'market':'UK','name':'猫砂盆'+code,'rev':1,'facts':[],'images':['/own-'+code+'.png']},'sources':[],'referenceSources':[],'library':[],'analyses':{},'analysisRecords':{},'canvasCreation':{'schema':1,'productKey':json.dumps([code,'UK'],separators=(',',':')),'factIds':[],'imageIds':[],'referenceIds':[],'shots':[]}}
  a=state('A');a['libraryAssets']=[{'id':'scene1','type':'scene','title':'暖色客厅','description':'夕阳光线与浅色沙发','reviewed':True},{'id':'char1','type':'character','title':'布偶猫','description':'长毛重点色猫咪','reviewed':True},{'id':'style1','type':'style','title':'自然生活风','description':'手持自然光','reviewed':True}];a['sources']=[{'id':'V1','url':'https://example.com/ref.mp4','title':'来源原视频'}];a['library']=[{'id':'H01','rev':1,'kind':'H','title':'反差开场','text':'开场原话','visual':'原片开场','origin':'reverse','confirmed':True,'sourceId':'V1','start':0,'end':3}]
  def load(s):
   page.evaluate('s=>{localStorage.setItem("meiying-canvas-creation-v1",JSON.stringify(s));localStorage.removeItem("meiying-canvas-design-only")}',s);page.reload();page.locator('[data-creative-tool="match"]').click()
  load(a);page.locator('[data-shared-asset]').nth(4).wait_for();assert len(api.LIBRARY.list())==5
  load(state('B'));page.locator('[data-shared-asset]').nth(5).wait_for()
  hook=page.locator('[data-shared-asset]').filter(has=page.get_by_text('反差开场',exact=True));hook.locator('[data-sl="use"]').click();page.wait_for_function('JSON.parse(localStorage.getItem("meiying-canvas-creation-v1")).canvasCreation.referenceIds.length===1')
  scene=page.locator('[data-shared-asset]').filter(has=page.get_by_text('暖色客厅',exact=True));scene.locator('[data-sl="use"]').click();page.wait_for_function('JSON.parse(localStorage.getItem("meiying-canvas-creation-v1")).canvasCreation.libraryReferences.length===2')
  scene=page.locator('[data-shared-asset]').filter(has=page.get_by_text('暖色客厅',exact=True));scene.locator('[data-sl="remove"]').click();page.wait_for_function('JSON.parse(localStorage.getItem("meiying-canvas-creation-v1")).canvasCreation.libraryReferences.length===1');scene.locator('[data-sl="use"]').click();page.wait_for_function('JSON.parse(localStorage.getItem("meiying-canvas-creation-v1")).canvasCreation.libraryReferences.length===2')
  saved=page.evaluate('JSON.parse(localStorage.getItem("meiying-canvas-creation-v1"))');assert saved['product']['asin']=='B';assert saved['product']['images']==['/own-B.png'];assert saved['library'][0]['sharedOwner']['projectId']=='project-A'
  page.locator('[data-sl-filter="scope"]').select_option('project');assert page.locator('[data-shared-asset]').count()==1
  page.locator('[data-sl-filter="scope"]').select_option('all');scene=page.locator('[data-shared-asset]').filter(has=page.get_by_text('暖色客厅',exact=True));scene.locator('[data-sl="derive"]').click();page.locator('[data-sl-field="title"]').fill('夜间客厅B版');page.locator('[data-sl="save"]').click();page.get_by_text('夜间客厅B版',exact=True).wait_for()
  derivative=next(x for x in api.LIBRARY.list() if x['title']=='夜间客厅B版');assert derivative['owner']['projectId']=='project-B';assert derivative['payload']['derivedFrom']['owner']['projectId']=='project-A'
  page.locator('[data-sl="import"]').click();page.locator('[data-sl-import-files]').set_input_files([{'name':'批量客厅.png','mimeType':'image/png','buffer':__import__('base64').b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aVn0AAAAASUVORK5CYII=')},{'name':'风格说明.md','mimeType':'text/markdown','buffer':'自然光与浅木色'.encode()}])
  page.locator('[data-sl="import-save"]').click();page.get_by_text('已导入 2 项；失败 0 项。',exact=True).wait_for();page.locator('[data-sl="import-close"]').click()
  imported=page.locator('[data-shared-asset]').filter(has=page.get_by_text('批量客厅',exact=True));imported.wait_for();imported_id=imported.get_attribute('data-shared-asset')
  imported.locator('[data-sl="use"]').click();page.wait_for_function('JSON.parse(localStorage.getItem("meiying-canvas-creation-v1")).canvasCreation.libraryReferences.length===3')
  imported.locator('[data-sl="edit"]').click();page.locator('[data-sl-edit-field="title"]').fill('批量客厅修改版');page.locator('[data-sl-edit-field="description"]').fill('修改后的场景说明');page.locator('[data-sl="edit-save"]').click();page.get_by_text('批量客厅修改版',exact=True).wait_for()
  snapshot=page.evaluate('JSON.parse(localStorage.getItem("meiying-canvas-creation-v1")).canvasCreation.libraryReferences.find(a=>a.id==="'+imported_id+'")');assert snapshot['title']=='批量客厅'
  imported=page.locator('[data-shared-asset="'+imported_id+'"]');assert imported.locator('[data-sl="edit"]').count()==1;assert imported.locator('[data-sl="delete"]').count()==1

  page.on('dialog',lambda d:d.accept());imported.locator('[data-sl="delete"]').click();page.get_by_text('素材已移入回收站',exact=True).wait_for();assert page.locator('[data-shared-asset="'+imported_id+'"]').count()==0
  page.locator('[data-sl="refresh"]').click();page.get_by_text('风格说明',exact=True).wait_for();assert page.locator('[data-shared-asset="'+imported_id+'"]').count()==0
  page.locator('[data-sl="trash-view"]').click();deleted=page.locator('[data-shared-asset="'+imported_id+'"]');deleted.wait_for();assert deleted.locator('[data-sl="use"]').count()==0;deleted.locator('[data-sl="restore"]').click();page.locator('[data-sl="trash-view"]').click();page.locator('[data-shared-asset="'+imported_id+'"]').wait_for()
  assert len(next(a for a in api.LIBRARY.list() if a['id']==imported_id)['usedBy'])==1
  page.locator('[data-shared-asset="'+imported_id+'"] [data-sl="use"]').click();page.wait_for_function('JSON.parse(localStorage.getItem("meiying-canvas-creation-v1")).canvasCreation.libraryReferences.some(a=>a.title==="批量客厅修改版"&&a.revision===2)')
  page.reload();page.locator('[data-creative-tool="match"]').click();page.get_by_text('夜间客厅B版',exact=True).wait_for();page.get_by_text('批量客厅修改版',exact=True).wait_for();assert not errors,errors

  out=Path('outputs/跨项目素材库验收');out.mkdir(parents=True,exist_ok=True);page.screenshot(path=str(out/'跨项目素材归属与引用.png'),full_page=True)
  wb=b.new_page(viewport={'width':1600,'height':1100});wb.on('pageerror',lambda e:errors.append(str(e)))
  wb.route('**/api/**',lambda route:route.continue_(url='http://127.0.0.1:'+str(port)+urllib.parse.urlsplit(route.request.url).path))
  wb.goto('http://127.0.0.1:3014/workbench.html');wb.locator('.brand').wait_for();wb.locator('.workflow [data-id="2"]').click();wb.get_by_role('heading',name='跨项目素材库',exact=True).wait_for();wb.get_by_text('夜间客厅B版',exact=True).wait_for();assert not errors,errors
  wb.screenshot(path=str(out/'工作台统一素材库.png'),full_page=True)
  print(json.dumps({'passed':True,'edit_preserves_existing_snapshot':True,'batch_import':True,'delete_and_restore':True,'deleted_stays_deleted_on_refresh':True,'existing_references_preserved':True,'five_categories':True,'cross_project_reference':True,'owner_preserved':True,'product_unchanged':True,'scope_filter':True,'derived_version':True,'reload_persists':True,'errors':errors}));b.close()
 server.shutdown()
