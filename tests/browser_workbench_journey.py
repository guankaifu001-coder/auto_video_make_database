# Browser plugin unavailable. Isolated Edge; all model outputs here are labelled protocol fixtures.
from playwright.sync_api import sync_playwright
from pathlib import Path
import json,subprocess,imageio_ffmpeg,sys
sys.path.insert(0,str(Path.cwd()))
from pipeline.segment_store import probe_video
out=Path('outputs/用户完整路径验收-20261210');out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as pw:
 b=pw.chromium.launch(channel='msedge',headless=True);p=b.new_page(viewport={'width':1440,'height':1000},accept_downloads=True);p.on('dialog',lambda d:d.accept());errors=[];p.on('pageerror',lambda e:errors.append(str(e)));checks=[]
 def state():return p.evaluate("JSON.parse(localStorage.getItem('meiying-three-video-v2'))")
 def active():
  s=state();return next(r for r in s['recipes'] if r['id']==s['activeRecipe'])
 def shot(name):p.screenshot(path=str(out/(name+'.png')))
 try:
  p.goto('http://192.168.0.52:3014/workbench.html');p.locator('.brand').wait_for()
  assert not state()['product'].get('asin');p.locator('[data-action="our-cat"][data-id="宠物家具"]').click();p.locator('[data-action="pick-our-product"][data-id$="::B0FSLC1BSP"]').click();assert state()['product']['market']=='UK';assert len(state()['product']['facts'])==5;checks.append('fresh user selects exact ASIN and market with 5 facts and 8 images')
  # Checkbox selections must preserve the video nodes, not rebuild their players.
  p.locator('.cand-video').first.evaluate('(v)=>v.dataset.qaIdentity="keep-player"')
  for i in range(3):p.locator('.cand-video input[data-action="pick-video"]').nth(i).check()
  assert p.locator('.cand-video[data-qa-identity="keep-player"]').count()==1;assert len(state()['candidatePicks'])==3;checks.append('3 video checkboxes preserve preview container identity')
  p.locator('[data-action="go-decompose"]').click();assert p.locator('[data-action="manual-handoff"]').is_visible();p.locator('[data-action="manual-handoff"]').click();sources=state()['sources'];assert len(sources)==3
  for index,source in enumerate(sources):
   sid=source['id'];p.locator('[data-handoff-raw="'+sid+'"]').wait_for()
   fixture={'product':'QA protocol fixture only, not observed video','category':'猫砂盆 / 猫厕所','script_type':'卖点讲解型','language':'无法确认','duration_seconds':6,'dna':'QA interface transport fixture; not video analysis','segments':[{'label':'B','name':'QA reference '+str(index+1),'start':0,'end':6,'text_en':'','text_zh':'','visual':'QA fixture only: product exterior overview','hook_type':'无','display_type':'B4美好呈现','selling_point':'QA exterior presentation','selling_point_tier':'未分级','audience':'QA','buying_point':'QA','evidence':'推测待核实：协议样例，非真实视频观察','method':'QA fixed view','reason':'QA transport only'}],'hooks':[],'selling_points':[],'cta':{'present':False,'start':None,'end':None,'text':'','action':'','goal':''},'edit_plan':[],'notes':'Protocol fixture only; not Jimeng output'}
   p.locator('[data-handoff-raw="'+sid+'"]').fill(json.dumps(fixture,ensure_ascii=False));p.locator('[data-action="handoff-parse"][data-id="'+sid+'"]').click();p.wait_for_function('(sid)=>JSON.parse(localStorage.getItem("meiying-three-video-v2")).analyses[sid]?.segments.length===1',arg=sid)
   if index<2:p.locator('[data-action="manual-handoff"]').click()
  checks.append('3 independent returns parsed without forcing hook or CTA')
  p.locator('.workflow [data-id="2"]').click();ids=[a['id'] for a in state()['library'] if a.get('sourceId') in [s['id'] for s in sources]];assert len(ids)==3
  for aid in ids:
   p.locator('[data-action="edit-asset"][data-id="'+aid+'"]').click();p.locator('#reference-category').select_option('litter-box');p.locator('#reference-confirmed').check();p.locator('[data-action="save-reference"]').click()
  checks.append('library category and explicit source review saved')
  p.locator('[data-action="continue-project"]').click();assert p.locator('.selling-plan').is_visible();assert not p.locator('.reference-assistant').get_attribute('open');assert p.locator('.plan-product-images img').count()==8
  # Unverified evidence must block preparation with an actionable message.
  p.locator('[data-plan-role="P01"]').select_option('core');p.locator('[data-plan-prepare]').click();assert '核实' in p.locator('#toast').inner_text()
  p.locator('[data-plan-verify="P01"]').check();p.locator('[data-plan-role="P02"]').select_option('support');p.locator('[data-plan-verify="P02"]').check();p.locator('[data-plan-field="audience"]').fill('QA multi-cat family')
  # Optional reference matching should flow into the same own-fact script, without a forced full canvas chain.
  p.locator('.reference-assistant>summary').click();p.locator('[data-selling-output="'+ids[0]+'"]').click();p.locator('.cb-card [data-selling-input="P01"]').click();pair=p.locator('.selling-review-pair').first;pair.locator('[data-selling-action="inspect"]').click();pair=p.locator('.selling-review-pair').first;pair.locator('[data-selling-note]').fill('QA: borrow static framing only; use our verified fact, not competitor parameters');pair.locator('[data-selling-action="review"]').click();pair=p.locator('.selling-review-pair').first;pair.locator('[data-selling-action="copy-agent"]').click();assert not errors,errors
  p.locator('.reference-assistant>summary').click();p.locator('[data-plan-prepare]').click();p.locator('[data-prod="copy-assess"]').wait_for();p.locator('[data-prod="copy-assess"]').click();c=active()['productionRequest'];assert [x['factId'] for x in c['sellingPlan']['items']]==['P01','P02'];assert len(c['parts'])==4;assert c['parts'][1]['assetId']==ids[0];assert c['parts'][1]['matchedFactIds']==['P01'];checks.append('optional green-to-blue match reviewed, LAN copy works, matching enters own script')
  shot('01-选定卖点已进入适配');checks.append('own core+support facts verified inline and both carried into adaptation')
  rows=[{'assetId':part['assetId'],'title':'QA protocol shot '+str(i+1),'text':'QA static own product presentation','visual':'Use own actual product photo; no moving parts or performance demonstration','factIds':part.get('plannedFactIds',[]),'scores':{k:{'value':v,'reason':'QA protocol fixture only, not model judgment'} for k,v in [('facts',40),('execution',25),('materials',20),('logic',15)]},'blockers':[],'risks':[]} for i,part in enumerate(c['parts'])]
  payload={'requestId':c['requestId'],'productKey':c['productKey'],'productRev':c['productRev'],'rows':rows}
  p.locator('[data-prod-paste]').fill(json.dumps(payload));p.wait_for_function('()=>{const s=JSON.parse(localStorage.getItem("meiying-three-video-v2"));return !!s.recipes.find(r=>r.id===s.activeRecipe).assessment}');assert p.locator('.plan-coverage-table').is_visible();p.locator('[data-prod-review-all]').check();p.locator('[data-prod="approve"]').click();p.locator('[data-prod-batch]').wait_for(state='attached',timeout=25000);plan=active()['segmentPlan'];assert len(plan['segments'])==4
  checks.append('review confirmation registers 4 clips on actual configured backend, no routing override');p.reload();p.locator('[data-prod-batch]').wait_for(state='attached');shot('02-分段任务自动编号')
  with p.expect_download() as dl:
   p.locator('.operator-advanced>summary').click();p.get_by_role('link',name='下载分段指令 ZIP',exact=True).click()
  dl.value.save_as(str(out/'QA-generation-package.zip'))
  with p.expect_download() as dl:p.locator('[data-prod="export-final"]').click()
  dl.value.save_as(str(out/'QA-final-script.json'));checks.append('generation ZIP and script downloaded before making clips')
  files=[]
  for seg in plan['segments']:
   f=out/(seg['code']+'_QA-static-not-AI.mp4');subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(),'-y','-f','lavfi','-i','color=c=0xeeeeee:s=576x1024:r=25','-t',str(seg['duration']),'-pix_fmt','yuv420p',str(f)],capture_output=True,check=True);files.append(str(f.resolve()))
  p.locator('[data-prod-batch]').set_input_files(files);p.wait_for_function('document.querySelectorAll("[data-prod-pending]").length===4');assert all(p.locator('[data-prod-pending]').nth(i).input_value()==seg['id'] for i,seg in enumerate(plan['segments']));p.locator('[data-prod="upload-batch"]').click();p.wait_for_function('()=>{const s=JSON.parse(localStorage.getItem("meiying-three-video-v2"));return s.recipes.find(r=>r.id===s.activeRecipe).pendingClipReturns.every(x=>x.status==="uploaded")}',timeout=45000)
  for i in range(4):
   p.wait_for_function('(id)=>document.querySelector(".operator-clip")?.dataset.prodCard===id',arg=plan['segments'][i]['id']);card=p.locator('.operator-clip');card.locator('video').evaluate('(v)=>v.play()');p.wait_for_function('document.querySelector(".operator-clip video").currentTime>0');card.locator('[data-prod="review-clip"]').click();p.wait_for_function('(n)=>{const s=JSON.parse(localStorage.getItem("meiying-three-video-v2"));const r=s.recipes.find(r=>r.id===s.activeRecipe);return r.segmentPlan.segments.filter(x=>(x.versions.find(v=>v.id===r.mixSelection?.[x.id]?.clipId)||x.versions.find(v=>v.reviewed)||x.versions[0])?.reviewed).length===n}',arg=i+1)
  checks.append('4 numbered files uploaded, actually played and explicitly reviewed')
  p.locator('[data-prod-continuity]').check();p.locator('[data-prod="mix"]').click();p.wait_for_function('()=>{const s=JSON.parse(localStorage.getItem("meiying-three-video-v2"));return !!s.recipes.find(r=>r.id===s.activeRecipe).mixResult}',timeout=45000)
  if p.locator('.workflow-task-dialog').is_visible():p.locator('[data-wf="close"]').click()
  with p.expect_download() as dl:p.get_by_role('link',name='下载成片 MP4',exact=True).click()
  dl.value.save_as(str(out/'QA-workflow-only-not-AI.mp4'));meta=probe_video(out/'QA-workflow-only-not-AI.mp4');assert abs(meta['duration']-sum(seg['duration'] for seg in plan['segments']))<.1;shot('03-四段混剪可下载')
  p.locator('.operator-result video').evaluate('(v)=>v.play()');p.wait_for_function('document.querySelector(".operator-result video").currentTime>0');checks.append('downloaded mix duration verified and actual in-page result plays')
  p.locator('[data-prod="save-solution"]').click();p.wait_for_function('()=>!!JSON.parse(localStorage.getItem("meiying-three-video-v2")).sharedProject?.id');p.locator('#workflow-center').click();p.locator('#shared-project-name').fill('QA_用户路径验收_协议样例非AI输出_20261210');p.locator('[data-wf="save-project"]').click();p.wait_for_function('()=>JSON.parse(localStorage.getItem("meiying-three-video-v2")).sharedProject?.revision===2');saved=state()['sharedProject'];savedRecipe=state()['activeRecipe'];
  p=b.new_page(viewport={'width':1440,'height':1000});p.on('dialog',lambda d:d.accept());p.on('pageerror',lambda e:errors.append(str(e)));p.goto('http://192.168.0.52:3014/workbench.html');p.locator('#workflow-center').click();p.locator('[data-wf="projects"]').click();p.locator('[data-wf="load-project"][data-id="'+saved['id']+'"]').click();p.wait_for_function('(id)=>JSON.parse(localStorage.getItem("meiying-three-video-v2")).sharedProject?.id===id',arg=saved['id']);assert state()['activeRecipe']==savedRecipe;assert len(state()['library'])>=3;assert len(active()['sellingPlan']['items'])==2;assert active()['mixResult'];p.locator('.operator-result video').evaluate('(v)=>v.play()');p.wait_for_function('document.querySelector(".operator-result video").currentTime>0');shot('04-保存后从新会话恢复');checks.append('one-click solution save and fresh-session restore retain references, facts, script, clip versions and playable result')
  assert not errors,errors;report={'pass':True,'entry':p.url,'backend':'normal configured 3017, versioned execution queue','fixture':'all reverse, assessment and clips labelled QA fixtures, not real AI output','checks':checks,'duration':meta['duration'],'errors':errors};(out/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8');print(json.dumps(report,ensure_ascii=True));b.close()
 except Exception:
  try:
   shot('failure');(out/'failure-state.json').write_text(json.dumps(state(),ensure_ascii=False,indent=2),encoding='utf-8');print('LAST_CHECKS',json.dumps(checks,ensure_ascii=True));print('TOAST',p.locator('#toast').inner_text().encode('unicode_escape').decode());print('BODY',p.locator('.workspace').inner_text()[-1200:].encode('unicode_escape').decode())
  except Exception:pass
  raise
