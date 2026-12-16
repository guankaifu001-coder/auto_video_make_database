from playwright.sync_api import sync_playwright
from pathlib import Path
import json
out=Path('outputs/按日视频勾选修复-20261210');out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as pw:
 b=pw.chromium.launch(channel='msedge',headless=True);p=b.new_page(viewport={'width':1440,'height':1000});errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.goto('http://192.168.0.52:3014/');p.locator('.brand').wait_for();p.locator('[data-action="our-cat"][data-id="化妆台"]').click();p.locator('[data-action="pick-our-product"]').first.click();p.locator('[data-action="cand-window"][data-window="all"]').click()
 vid='7704612859610811670';target=p.locator('[data-action="pick-video"][data-id="'+vid+'"]')
 for i in range(30):
  if target.count():break
  p.locator('.cand-pager .cand-step').last.click()
 assert target.count()==1;target.check();assert p.locator('#cand-count').inner_text()=='1';assert p.locator('[data-action="go-decompose"]').is_enabled();p.reload();p.locator('.brand').wait_for();target.wait_for();assert target.is_checked();assert p.locator('#cand-count').inner_text()=='1';target.scroll_into_view_if_needed();p.screenshot(path=str(out/'化妆台视频已勾选.png'));p.locator('[data-action="go-decompose"]').click();p.locator('[data-action="manual-handoff"]').wait_for();s=p.evaluate('JSON.parse(localStorage.getItem("meiying-three-video-v2"))');assert len(s['sources'])==1;assert s['sources'][0]['url'].endswith('/'+vid+'.mp4');assert s['sources'][0]['productId']=='1729969718770506709';assert s['sources'][0]['enabled'];p.locator('[data-action="manual-handoff"]').click();p.locator('[data-handoff-raw]').wait_for();assert vid in p.locator('textarea[aria-label="拆解提示词"]').input_value();p.screenshot(path=str(out/'已带入正确视频反解任务.png'));assert not errors,errors
 print(json.dumps({'pass':True,'video':vid,'selected_after_reload':True,'counter':1,'correct_product_source':True,'handoff_ready':True,'errors':errors}));b.close()
