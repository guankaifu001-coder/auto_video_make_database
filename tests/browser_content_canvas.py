"""Browser plugin unavailable: isolated Playwright/Edge, no model submissions."""
from pathlib import Path
import json
from playwright.sync_api import sync_playwright
OUT=Path(__file__).resolve().parents[1]/'.runtime/content-canvas-qa'
OUT.mkdir(parents=True,exist_ok=True)
with sync_playwright() as pw:
    b=pw.chromium.launch(channel='msedge',headless=True)
    p=b.new_page(viewport={'width':1700,'height':1100})
    errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
    p.goto('http://127.0.0.1:3014/')
    p.locator('.workflow').wait_for(state='attached')
    seed=p.evaluate("""async ()=>{
      const {newCreation}=await import('./generation-package.mjs?v=20261211-segment-script-1');
      const s=JSON.parse(localStorage.getItem('meiying-three-video-v2'));
      s.product={asin:'QA-CONTENT-CANVAS',market:'UK',name:'QA独立卡片测试猫砂盆',rev:1,facts:[{id:'P01',text:'我方已核实：自动清洁，减少人工铲砂',verified:true},{id:'P02',text:'我方已核实：90升空间',verified:true}],images:['http://127.0.0.1:3017/api/media/208d398db547928f7aa57b59f77b33b947a48b3487ae54c9cfdfdfd16288efe7']};
      s.sources=[{id:'QA-SOURCE',rev:1,title:'QA参考分析协议样例',url:'https://example.com/qa',enabled:true}];s.referenceSources=[];s.analyses={};s.analysisRecords={};s.recipes=[];s.activeRecipe=null;s.sellingPlans={};
      s.library=[['H1','H','第一人称新品介绍','this is my new smart self cleaning cat litter box'],['S1','S','大容量空间','it has a roomy interior'],['S2','S','自动清洁演示','automatic cleaning'],['C1','C','完整产品收尾','see the product']].map(([id,kind,title,text],i)=>({id,kind,title,text,visual:'QA协议样例画面，不是真实原片观察',confirmed:true,origin:'reverse',rev:1,sourceId:'QA-SOURCE',sourceRev:1,categoryKey:'litter-box',start:i*4,end:i*4+4,sourceSnapshot:{title:'QA爆款分析样例',url:'https://example.com/qa'}}));
      s.canvasCreation={...newCreation(s.product),factIds:['P01','P02'],imageIds:['IMG01'],referenceIds:['H1','S1','S2','C1']};s.workspaceStep=3;s.workspaceCanvasMode=true;
      return s;
    }""")
    p.evaluate("s=>sessionStorage.setItem('content-qa-seed',JSON.stringify(s))",seed)
    p.add_init_script("const seed=sessionStorage.getItem('content-qa-seed');if(seed){localStorage.setItem('meiying-three-video-v2',seed);sessionStorage.removeItem('content-qa-seed');}")
    p.reload()
    f=p.frame_locator('#workbench-creative-canvas')
    f.locator('.flow-toolbar').wait_for(timeout=30000)
    f.locator('[data-node="fact:P01"]').wait_for()
    assert f.locator('.flow-content-node').count()==6
    assert f.locator('[data-node="ref:S1"]').inner_text().find('0–')<0
    assert f.locator('[data-node="reference"]').count()==0
    def click_ports(a,b):
        f.locator('[data-flow-node="'+a+'"][data-flow-port="right"]').click()
        f.locator('[data-flow-node="'+b+'"][data-flow-port="left"]').click()
    click_ports('fact:P01','ref:S2')
    click_ports('fact:P02','ref:S1')
    # Multiple candidates can refer to the same fact, independently of shot order.
    click_ports('fact:P01','ref:S1')
    # Exercise pointer dragging as well as click-to-connect, then remove that edge.
    f.locator('#fit').click()
    source=f.locator('[data-flow-node="fact:P02"][data-flow-port="right"]').bounding_box()
    target=f.locator('[data-flow-node="ref:S2"][data-flow-port="left"]').bounding_box()
    p.mouse.move(source['x']+source['width']/2,source['y']+source['height']/2)
    p.mouse.down();p.mouse.move(target['x']+target['width']/2,target['y']+target['height']/2,steps=10);p.mouse.up()
    f.locator('[data-flow="inspect"][data-id="fact:P02"]').click()
    f.locator('[data-flow="unlink"][data-a="P02"][data-b="S2"]').click()
    f.locator('#creative-close-details').click()
    for rid in ['H1','S1','S2','C1']:
        f.locator('[data-flow="include"][data-id="'+rid+'"]').click()
    f.locator('[data-flow="up"][data-id="S2"]').first.click()
    f.locator('#save-creation').click()
    p.wait_for_function("JSON.parse(localStorage.getItem('meiying-three-video-v2')).canvasCreation.flowGraph?.bindings.length===3")
    s=p.evaluate("JSON.parse(localStorage.getItem('meiying-three-video-v2'))")
    assert [r['referenceId'] for r in s['canvasCreation']['segmentMatches']]==['H1','S2','S1','C1']
    assert s['canvasCreation']['segmentMatches'][1]['factIds']==['P01']
    assert set(s['canvasCreation']['segmentMatches'][2]['factIds'])=={'P01','P02'}
    # Add/remove a real workflow step and reconnect its execution dependency.
    f.locator('#flow-step-type').select_option('mix')
    f.locator('[data-flow="add-step"]').click()
    f.locator('#creative-close-details').click()
    click_ports('clips','mix')
    f.locator('[data-flow-remove="mix"]').click()
    if f.locator('[data-node="mix"]').count():
        f.locator('#save-creation').click()
        p.screenshot(path=str(OUT/'failure-remove-step.png'))
        print(json.dumps({'errors':errors,'mix':f.locator('[data-node="mix"]').all_inner_texts(),'graph':p.evaluate("JSON.parse(localStorage.getItem('meiying-three-video-v2')).canvasCreation.flowGraph")},ensure_ascii=False),flush=True)
    assert f.locator('[data-node="mix"]').count()==0
    f.locator('#flow-step-type').select_option('mix')
    f.locator('[data-flow="add-step"]').click()
    f.locator('#creative-close-details').click()
    click_ports('clips','mix')
    # Confirming the matching creates the actual script input, not decorative lines.
    f.locator('[data-flow="match-panel"]').click()
    f.locator('[data-ca="match-confirm"]').click()
    f.locator('#save-creation').click()
    p.wait_for_function("JSON.parse(localStorage.getItem('meiying-three-video-v2')).canvasCreation.matchConfirmation")
    s=p.evaluate("JSON.parse(localStorage.getItem('meiying-three-video-v2'))")
    prompt=s['canvasCreation']['matchConfirmation']['prompt']
    assert 'P01' in prompt and 'S2' in prompt
    assert [r['referenceId'] for r in s['canvasCreation']['matchConfirmation']['context']['segmentMatches']]==['H1','S2','S1','C1']
    # Dragging a card persists geometry without changing shot order.
    f.locator('#creative-close-details').click()
    header=f.locator('[data-node="fact:P01"]>header')
    header.scroll_into_view_if_needed()
    f.locator('#board').evaluate('el=>el.scrollTop=0')
    box=header.bounding_box();p.mouse.move(box['x']+40,box['y']+20);p.mouse.down();p.mouse.move(box['x']+115,box['y']+75,steps=6);p.mouse.up()
    f.locator('#save-creation').click()
    p.wait_for_function("JSON.parse(localStorage.getItem('meiying-three-video-v2')).canvasCreation.flowGraph.positions['fact:P01'].x>410")
    s=p.evaluate("JSON.parse(localStorage.getItem('meiying-three-video-v2'))")
    assert [r['referenceId'] for r in s['canvasCreation']['segmentMatches']]==['H1','S2','S1','C1']
    assert p.evaluate("""async s=>{const {creationContext}=await import('./generation-package.mjs?v=20261211-segment-script-1');return s.canvasCreation.matchConfirmation.requestId===creationContext(s).requestId;}""",s)
    f.locator('#board').evaluate('el=>{el.scrollTop=0;el.scrollLeft=300}')
    p.screenshot(path=str(OUT/'independent-cards.png'),full_page=True)
    p.reload()
    f=p.frame_locator('#workbench-creative-canvas')
    f.locator('[data-node="fact:P01"]').wait_for(timeout=30000)
    assert f.locator('[data-node="fact:P01"]').evaluate('el=>parseFloat(el.style.left)')>410
    assert f.locator('[data-flow="remove-shot"]').count()==4
    assert not errors,errors
    print(json.dumps({'passed':True,'independent_content_cards':6,'bindings':3,'actual_script_input':True,'editable_execution_steps':True,'explicit_shot_order':True,'drag_and_reload_preserved':True,'paid_calls':0,'errors':errors}))
    b.close()
