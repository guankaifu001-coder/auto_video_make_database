"""Browser plugin unavailable; isolated Edge. One real company text-model call.
Reuses archived genuine Jimeng analysis, does not submit a new reverse/video task.
"""
import json,time,os
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'outputs/自动画布链路验收';OUT.mkdir(parents=True,exist_ok=True)
record=json.loads((ROOT/'.runtime/pipeline/analyses/7685779310640188705.json').read_text(encoding='utf-8'))
with sync_playwright() as w:
 b=w.chromium.launch(channel='msedge',headless=True);p=b.new_page(viewport={'width':1720,'height':1100},accept_downloads=True);errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 # Reuse the actual captured company response to verify UI recovery without further billing.
 live=os.environ.get('RUN_LIVE_MODEL')=='1'
 if not live:
  saved=json.loads((OUT/'live-model/task-result.json').read_text(encoding='utf-8'))
  def replay(route):
   context=route.request.post_data_json['context'];r=json.loads(json.dumps(saved));raw=json.loads(r['raw']);raw['requestId']=context['requestId'];raw['productKey']=context['productKey'];r['raw']=json.dumps(raw,ensure_ascii=False)
   r['requestId']=context['requestId'];r['productKey']=context['productKey']
   route.fulfill(json={'ok':True,'job':{'id':'auto-reference-replay','status':'queued'}})
   p.route('**/api/jobs/auto-reference-replay',lambda rt:rt.fulfill(json={'ok':True,'job':{'id':'auto-reference-replay','status':'done','result':r}}))
  p.route('**/api/product-agent/tasks',replay)
 def state():return p.evaluate("JSON.parse(localStorage.getItem('meiying-three-video-v2'))")
 try:
  p.goto('http://127.0.0.1:3014/');p.locator('.workflow').wait_for()
  p.locator('[data-action="our-cat"]').nth(2).click()
  p.locator('[data-action="pick-our-product"][data-id$="::B0FXWHWV7D"]').click()
  p.locator('[data-action="cand-window"][data-window="all"]').click()
  pick=p.locator('[data-action="pick-video"][data-id="7685779310640188705"]')
  for i in range(40):
   if pick.count():break
   nxt=p.locator('[data-action="cand-page"]').filter(has_text='下一页')
   if not nxt.count() or nxt.is_disabled():raise AssertionError('saved video absent from matching candidate pages')
   nxt.click()
  pick.check();p.locator('[data-action="go-decompose"]').click();p.locator('[data-action="manual-handoff"]').click();sid=state()['sources'][0]['id']
  p.locator('[data-handoff-raw="'+sid+'"]').fill(json.dumps(record['analysis'],ensure_ascii=False))
  p.locator('[data-action="handoff-parse"][data-id="'+sid+'"]').click()
  p.wait_for_function("()=>JSON.parse(localStorage.getItem('meiying-three-video-v2')).library.length>0")
  p.locator('.workflow [data-id="3"]').click();p.locator('[data-wb-canvas="open"]').click()
  f=p.frame_locator('#workbench-creative-canvas');f.locator('.flow-toolbar').wait_for(timeout=30000)
  assert f.locator('.flow-match-score').count()>0
  assert f.locator('[data-flow-line]').count()>=5
  if f.locator('#creative-close-details').is_visible():f.locator('#creative-close-details').click()
  f.locator('#fit').click()
  p.screenshot(path=str(OUT/'00-默认推荐画布.png'),full_page=True)
  # Review the exact imported/source text in this isolated acceptance project.
  for box in f.locator('[data-flow="inspect"][data-id^="ref:"]').all():
   box.click();f.locator('[data-flow-ref-reviewed]').check()
  for box in f.locator('[data-flow="inspect"][data-id^="fact:"]').all():
   box.click();f.locator('[data-flow-verified]').check()
  if live:
   f.locator('[data-creative-tool="plan"]').click()
   f.locator('#inspect-body [data-cfield="goal"]').fill('真实调用验收 '+str(time.time_ns()))
   f.locator('#inspect-body [data-cfield="goal"]').press('Tab')
  f.locator('[data-flow="match-panel"]').click();panel=f.locator('[data-agent-panel]')
  panel.locator('[data-agent-provider]').filter(has_text='deepseek-flash').wait_for(timeout=30000)
  p.screenshot(path=str(OUT/'01-自动匹配画布.png'),full_page=True)
  panel.locator('[data-agent-consent]').check();panel.locator('[data-agent="generate"]').click()
  # Poll the same submitted job; never retry generation on timeout.
  for _ in range(150):
   if panel.locator('[data-agent="apply"]').is_visible():break
   message=panel.locator('[data-agent-job]').inner_text()
   if any(t in message for t in ['调用失败','需要处理','执行中断']):raise AssertionError(message)
   p.wait_for_timeout(1000)
  panel.locator('[data-agent="apply"]').wait_for(timeout=3000)
  panel.locator('[data-agent="apply"]').click()
  with p.expect_download() as dl:f.locator('[data-flow="export-script"]').click()
  dl.value.save_as(str(OUT/'B0FXWHWV7D-完整脚本.md'))
  p.locator('[data-wb-canvas="sync"]').click()
  p.wait_for_function("()=>JSON.parse(localStorage.getItem('meiying-three-video-v2')).canvasCreation?.shots?.length>0")
  s=state();(OUT/'验收项目.json').write_text(json.dumps(s,ensure_ascii=False,indent=2),encoding='utf-8')
  c=s['canvasCreation'];assert len(c['shots'])==len(c['segmentMatches']);assert abs(sum(x['duration'] for x in c['shots'])-15)<.2;assert c['autoProposal']['matches'];assert not c['approvedHash'];assert not errors,errors
  p.screenshot(path=str(OUT/'02-真实模型脚本.png'),full_page=True)
  report={'passed':True,'asin':s['product']['asin'],'videoId':record['video_id'],'reverse':'archived genuine Jimeng analysis reused, no fresh reverse call','model':c['rewriteResult']['provider'],'shots':len(c['shots']),'duration':sum(x['duration'] for x in c['shots']),'matches':c['autoProposal']['matches'],'freshTextCalls':1 if live else 0,'capturedRealCallsEarlier':2,'replay':not live,'videoGenerationCalls':0,'errors':errors}
  (OUT/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8');print(json.dumps(report,ensure_ascii=True))
 except Exception:
  p.screenshot(path=str(OUT/'failure.png'),full_page=True)
  (OUT/'failure-state.json').write_text(json.dumps(state(),ensure_ascii=False,indent=2),encoding='utf-8')
  print('PAGE',p.locator('body').inner_text()[-1200:].encode('unicode_escape').decode());print('ERRORS',errors);raise
 finally:b.close()
