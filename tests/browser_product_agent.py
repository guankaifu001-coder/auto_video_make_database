"""Browser plugin unavailable; UI uses the saved real model wording as a protocol fixture.
No further model request or paid video generation is sent by this test.
"""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'.runtime/product-agent-qa';OUT.mkdir(parents=True,exist_ok=True)
live=json.loads((OUT/'live/rewrite-result.json').read_text(encoding='utf-8'))
with sync_playwright() as pw:
 b=pw.chromium.launch(channel='msedge',headless=True);p=b.new_page(viewport={'width':1600,'height':1100});errors=[];calls=[];job=None
 p.on('pageerror',lambda e:errors.append(str(e)))
 def submit(route):
  global job
  payload=route.request.post_data_json;calls.append(payload);c=payload['context'];result=json.loads(json.dumps(live));result['requestId']=c['requestId'];result['productKey']=c['productKey']
  for shot in result['shots']:shot['duration']=5
  job={'id':'a'*32,'status':'done','error':'','result':{'raw':json.dumps(result,ensure_ascii=False),'replacements':result['replacements'],'audit':result['audit'],'provider':{'model':'deepseek-flash','verification':'Saved live wording; UI protocol fixture'}}}
  route.fulfill(json={'ok':True,'job':{'id':job['id'],'status':'queued'}})
 p.route('**/api/product-agent/tasks',submit)
 p.route('**/api/jobs/'+'a'*32,lambda route:route.fulfill(json={'ok':True,'job':job}))
 p.goto('http://127.0.0.1:3014/');p.locator('.workflow').wait_for(state='attached')
 seed=p.evaluate("""async ()=>{
  const {newCreation}=await import('./generation-package.mjs?v=20261211-segment-script-1');
  const s=JSON.parse(localStorage.getItem('meiying-three-video-v2'));
  s.product={asin:'QA-REWRITE',market:'UK',name:'QA属性替换协议测试猫砂盆',rev:1,facts:[{id:'P1',text:'我方容量65L，材质为ABS塑料',verified:true},{id:'P_UNUSED',text:'未接入本次Agent的属性99L',verified:true}],images:['http://127.0.0.1:3017/api/media/208d398db547928f7aa57b59f77b33b947a48b3487ae54c9cfdfdfd16288efe7']};
  s.sources=[{id:'SRC-QA',rev:1,title:'已反解的QA参考',url:'https://example.com/test',enabled:true}];s.referenceSources=[];s.analyses={};s.analysisRecords={};s.recipes=[];s.activeRecipe=null;s.sellingPlans={};
  s.library=[['H','H','开场','meet this product','完整产品'],['S','S','参考容量与材质','80L stainless steel litter box','参考产品'],['C','C','收尾','learn more','产品收尾']].map(([id,kind,title,text,visual],i)=>({id,kind,title,text,visual,rev:1,origin:'reverse',confirmed:true,categoryKey:'litter-box',sourceId:'SRC-QA',sourceRev:1,start:i*4,end:i*4+4}));
  s.library.push({...s.library[1],id:'R_UNUSED',title:'未连入Agent的参考',text:'unconnected 99L reference'});
  s.canvasCreation={...newCreation(s.product),sourceId:'SRC-QA',factIds:['P1','P_UNUSED'],imageIds:['IMG01'],referenceIds:['H','S','C','R_UNUSED'],segmentMatches:['H','S','C'].map(referenceId=>({referenceId,factIds:referenceId==='S'?['P1']:[],imageIds:['IMG01'],note:''}))};
  s.workspaceStep=3;s.workspaceCanvasMode=true;return s;
 }""")
 p.evaluate("s=>sessionStorage.setItem('rewrite-qa-seed',JSON.stringify(s))",seed)
 p.add_init_script("const rewriteSeed=sessionStorage.getItem('rewrite-qa-seed');if(rewriteSeed){localStorage.setItem('meiying-three-video-v2',rewriteSeed);sessionStorage.removeItem('rewrite-qa-seed');}")
 p.reload();f=p.frame_locator('#workbench-creative-canvas');f.locator('.flow-toolbar').wait_for(timeout=30000)
 f.locator('[data-flow="inspect"][data-id="ref:S"]').click()
 assert '80L' in f.locator('#inspect-body').inner_text()
 assert f.locator('#inspect-run').is_hidden()
 assert f.locator('[data-node="reverse"]').count()==0
 f.locator('#creative-close-details').click()
 def connect(a,b):
  f.locator('[data-flow-node="'+a+'"][data-flow-port="right"]').click()
  f.locator('[data-flow-node="'+b+'"][data-flow-port="left"]').click()
 connect('ref:H','ref:S');connect('ref:S','ref:C');connect('ref:C','script')
 f.locator('[data-flow="match-panel"]').click()
 panel=f.locator('[data-agent-panel]');panel.locator('[data-agent-provider]').filter(has_text='deepseek-flash').wait_for(timeout=30000)
 panel.locator('[data-agent="generate"]').click();assert not calls
 assert panel.locator('[data-agent-config="apiKey"]').input_value()==''
 panel.locator('[data-agent-consent]').check();panel.locator('[data-agent="generate"]').click()
 panel.locator('[data-agent="apply"]').wait_for(timeout=15000)
 assert len(calls)==1 and calls[0]['approved'] and calls[0]['context']['targetDuration']==15
 assert [r['id'] for r in calls[0]['context']['references']]==['H','S','C']
 assert [fact['id'] for fact in calls[0]['context']['product']['facts']]==['P1']
 assert calls[0]['context']['flowInput']['inputLinks']==[{'from':'ref:C','to':'script'}]
 assert '99L' not in json.dumps(calls)
 assert calls[0]['context']['references'][1]['text']=='80L stainless steel litter box'
 assert 'apiKey' not in json.dumps(calls)
 assert '65L' in panel.locator('[data-agent-result]').inner_text()
 assert 'ABS plastic' in panel.locator('[data-agent-result]').inner_text()
 panel.locator('[data-agent="apply"]').click()
 p.wait_for_function("JSON.parse(localStorage.getItem('meiying-three-video-v2')).canvasCreation.scriptOrigin==='product_attribute_agent'")
 s=p.evaluate("JSON.parse(localStorage.getItem('meiying-three-video-v2'))")
 text=' '.join(shot['text'] for shot in s['canvasCreation']['shots'])
 assert '65-litre' in text and 'ABS plastic' in text and '80L' not in text and 'stainless' not in text
 assert not s['canvasCreation']['approvedHash']
 assert s['library'][1]['text']=='80L stainless steel litter box'
 assert sum(shot['duration'] for shot in s['canvasCreation']['shots'])==15
 f.locator('#inspect-body').evaluate('el=>el.scrollTop=0');p.screenshot(path=str(OUT/'agent-in-workbench.png'))
 # The rewritten draft can enter the original real video plan after human review.
 f.locator('[data-ca="approve"]').click()
 f.locator('[data-creative-tool="clips"]').click()
 f.locator('[data-ng="prepare"]').click()
 f.locator('.ng-shots button').first.wait_for(timeout=30000)
 f.locator('#save-creation').click()
 p.wait_for_function("JSON.parse(localStorage.getItem('meiying-three-video-v2')).canvasCreation.production?.plan?.id")
 ready=p.evaluate("JSON.parse(localStorage.getItem('meiying-three-video-v2')).canvasCreation.production.plan")
 assert sum(seg['duration'] for seg in ready['segments'])==15
 prompts=' '.join(seg['prompt'] for seg in ready['segments'])
 assert '65-litre' in prompts and 'ABS plastic' in prompts and '80L' not in prompts
 # Editing the mapping keeps the old result but blocks applying it to new inputs.
 f.locator('[data-flow="match-panel"]').click();f.locator('[data-matching-details]>summary').click();f.locator('[data-segment="S"][data-match-field="note"]').fill('新的镜头适配要求')
 old=s['canvasCreation']['shots']
 f.locator('[data-agent="apply"]').click()
 assert '商品或匹配已改变' in f.locator('#toast').inner_text()
 assert not errors,errors
 print(json.dumps({'passed':True,'reuse_analysis':True,'model':'deepseek-flash','provider_key_in_browser':False,'consent_required':True,'capacity_65L_and_ABS':True,'script_pending_review':True,'source_kept':True,'target_duration':15,'rewritten_script_to_real_video_plan':True,'stale_inputs_blocked':True,'new_model_requests':0,'errors':errors}))
 b.close()
