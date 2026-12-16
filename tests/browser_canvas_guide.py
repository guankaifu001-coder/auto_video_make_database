"""Browser plugin unavailable. Real pointer selection/deletion, isolated QA canvas.
No model or video generation is submitted.
"""
from pathlib import Path
import json
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'.runtime/canvas-guide-qa';OUT.mkdir(parents=True,exist_ok=True)
seed={'schema':2,'batch':'教程示例','product':{'asin':'GUIDE-DEMO','market':'UK','name':'教程示例猫砂盆（非生产项目）','rev':1,'facts':[{'id':'P1','text':'我方内腔容量65L（教程示例）','verified':True}],'images':['http://127.0.0.1:3017/api/media/208d398db547928f7aa57b59f77b33b947a48b3487ae54c9cfdfdfd16288efe7']},'sources':[],'referenceSources':[],'analyses':{},'analysisRecords':{},'recipes':[],'library':[{'id':k,'kind':k,'title':{'H':'参考开场','S':'参考卖点：80L空间','C':'参考收尾'}[k],'text':'80L interior' if k=='S' else '参考表达示例','visual':'教程示例画面','start':i*4,'end':i*4+4,'origin':'reverse','confirmed':True,'rev':1,'categoryKey':'litter-box'} for i,k in enumerate(['H','S','C'])]}
seed['canvasCreation']={'schema':1,'productKey':'["GUIDE-DEMO","UK"]','factIds':['P1'],'imageIds':['IMG01'],'referenceIds':['H','S','C'],'audience':'','scenario':'','goal':'教程示例','language':'en-GB','shots':[],'segmentMatches':[{'referenceId':k,'factIds':['P1'] if k=='S' else [],'imageIds':['IMG01'],'note':''} for k in ['H','S','C']]}
with sync_playwright() as pw:
 b=pw.chromium.launch(channel='msedge',headless=True);p=b.new_page(viewport={'width':1500,'height':1000});errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 p.add_init_script('if(!sessionStorage.getItem("guide-seeded")){localStorage.setItem("meiying-canvas-creation-v1",'+json.dumps(json.dumps(seed,ensure_ascii=False))+');sessionStorage.setItem("guide-seeded","1");}')
 p.goto('http://127.0.0.1:3014/canvas-design.html');p.locator('[data-node="fact:P1"]').wait_for()
 p.locator('#fit').click()
 for _ in range(3):p.locator('#zoom-in').click()
 p.locator('#board').evaluate('el=>{el.scrollLeft=180;el.scrollTop=0;}')
 def select_line(kind):
  selector='[data-flow-edge="0"]' if kind=='binding' else '[data-flow-edge="1"]'
  point=p.locator(selector).evaluate('el=>{const at=el.getPointAtLength(el.getTotalLength()/2),p=new DOMPoint(at.x,at.y).matrixTransform(el.getScreenCTM());return {x:p.x,y:p.y};}')
  assert p.evaluate('p=>!!document.elementFromPoint(p.x,p.y)?.closest("[data-flow-edge]")',point)
  p.mouse.click(point['x'],point['y'])
 select_line('binding')
 p.locator('[data-flow="delete-edge"]').wait_for(state='visible',timeout=5000)
 assert p.locator('[data-flow-line="0"]').get_attribute('aria-selected')=='true'
 p.screenshot(path=str(OUT/'delete-selected-line.png'))
 p.locator('[data-flow="delete-edge"]').click()
 s=p.evaluate('JSON.parse(localStorage.getItem("meiying-canvas-creation-v1"))')
 assert s['canvasCreation']['flowGraph']['bindings']==[]
 assert s['canvasCreation']['segmentMatches'][1]['factIds']==[]
 assert len(s['library'])==3 and len(s['product']['facts'])==1
 assert len(s['canvasCreation']['segmentMatches'])==3
 # The remaining edge 0 is now an execution edge. Deleting it keeps all content.
 p.locator('#board').evaluate('el=>el.scrollLeft=350')
 point=p.locator('[data-flow-edge="0"]').evaluate('el=>{const at=el.getPointAtLength(el.getTotalLength()/2),p=new DOMPoint(at.x,at.y).matrixTransform(el.getScreenCTM());return {x:p.x,y:p.y};}')
 p.mouse.click(point['x'],point['y']);p.locator('[data-flow="delete-edge"]').click()
 s=p.evaluate('JSON.parse(localStorage.getItem("meiying-canvas-creation-v1"))')
 assert len(s['canvasCreation']['flowGraph']['links'])==2
 assert len(s['library'])==3
 # The canvas help button opens the current guide, with downloadable source.
 with p.expect_popup() as popup:p.locator('[data-creative-tool="help"]').click()
 guide=popup.value;guide.wait_for_load_state();assert '画布创作使用教程' in guide.title()
 assert guide.locator('article h2').count()==10
 assert guide.locator('article').get_by_text('删除选中连线',exact=False).count()>0
 assert guide.get_by_role('link',name='下载文字版').get_attribute('href')=='canvas-guide.md'
 assert guide.locator('figure img').evaluate('img=>img.complete&&img.naturalWidth>0')
 guide.screenshot(path=str(OUT/'guide-desktop.png'),full_page=True)
 guide.set_viewport_size({'width':390,'height':844})
 assert guide.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
 guide.screenshot(path=str(OUT/'guide-mobile.png'),full_page=True)
 assert p.get_by_role('link',name='画布教程 ↗').get_attribute('href')=='canvas-guide.html'
 assert not errors,errors
 print(json.dumps({'passed':True,'real_pointer_line_selection':True,'binding_and_execution_deleted':True,'content_preserved':True,'errors':errors}))
 b.close()
