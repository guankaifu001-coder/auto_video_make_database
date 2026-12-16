"""Grok website tasks. Operate only the visible editor and rendered replies in our own Edge profile."""
import json
import os
import re
import time
import uuid
from pathlib import Path
from urllib.parse import urlsplit

from pipeline.grok_web import URL, locate_composer
from pipeline.workflow_jobs import AwaitingReply, Cancelled, NeedsAttention

MAX_WAIT = 20 * 60
SEND = ('button[aria-label="Submit"]:visible,button[aria-label="Send"]:visible,'
        'button[aria-label="发送"]:visible,button[aria-label="提交"]:visible,'
        'button[aria-label="Send message" i]:visible,button[aria-label="发送消息"]:visible,'
        'button[data-testid="send-button"]:visible,button[data-testid="submit-button"]:visible')
STOP = ('button[aria-label*="Stop generating" i]:visible,button[aria-label="Stop" i]:visible,'
        'button[aria-label*="停止生成"]:visible,button[aria-label="停止"]:visible,'
        'button[data-testid="stop-button"]:visible')
OUTPUT = ('[data-message-author-role="assistant"]:visible, [data-testid="assistant-message"]:visible,'
          '.response-content-markdown:visible, .markdown:visible, .message-bubble:visible,'
          'main pre:visible, pre code:visible, [data-testid="message-bubble"]:visible')
MANUAL = '请在工作台使用旁边的手动任务。'


def save(path, value):
    tmp = path.with_suffix('.'+uuid.uuid4().hex+'.tmp')
    tmp.write_text(json.dumps(value, ensure_ascii=False), encoding='utf-8')
    os.replace(tmp,path)


def read(path):
    return json.loads(path.read_text(encoding='utf-8'))


def conversation(url):
    u = urlsplit(url)
    if u.scheme == 'https' and u.netloc == 'grok.com' and re.fullmatch(r'/c/[\w-]{5,128}/?',u.path):
        return URL.rstrip('/')+u.path
    return ''


def check_page(page):
    if not (page.url in {URL,URL.rstrip('/')} or conversation(page.url)):
        raise NeedsAttention('Grok 未进入普通对话，请在专用窗口检查登录或访问提示。')


def parse_block(raw, token):
    """Reject prompts, tool messages and unfenced trailing fragments."""
    if token not in raw or len(raw)>500000 or '示例内容必须替换' in raw or 'STUDIO_INPUT' in raw:
        return
    text = raw.strip()
    if text.startswith(chr(96)*3):
        if not text.endswith(chr(96)*3):
            return
        text = re.sub(r'^(?:json)?\s*','',text[3:-3],flags=re.I)
    try:
        obj = json.loads(text)
    except (ValueError, RecursionError):
        return
    if isinstance(obj,dict) and obj.get('analysisId')==token:
        return obj


def check_cancel(cancelled):
    if cancelled():
        raise Cancelled('已停止本地跟踪，已发送的网页请求可能仍在运行。')


def send_once(page, directory, request, cancelled):
    check_cancel(cancelled)
    page.goto(URL,wait_until='domcontentloaded',timeout=30000)
    try:
        box=locate_composer(page)
    except ValueError as exc:
        raise NeedsAttention('Grok 自动处理暂停。请在专用窗口检查登录和空白输入框，再继续。尚未发送。') from exc
    if page.url != URL:
        raise NeedsAttention('Grok 未打开空白对话，已保留现有会话。请检查专用窗口。')
    if page.locator(STOP).count():
        raise NeedsAttention('Grok 正在生成其他内容，未发送。')
    check_cancel(cancelled)
    if request.get('files'):
        upload=page.locator('input[type=file][multiple]')
        if upload.count()!=1:
            raise NeedsAttention('无法识别 Grok 图片上传入口，未发送。')
        previews=page.locator('button[aria-label*="remove attachment" i]:visible,button[aria-label*="移除附件"]:visible,'
                              'img[src^="blob:"]:visible,img[src^="data:image"]:visible')
        before=previews.count()
        upload.set_input_files([str(f) for f in request['files']],timeout=15000)
        previews.nth(before+len(request['files'])-1).wait_for(timeout=18000)
    prompt=request['prompt']
    box.fill(prompt, timeout=9000)
    text=box.input_value() if box.evaluate('e=>e.tagName')=='TEXTAREA' else box.inner_text()
    if re.sub(r'\s+', '', text)!=re.sub(r'\s+', '', prompt):
        raise NeedsAttention('网页输入未能完整核对，已停止。未点击发送。')
    button=page.locator(SEND)
    if not button.count():
        button=page.locator('form:has(textarea, [contenteditable="true"]) button[type=submit]:visible')
    if button.count()!=1:
        raise NeedsAttention('未找到唯一的 Grok 发送按钮。请改用手动任务。')
    button.click(trial=True,timeout=12000)
    check_cancel(cancelled)
    if page.url!=URL:
        raise NeedsAttention('网页已切换，未发送。')
    # The write precedes the only click. A crash or uncertain receipt can never trigger a second click.
    receipt=dict(token=request['token'],key=request['key'],sentAt=time.time(),conversation='')
    with (directory/'sent.json').open('x',encoding='utf8') as f:
        json.dump(receipt,f)
        f.flush()
        os.fsync(f.fileno())
    button.click(timeout=8000)
    try:
        page.wait_for_url(re.compile(r'^https://grok\.com/c/[\w-]+'),timeout=6500,wait_until='commit')
    except Exception:
        pass
    if conversation(page.url):
        receipt['conversation']=conversation(page.url)
        save(directory/'sent.json',receipt)
    raise AwaitingReply('已发起 Grok 请求，后台等待完整回复。')


