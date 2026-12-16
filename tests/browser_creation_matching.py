"""Browser plugin not available; isolated Playwright context with synthetic model returns."""
from playwright.sync_api import sync_playwright
import json, zipfile, io
from pathlib import Path
with sync_playwright() as pw:
 b=pw.chromium.launch(channel="msedge",headless=True)
 ctx=b.new_context(accept_downloads=True,viewport={"width":1600,"height":1000})
 page=ctx.new_page(); errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
 page.goto("http://127.0.0.1:3014/canvas-design.html")
 state={"product":{"asin":"QA","market":"UK","name":"猫砂盆","rev":1,"facts":[{"id":"P1","text":"清洁","verified":True}],"images":["/qa.png"]},"sources":[{"id":"SRC","url":"https://example.com/video.mp4","title":"参考","rev":1}],"referenceSources":[],"analyses":{},"analysisRecords":{},"library":[{"id":k,"kind":k,"title":k,"text":"参考原话","visual":"参考画面","rev":1,"origin":"reverse","confirmed":True,"sourceId":"SRC","categoryKey":"litter-box","start":i,"end":i+1} for i,k in enumerate(["H","S","C"])],"canvasCreation":{"schema":1,"productKey":json.dumps(["QA","UK"],separators=(",",":")),"factIds":["P1"],"imageIds":["IMG01"],"referenceIds":["H","S","C"],"audience":"","scenario":"","goal":"","language":"en-GB","shots":[],"sourceId":"SRC"}}
 page.evaluate("s=>localStorage.setItem('meiying-canvas-creation-v1',JSON.stringify(s))",state)
 page.reload();page.locator('[data-creative-tool="script"]').click()
 for k in ["H","S","C"]:page.locator('[data-ca="match-add"][data-id="'+k+'"]').click()
 page.locator('[data-segment="S"][data-match-field="factIds"]').check()
 page.locator('[data-ca="match-confirm"]').click()
 page.locator('[data-ca="script-manual"]').click()
 page.locator('#handoff').wait_for(state='visible')
 prompt=page.locator('#handoff-text').input_value();assert 'segmentMatches' in prompt
 page.locator('#close-dialog').click()
 task=page.evaluate("JSON.parse(localStorage.getItem('meiying-canvas-creation-v1')).canvasCreation.matchConfirmation")
 response={"requestId":task["requestId"],"productKey":task["context"]["productKey"],"shots":[{"id":k+"01","kind":k,"title":k,"duration":3,"referenceIds":[k],"factIds":["P1"] if k=="S" else [],"imageIds":["IMG01"],"text":"","visual":"我方产品画面","blockers":[]} for k in ["H","S","C"]]}
 page.locator('[data-cfield="scriptPaste"]').fill(json.dumps(response,ensure_ascii=False));page.locator('[data-ca="script-import"]').click()
 assert page.locator('[data-cshot="1"][data-field="title"]').input_value()=="S"
 page.locator('[data-ca="approve"]').click()
 page.route('**/api/jobs',lambda r:r.fulfill(json={"ok":True,"job":{"id":"qa-job","status":"queued"}}))
 page.route('**/api/jobs/qa-job',lambda r:r.fulfill(json={"ok":True,"job":{"id":"qa-job","status":"done","result":{"raw":json.dumps(response)},"error":""}}))
 page.locator('[data-ca="script-auto"]').click();page.locator('[data-ca="script-poll"]').click()
 page.wait_for_function("JSON.parse(localStorage.getItem('meiying-canvas-creation-v1')).canvasCreation.scriptJob.status==='done'");assert '未覆盖现稿' in page.locator('body').inner_text()
 page.route('**/qa.png',lambda r:r.fulfill(path=str(Path('outputs/视频暂停按钮-20261211.png').resolve()),content_type='image/png'))
 page.locator('[data-ca="approve"]').click();print('verifying ZIP',flush=True)
 page.evaluate("()=>{const original=URL.createObjectURL;URL.createObjectURL=b=>{window.qaZip=b;return original(b)};}")
 with page.expect_download() as download:page.locator('[data-creative-mode="pack"]').evaluate("e=>e.click()");page.locator('[data-ca="export"]').click()
 raw=bytes(page.evaluate('async()=>Array.from(new Uint8Array(await window.qaZip.arrayBuffer()))'));z=zipfile.ZipFile(io.BytesIO(raw));assert 'script.md' in z.namelist();assert 'images/IMG01.png' in z.namelist();assert json.loads(z.read('manifest.json'))['status']=='reviewed_handoff'
 page.route('**/api/dreamina/status',lambda r:r.fulfill(json={'ok':True,'available':True,'authenticated':True,'displayName':'kk','message':'CLI已连接'}))
 page.locator('[data-ca="dreamina-status"]').click();page.get_by_text('CLI已连接 · 账号 kk',exact=True).wait_for()
 page.route('**/api/media',lambda r:r.fulfill(json={'ok':True,'media':{'id':'qa-media'}}))
 def sync_request(route):
  payload=route.request.post_data_json
  assert payload['kind']=='dreamina_sync'
  assert payload['payload']['packet']['images'][0]['mediaId']=='qa-media'
  route.fulfill(json={'ok':True,'job':{'id':'cli-sync','status':'queued'}})
 page.route('**/api/jobs',sync_request)
 page.route('**/api/jobs/cli-sync',lambda r:r.fulfill(json={'ok':True,'job':{'status':'done','result':{'webUrl':'https://jimeng.jianying.com/canvas/qa','imageCount':1,'scriptCount':3,'generated':False}}}))
 page.locator('[data-ca="dreamina-sync"]').click();page.locator('[data-ca="dreamina-poll"]').wait_for();page.locator('[data-ca="dreamina-poll"]').click()
 page.get_by_role('link',name='打开即梦画布 ↗').wait_for()
 out=Path('outputs/分段匹配双路验收');out.mkdir(parents=True,exist_ok=True);page.screenshot(path=str(out/'matching.png'),full_page=True)
 assert not errors,errors
 print(json.dumps({"passed":True,"manual_prompt":True,"matching_return":True,"automatic_queue":True,"existing_script_preserved":True,"errors":errors}))
 b.close()
