"""Browser plugin unavailable; installed Playwright/Edge checks real shared workflow.

Generation/quote responses are protocol fixtures: no CLI or paid generation is invoked.
Plan creation, clip storage/review, playback and local FFmpeg mix use real APIs.
"""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'.runtime/native-production-qa'
OUT.mkdir(parents=True,exist_ok=True)
BASE='http://127.0.0.1:3017'
VIDEO='e1c3519a0ef52ed281926a619c2592e77240b2e57b849556c18d177b76ab2631'
IMAGE='208d398db547928f7aa57b59f77b33b947a48b3487ae54c9cfdfdfd16288efe7'

with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='msedge',headless=True)
    context=browser.new_context(viewport={'width':1600,'height':1100})
    page=context.new_page(); errors=[]; submissions=[]; quotes=[]; fixtures=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    def generation_route(route):
        req=route.request
        if req.url.endswith('/tasks') and req.method=='GET':
            route.fulfill(json={'ok':True,'tasks':fixtures})
        elif req.url.endswith('/tasks') and req.method=='POST':
            payload=req.post_data_json; quotes.append(payload)
            task={'id':'qa-native-quote','settings':payload['settings'],'status':'awaiting_approval','message':'QA协议报价，不触发即梦','quote':{'totalMaxCredits':80},'accountName':'QA测试账号','quoteFingerprint':'qa-price','submitAttempted':False}
            fixtures.append(task);route.fulfill(json={'ok':True,'task':task})
        elif req.url.endswith('/submit'):
            submissions.append(req.post_data_json)
            route.fulfill(status=400,json={'ok':False,'error':'QA禁止付费提交'})
        else:route.continue_()
    context.route('**/api/dreamina/generation/tasks**',generation_route)
    page.goto('http://127.0.0.1:3014/')
    page.locator('.workflow').wait_for(state='attached',timeout=60000)
    seed=page.evaluate("""async ({image})=>{
      const m=await import('./generation-package.mjs?v=20261211-segment-script-1');
      const s=JSON.parse(localStorage.getItem('meiying-three-video-v2'));
      s.product={asin:'QA-NATIVE-'+Date.now(),market:'UK',rev:1,name:'QA白球流程测试（非营销素材）',size:'测试',material:'测试',facts:[{id:'P1',text:'测试图是白色圆球',verified:true}],images:[image]};
      s.recipes=[];s.activeRecipe=null;s.library=[];s.sources=[];s.referenceSources=[];s.analyses={};s.analysisRecords={};s.sellingPlans={};
      s.canvasCreation={...m.newCreation(s.product),factIds:['P1'],imageIds:['IMG01']};
      const c=m.creationContext(s);
      m.readScriptReturn(s,JSON.stringify({requestId:c.requestId,productKey:c.productKey,shots:['H','S','C'].map(kind=>({id:kind,kind,title:'QA '+kind+' 测试镜头',duration:4,factIds:kind==='S'?['P1']:[],imageIds:['IMG01'],visual:'白色圆球与灰色背景，测试视频回传流程',text:'',blockers:[]}))}));
      m.approveCreation(s);s.workspaceStep=3;s.workspaceCanvasMode=true;
      localStorage.setItem('meiying-three-video-v2',JSON.stringify(s));
      return s;
    }""",{'image':BASE+'/api/media/'+IMAGE})
    # Install the fixture before any startup request can persist the old state.
    page.evaluate("s=>sessionStorage.setItem('native-qa-seed',JSON.stringify(s))",seed)
    page.add_init_script("const qaSeed=sessionStorage.getItem('native-qa-seed');if(qaSeed){localStorage.setItem('meiying-three-video-v2',qaSeed);sessionStorage.removeItem('native-qa-seed');}")
    page.reload()
    frame=page.frame_locator('#workbench-creative-canvas')
    try:
        frame.locator('.demo-label').filter(has_text='已绑定当前工作台方案').wait_for(timeout=30000)
    except Exception:
        page.screenshot(path=str(OUT/'failure-initial.png'),full_page=True)
        print(json.dumps({'errors':errors,'frames':[f.url for f in page.frames],'label':frame.locator('.demo-label').all_text_contents()},ensure_ascii=False),flush=True)
        raise
    frame.locator('[data-creative-tool="clips"]').click()
    frame.locator('[data-ng="prepare"]').click()
    frame.locator('.ng-shots button').first.wait_for(timeout=30000)
    page.wait_for_function("JSON.parse(localStorage.getItem('meiying-three-video-v2')).canvasCreation.production?.plan?.id")
    state=page.evaluate("JSON.parse(localStorage.getItem('meiying-three-video-v2'))")
    plan=state['canvasCreation']['production']['plan'];sid=plan['segments'][0]['id']
    frame.locator('[data-ng-field="model"]').select_option('seedance_2.5')
    frame.locator('[data-ng-field="uploadConsent"]').check()
    frame.locator('[data-ng="quote"]').click()
    frame.locator('[data-ng-approve]').wait_for(timeout=30000)
    assert quotes[-1]['settings']['segmentId']==sid
    assert quotes[-1]['settings']['duration']==4
    assert quotes[-1]['settings']['prompt']==plan['segments'][0]['prompt']
    assert quotes[-1]['settings']['mediaIds']==[IMAGE]
    frame.locator('[data-ng="submit"]').click()
    assert not submissions
    frame.locator('[data-ng-approve]').check()
    frame.locator('[data-ng="reload"]').click()
    assert frame.locator('[data-ng-approve]').is_checked()
    frame.locator('[data-ng-owner="mixCaptions"]').check()
    page.wait_for_function("JSON.parse(localStorage.getItem('meiying-three-video-v2')).canvasCreation.production.mixCaptions===true")
    frame.locator('[data-ng-owner="mixCaptions"]').uncheck()
    page.wait_for_function("JSON.parse(localStorage.getItem('meiying-three-video-v2')).canvasCreation.production.mixCaptions===false")
    assert frame.locator('#handoff[open]').count()==0
    assert len(context.pages)==1
    # Switch into the existing sixth step, without another generator iframe.
    page.locator('.workflow [data-id="5"]').click()
    host=page.locator('[data-shot-generation]')
    host.locator('[data-ng-approve]').wait_for(timeout=30000)
    assert host.get_attribute('data-shot-generation')=='canvas'
    assert page.locator('#jimeng-workspace').count()==0
    assert page.locator('iframe').count()==0
    assert host.locator('.ng-task').count()==1
    # Reuse the earlier real test video as clearly labelled QA transport fixtures.
    clips=[]
    for seg in plan['segments']:
        resp=context.request.post(BASE+'/api/segments/'+seg['id']+'/versions',data={'mediaId':VIDEO})
        assert resp.ok,resp.text()
        clips.append(resp.json()['clip'])
    fixtures[0].update(status='done',message='QA协议完成；视频版本由真实片段API保存',clip=clips[0],media={'url':'/api/media/'+VIDEO},metadata=clips[0]['metadata'])
    host.locator('[data-ng="reload"]').click()
    video=host.locator('.ng-output video')
    video.wait_for(timeout=30000)
    page.wait_for_function("expected=>document.querySelector('[data-ng-version]')?.value===expected",arg=clips[0]['id'])
    video.evaluate('async v=>{v.muted=true;await v.play();}')
    assert video.evaluate('v=>v.videoWidth')>0
    video.evaluate('v=>{window.__nativeVideo=v;window.__nativeLoads=0;v.addEventListener("loadstart",()=>window.__nativeLoads++);}')
    host.locator('[data-ng="reload"]').click()
    assert video.evaluate('v=>v===window.__nativeVideo&&window.__nativeLoads===0')
    for seg in plan['segments']:
        host.locator('[data-ng="focus"][data-id="'+seg['id']+'"]').click()
        host.locator('[data-ng-note]').fill('QA协议测试：复用同一白球测试片，不是产品营销审片结论')
        host.locator('[data-ng="review"]').click()
        host.locator('[data-ng="unreview"]').wait_for()
    host.locator('[data-ng-owner="mixContinuity"]').check()
    host.locator('[data-ng="mix"]').click()
    host.get_by_role('link',name='下载成片 MP4').wait_for(timeout=90000)
    result_video=host.locator('.ng-mix video')
    result_video.evaluate('async v=>{v.muted=true;await v.play();}')
    assert abs(result_video.evaluate('v=>v.duration')-12)<.2
    page.screenshot(path=str(OUT/'six-step-native.png'),full_page=True)
    plan_id=plan['id']
    page.locator('.workflow [data-id="3"]').click()
    if page.locator('[data-wb-canvas="open"]').count():
        page.locator('[data-wb-canvas="open"]').click()
    frame=page.frame_locator('#workbench-creative-canvas')
    frame.locator('.demo-label').filter(has_text='已绑定当前工作台方案').wait_for(timeout=30000)
    frame.locator('[data-creative-tool="clips"]').click()
    frame.get_by_role('link',name='下载成片 MP4').wait_for(timeout=30000)
    assert frame.locator('[data-ng="unreview"]').count()==1
    shared=page.evaluate("JSON.parse(localStorage.getItem('meiying-three-video-v2')).canvasCreation.production")
    assert shared['plan']['id']==plan_id
    assert shared['nativeMixJob']
    page.screenshot(path=str(OUT/'canvas-native.png'),full_page=True)
    # Also exercise the existing reference-recipe path (not only the canvas plan).
    legacy_seed=page.evaluate("""async ()=>{
      const {prepareCanvasRecipe}=await import('./canvas-workbench-sync.mjs?v=20261210-canvas-sync-1');
      const m=await import('./segment-flow.mjs?v=20261211-assessment-repair-1');
      let s=JSON.parse(localStorage.getItem('meiying-three-video-v2'));
      s.product.category='沙发'; // Category-routing fixture only; no product claim.
      s=prepareCanvasRecipe(s);const r=s.recipes.at(-1),c=m.adaptationContext(r,s.product);
      r.assessment=m.parseAssessment(JSON.stringify({requestId:c.requestId,productKey:c.productKey,productRev:c.productRev,rows:c.parts.map(p=>({assetId:p.assetId,title:p.title,text:'',visual:'QA协议测试白球',factIds:p.kind==='S'?['P1']:[],scores:Object.fromEntries(m.SCORE_PARTS.map(([k,,max])=>[k,{value:max,reason:'QA接口协议验证，不是实物评分'}])),blockers:[],risks:[]}))}),c);
      r.assessment.rows.forEach(row=>row.reviewed=true);m.approveAssessment(r.assessment,c);
      r.segmentPlan=(await (await fetch('http://127.0.0.1:3017/api/segment-plans',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(m.planPayload(r.assessment,c))})).json()).plan;
      r.planFingerprint=m.reviewFingerprint(r.assessment);delete s.canvasCreation.production;s.workspaceStep=5;s.workspaceCanvasMode=false;
      localStorage.setItem('meiying-three-video-v2',JSON.stringify(s));
      return s;
    }""")
    page.evaluate("s=>sessionStorage.setItem('native-qa-seed',JSON.stringify(s))",legacy_seed)
    page.reload()
    legacy=page.locator('[data-shot-generation="recipe"]')
    try:
        legacy.locator('[data-ng="quote"]').wait_for(timeout=30000)
    except Exception:
        page.screenshot(path=str(OUT/'failure-legacy.png'),full_page=True)
        print(json.dumps({'errors':errors,'body':page.locator('body').inner_text()[:2400],'state':page.evaluate("({step:JSON.parse(localStorage.getItem('meiying-three-video-v2')).workspaceStep,recipe:JSON.parse(localStorage.getItem('meiying-three-video-v2')).activeRecipe})")},ensure_ascii=False),flush=True)
        raise
    assert legacy.locator('.ng-shots button').count()==3
    legacy.locator('[data-ng-field="uploadConsent"]').check()
    legacy.locator('[data-ng="quote"]').click()
    legacy.locator('[data-ng-approve]').wait_for(timeout=30000)
    assert quotes[-1]['settings']['segmentId']!=sid
    assert legacy.locator('.ng-task').count()==1
    page.set_viewport_size({'width':390,'height':844})
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
    page.screenshot(path=str(OUT/'native-mobile.png'),full_page=True)
    assert not submissions
    assert not errors,errors
    print(json.dumps({'passed':True,'shared_plan':plan_id,'native_no_generator_iframe':True,'quote_uses_reviewed_shot_and_images':True,'quote_is_protocol_fixture':True,'paid_submissions':0,'real_clip_review_and_mix':True,'video_preserved':True,'shared_mix_job':shared['nativeMixJob'],'errors':errors},ensure_ascii=False))
    browser.close()
