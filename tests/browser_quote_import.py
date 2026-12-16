"""Isolated browser regression using the exact user-provided response."""
from pathlib import Path
import json
from playwright.sync_api import sync_playwright
raw=Path('tests/fixtures/jimeng-unescaped-quotes.txt').read_text(encoding='utf-8')
with sync_playwright() as pw:
 b=pw.chromium.launch(channel='msedge',headless=True)
 page=b.new_page(viewport={'width':1600,'height':1000});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto('http://127.0.0.1:3014/canvas-design.html')
 state={'product':{'asin':'QA','name':'猫砂盆','market':'UK','rev':1,'facts':[],'images':[]},'sources':[{'id':'SRC','rev':1,'url':'https://example.com/reference.mp4','title':'参考视频','duration':29.93}],'referenceSources':[],'library':[],'analyses':{},'analysisRecords':{},'canvasCreation':{'schema':1,'productKey':'["QA","UK"]','factIds':[],'imageIds':[],'referenceIds':[],'sourceId':'SRC','shots':[],'reversePaste':'','scriptPaste':''}}
 page.evaluate('s=>localStorage.setItem("meiying-canvas-creation-v1",JSON.stringify(s))',state);page.reload()
 page.locator('#flow-step-type').select_option('reverse');page.locator('[data-flow="add-step"]').click()
 page.locator('[data-cfield="reversePaste"]').fill(raw);page.locator('[data-ca="reverse-import"]').click()
 page.wait_for_function('JSON.parse(localStorage.getItem("meiying-canvas-creation-v1")).library.length===8')
 saved=page.evaluate('JSON.parse(localStorage.getItem("meiying-canvas-creation-v1"))')
 assert saved['analyses']['SRC']['raw']==raw
 assert len(saved['analyses']['SRC']['segments'])==8
 assert len(saved['analyses']['SRC']['importWarnings'])>0
 assert all(not a['confirmed'] for a in saved['library'])
 assert saved['analyses']['SRC']['originalStructured']['hooks']==[]
 assert saved['analyses']['SRC']['originalStructured']['cta']['present'] is False
 assert page.locator('[data-node^="ref:"]').count()==8
 page.reload();page.wait_for_function('JSON.parse(localStorage.getItem("meiying-canvas-creation-v1")).library.length===8')
 saved=page.evaluate('JSON.parse(localStorage.getItem("meiying-canvas-creation-v1"))');assert saved['analyses']['SRC']['raw']==raw
 out=Path('outputs/引号格式兼容验收');out.mkdir(parents=True,exist_ok=True);page.screenshot(path=str(out/'回填成功.png'),full_page=True)
 assert not errors,errors
 print(json.dumps({'pass':True,'segments':8,'raw_preserved':True,'not_auto_confirmed':True,'canvas_cells':8,'reload_retains':True,'errors':errors}));b.close()
