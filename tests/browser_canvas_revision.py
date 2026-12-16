"""Browser plugin unavailable; isolated Edge, no model or video calls."""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'outputs/自动画布链路验收';pid=(OUT/'shared-project-id.txt').read_text()
with sync_playwright() as w:
 b=w.chromium.launch(channel='msedge',headless=True);p=b.new_page(viewport={'width':1720,'height':1100},accept_downloads=True);errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.on('dialog',lambda d:d.accept())
 p.goto('http://127.0.0.1:3014/');p.locator('.workflow').wait_for();p.get_by_role('button',name='任务与项目',exact=True).click();p.locator('[data-wf="projects"]').click();p.locator('[data-wf="load-project"][data-id="'+pid+'"]').click();f=p.frame_locator('#workbench-creative-canvas');f.locator('.flow-toolbar').wait_for(timeout=30000)
 def sync():
  p.locator('[data-wb-canvas="sync"]').click();p.wait_for_timeout(300)
 def current():return p.evaluate("JSON.parse(localStorage.getItem('meiying-three-video-v2')).canvasCreation")
 sync();before=current();assert before['shots']
 f.locator('[data-creative-tool="script"]').click();field=f.locator('[data-cshot="0"][data-field="text"]');field.fill('Edited acceptance opening');field.press('Tab');sync();assert current()['shots'][0]['text']=='Edited acceptance opening'
 f.locator('[data-flow="auto-proposal"]').click();sync();fresh=current();assert not fresh['shots'];assert fresh['workflowDraftHistory'][-1]['shots'][0]['text']=='Edited acceptance opening'
 downloads=[];p.on('download',lambda d:downloads.append(d));f.locator('[data-flow="export-script"]').click();p.wait_for_timeout(300);assert not downloads
 f.locator('[data-flow="restore-proposal"]').click();sync();assert current()['shots'][0]['text']=='Edited acceptance opening'
 p.reload();f=p.frame_locator('#workbench-creative-canvas');f.locator('.flow-toolbar').wait_for(timeout=30000);f.locator('[data-creative-tool="script"]').click();assert f.locator('[data-cshot="0"][data-field="text"]').input_value()=='Edited acceptance opening'
 with p.expect_download() as dl:f.locator('[data-flow="export-script"]').click()
 path=OUT/'复测-手动修改后脚本.md';dl.value.save_as(str(path));assert 'Edited acceptance opening' in path.read_text(encoding='utf-8');assert not errors,errors
 p.screenshot(path=str(OUT/'03-修改恢复与导出复测.png'),full_page=True)
 report={'passed':True,'editedScriptPersistedAfterReload':True,'newRecommendationPreservesOldDraft':True,'restorePreviousDraft':True,'emptyScriptExportBlocked':True,'downloadContainsUserEdit':True,'pageErrors':errors,'modelCalls':0,'videoCalls':0};(OUT/'revision-report.json').write_text(json.dumps(report,indent=2),encoding='utf-8');print(json.dumps(report));b.close()
