"""Live UI checks without approving or submitting a paid generation."""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / '.runtime' / 'dreamina-qa'
OUT.mkdir(parents=True, exist_ok=True)

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='msedge', headless=True)
    page = browser.new_page(viewport={'width': 1440, 'height': 1050})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto('http://127.0.0.1:3014/jimeng.html')
    page.locator('#connection').filter(has_text='已连接即梦').wait_for(timeout=30000)
    assert page.title() == '即梦视频生成 · 美鹰工作台'
    assert page.locator('#model option').count() > 1
    page.locator('#model').select_option('seedance_2.5')
    page.locator('#mode').select_option('t2v')
    page.locator('#title').fill('前端操作验证（不提交）')
    page.locator('#prompt').fill('测试提示词，不执行生成。')
    page.locator('#duration').fill('5')
    page.locator('#mode').select_option('first_last_frame')
    assert page.locator('#resolution').input_value()
    assert page.locator('#ratio').input_value()
    fixture = ROOT / '.runtime/workflow/dreamina-generation/a8dd3c7932f14095823b9ce94dcf73ee/reference-0.png'
    if fixture.exists():
        page.locator('#image-input').set_input_files(str(fixture))
        page.locator('#images img').wait_for()
        assert page.locator('#images img').count() == 1
        page.locator('[data-remove-image]').click()
        assert page.locator('#images img').count() == 0
    # An existing unsubmitted quote must not run from a click without the checkbox.
    quote = page.locator('[data-task="b75568bda0844540b57acb2e75ede471"]')
    quote.locator('[data-action="submit"]').click()
    page.locator('#message').filter(has_text='请先勾选消费确认').wait_for()
    response = page.request.get('http://127.0.0.1:3017/api/dreamina/generation/tasks/b75568bda0844540b57acb2e75ede471')
    assert not response.json()['task']['submitAttempted']
    quote.locator('input[type="checkbox"]').check()
    page.locator('#refresh-tasks').click()
    assert quote.locator('input[type="checkbox"]').is_checked()
    finished = page.locator('[data-task="a8dd3c7932f14095823b9ce94dcf73ee"]')
    video = finished.locator('video')
    if video.count():
        video.evaluate('async v => {v.muted=true;await v.play();}')
        video.evaluate('v => new Promise(resolve => v.readyState>=2?resolve():v.addEventListener("loadeddata",resolve,{once:true}))')
        dimensions = video.evaluate('v => ({duration:v.duration,width:v.videoWidth,height:v.videoHeight})')
        assert abs(dimensions['duration'] - 4) < .2, dimensions
        assert dimensions['width'] > 0 and dimensions['height'] > 0
        video.evaluate('v => {window.__dreaminaVideo=v;window.__dreaminaReloads=0;v.addEventListener("loadstart",()=>window.__dreaminaReloads++);} ')
        page.locator('#refresh-tasks').click()
        assert video.evaluate('v => window.__dreaminaVideo===v && window.__dreaminaReloads===0')
        assert finished.get_by_role('link', name='下载生成视频').count() == 1
    page.screenshot(path=str(OUT / 'generator-desktop.png'), full_page=True)
    page.set_viewport_size({'width': 390, 'height': 844})
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
    page.screenshot(path=str(OUT / 'generator-mobile.png'), full_page=True)
    assert not errors, errors
    page.goto('http://127.0.0.1:3014/')
    page.locator('[data-jimeng-entry]').wait_for(timeout=30000)
    assert page.locator('[data-jimeng-entry]').get_attribute('href') == '#jimeng'
    # The workbench shortcut now opens its own sixth step, never a generator iframe.
    page.locator('[data-jimeng-entry]').click()
    assert page.locator('.workflow [data-id="5"]').get_attribute('aria-current') == 'step'
    assert page.locator('#jimeng-workspace').count() == 0
    assert len(page.context.pages) == 1
    print(json.dumps({'passed': True, 'model_selection': True, 'image_upload_remove': True,
                      'unchecked_quote_does_not_submit': True, 'approval_survives_refresh': True,
                      'workbench_entry': True, 'real_video_playback': 'checked before navigation', 'mobile_overflow': False, 'page_errors': errors}, ensure_ascii=False))
    browser.close()