def observe(page,directory,receipt,validate):
    check_page(page)
    token=receipt['token']
    current=conversation(page.url)
    if receipt['conversation'] and receipt['conversation']!=current:
        raise NeedsAttention('Grok 对话发生变化。请打开原对话手动核对，未重复发送。')
    if time.time()-receipt['sentAt'] > MAX_WAIT:
        raise NeedsAttention('Grok 等待已超过 20 分钟，请检查原对话并手动回填。不会重复发送。')
    if not receipt['conversation'] and current:
        if not page.get_by_text(token,exact=False).count():
            raise AwaitingReply('正在确认 Grok 对话编号。')
        receipt['conversation']=current
        save(directory/'sent.json',receipt)
    if page.locator(STOP).count():
        raise AwaitingReply('Grok 正在回复，等待完整内容。')
    texts=page.locator(OUTPUT).all_inner_texts()
    if page.get_by_text(re.compile(r'^(Log in|Sign in|登录|登入)$',re.I),exact=True).first.is_visible():
        raise NeedsAttention('Grok 登录已失效，请登录后取回原结果。')
    valid={}
    for raw in texts:
        data=parse_block(raw,token)
        if data is not None:
            valid[json.dumps(data,ensure_ascii=False,sort_keys=True)]=(raw,data)
    if len(valid)>1:
        raise NeedsAttention('同一 Grok 对话有多份结果，请在原对话选定正确版本后手动回填。')
    if valid:
        raw,data=next(iter(valid.values()))
        candidate=directory/'candidate.json'
        if not candidate.is_file() or read(candidate)!=data:
            save(candidate,data)
            raise AwaitingReply('已读到 Grok 返回，等待内容稳定后校验。')
        try:
            validate(data)
        except ValueError as exc:
            raise NeedsAttention('Grok 结果需要手动核对。'+str(exc)) from exc
        save(directory/'result.json',dict(raw=raw,data=data))
        return data,raw
    if (directory/'candidate.json').is_file():
        (directory/'candidate.json').unlink()
    # Inspect only short assistant replies. Never match the instructions inside our own message.
    short=[t for t in texts if 0<len(t)<1200 and 'STUDIO_INPUT' not in t and '示例内容必须替换' not in t]
    if any(re.search(r'无法(直接)?(访问|播放|读取|打开|观看|获取)|cannot (access|view|play)|can.t (access|view|play)|rate limit|usage limit|已达.{0,10}上限',t,re.I) for t in short):
        raise NeedsAttention('Grok 无法读取素材或已到用量上限。请检查原对话，必要时改用手动任务。')
    if short and time.time()-receipt['sentAt']>100:
        raise NeedsAttention('Grok 未返回带本次编号的完整 JSON，请从原对话核对并手动回填。')
    raise AwaitingReply('等待 Grok 返回本条任务的完整 JSON。')


def tick(web,directory,request,validate,cancelled):
    directory.mkdir(parents=True,exist_ok=True)
    marker=directory/'sent.json'
    key=request['key']
    page=web.active_pages.get(key)
    if page and page.is_closed():
        page=None
    keep=False
    try:
        check_cancel(cancelled)
        if marker.is_file():
            receipt=read(marker)
            if receipt['key']!=key or receipt['token']!=request['token']:
                raise NeedsAttention('Grok 记录与任务身份不符。请手动核对原结果。')
            if (directory/'result.json').exists():
                result=read(directory/'result.json')
                validate(result['data'])
                return result['data'],result['raw']
            if not page:
                url=conversation(receipt['conversation'])
                if not url:
                    raise NeedsAttention('无法确认原 Grok 对话地址，请在原对话核对，未重复发送。')
                page=web.background_page()
                web.active_pages[key]=page
                page.goto(url,wait_until='domcontentloaded',timeout=30000)
                page.wait_for_timeout(1500)
            check_cancel(cancelled)
            return observe(page,directory,receipt,validate)
        page=web.background_page()
        web.active_pages[key]=page
        return send_once(page,directory,request,cancelled)
    except AwaitingReply:
        keep=True
        raise
    except (NeedsAttention,Cancelled):
        raise
    except Exception as exc:
        if marker.exists():
            raise NeedsAttention('Grok 提交后页面连接异常，请检查原对话。不会再次发送。') from exc
        raise NeedsAttention('Grok 专用窗口未就绪。请检查登录、网页或网络连接，尚未发送。') from exc
    finally:
        if not keep:
            web.active_pages.pop(key,None)
            if page and not page.is_closed():
                try:
                    page.close()
                except Exception:
                    pass


def run_task(web,directory,request,validate,cancelled):
    try:
        return web.run_browser(tick,directory,request,validate,cancelled)
    except (NeedsAttention,Cancelled,AwaitingReply):
        raise
    except Exception as exc:
        raise NeedsAttention('Grok 网页连接中断，请检查原对话，再使用工作台手动任务。') from exc
