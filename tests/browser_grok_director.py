"""Isolated UI regression against the local development server. No external model calls."""
import json
import re
from playwright.sync_api import sync_playwright


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge", headless=True)
    page = browser.new_page(viewport={"width": 1366, "height": 820})
    page.set_default_timeout(5500)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.route(re.compile(r"^https://"), lambda r: r.abort())
    page.route(re.compile(r"/api/grok/(status|tasks|verify|config|preview|analyze)"),
               lambda r: (errors.append("unexpected API operation " + r.request.url), r.abort()))
    page.goto("http://127.0.0.1:3014/?grok=1")
    loc = page.locator
    loc(".gw-take").first.wait_for()
    assert not loc("[data-gw-shot]").first.is_visible()
    loc(".gw-choose summary").click()
    loc("[data-gw-shot]").first.wait_for()
    loc(".gw-choose summary").click()
    assert not loc("[data-grok-open], [name=grok-token]").count()
    assert loc(".gw-dialog").get_by_text("打开 Imagine",exact=False).first.is_visible()
    assert not loc("[data-gw-comfy]").is_checked()
    loc("[data-take-limit]").select_option("6")
    assert loc(".gw-take").count() >= 5
    loc(".gw-take summary").first.click()
    loc("[data-take-prompt]").first.fill("A local test shot")
    def preview(route):
        data = route.request.post_data_json
        assert data["grokOnly"] and data["takes"][0]["prompt"] == "A local test shot"
        assert all(t["duration"] <= 6 for t in data["takes"])
        route.fulfill(json={"ok": True, "packet": {"files": [], "path": "/test/", "savedPath": "test", "fileName": "test", "fileCount": 1}})
    page.route("**/api/grok/web/prepare", preview)
    loc("[data-gw=save]").click()
    loc("[data-gw-path]").wait_for()
    assert loc("[data-gw-file]").get_by_text("ComfyUI 工作流").count() == 0
    loc("[data-gw=close]").click()
    page.evaluate("""async()=>{
        const {openReference}=await import('./grok-director.mjs');
        openReference('1234567890000',value=>document.body.dataset.received=value);
    }""")
    page.route("**/api/grok/reference", lambda r: r.fulfill(json={"ok": True,"packet":{
        "duration":5,"count":10,"images":["frames-01.jpg"],"folder":"tmp","videoId":"1234567890000","task":"check"}}))
    loc("[data-frames]").click()
    loc("[data-task]").wait_for()
    loc(".gd-dialog [data-reply]").fill(json.dumps({"videoId":"1234567890000","segments":[{"start":0,"end":5}]}))
    loc(".gd-dialog [data-apply]").click()
    assert page.locator("body").get_attribute("data-received")
    page.goto("http://127.0.0.1:3014/canvas-design.html")
    state = {
        "product":{"asin":"QA","market":"DE","name":"猫砂盆","rev":1,
                   "facts":[{"id":"P1","text":"65L","verified":True}],"images":["/qa.png"]},
        "sources":[{"id":"SRC","url":"https://example.com/reference.mp4","title":"参考","rev":1}],
        "referenceSources":[],"analyses":{},"analysisRecords":{},
        "library":[{"id":k,"kind":k,"title":k,"text":"参考原话","visual":"参考画面","rev":1,"origin":"reverse",
                    "confirmed":True,"sourceId":"SRC","categoryKey":"litter-box","start":i,"end":i+1}
                   for i,k in enumerate("HSC")],
        "canvasCreation":{"schema":1,"productKey":"[\"QA\",\"DE\"]","factIds":["P1"],"imageIds":["IMG01"],
                          "referenceIds":["H","S","C"],"audience":"","scenario":"","goal":"","language":"en-GB",
                          "shots":[],"sourceId":"SRC"}}
    page.evaluate("s=>localStorage.setItem('meiying-canvas-creation-v1',JSON.stringify(s))", state)
    page.reload()
    loc('[data-creative-tool="script"]').first.click()
    loc('[data-storyboard="plan"]').first.click()
    loc('.sb-alt summary').click()
    loc('[data-sb="grok-match"]').click()
    prompt = loc(".gd-dialog [data-task]").input_value()
    result = json.loads(prompt[prompt.rindex('{"requestId"'):])
    for item in result["matches"]:
        item.update(score=94 if item["referenceId"]=="S" else 0, reason="替换为已核实的 65L",
                    factIds=["P1"] if item["referenceId"]=="S" else [])
    loc(".gd-dialog [data-reply]").fill(json.dumps(result))
    loc(".gd-dialog [data-apply]").click()
    loc(".gd-suggestion").first.wait_for()
    assert loc(".gd-suggestion input:checked").count()==1
    loc(".gd-dialog [data-apply]").click()
    loc(".gd-dialog").wait_for(state="detached")
    loc('[data-sb=select][data-index="1"]').first.click()
    assert loc("[data-fact=P1]").first.is_checked()
    assert not errors,errors
    print("PASS Grok plan, time-based reference, selective matching in canvas")
    browser.close()
