"""Read a previously submitted RPA request. This module never clicks Send."""
import json
import time
import re
from urllib.parse import urlsplit,parse_qs,quote
from pipeline import reverse_workflow as rw
from pipeline.workflow_jobs import NeedsAttention, Cancelled, AwaitingReply


def receipt(store, job, item):
    """Find the submitted request in this product's direct retry chain only."""
    seen = set()
    while job and job['id'] not in seen:
        seen.add(job['id'])
        if job['kind'] != 'catalog_batch':
            break
        payload = job['payload']
        index = next((i for i,x in enumerate(payload['items'])
                      if x['url'] == item['url'] and x['videoId'] == item['videoId']),None)
        if index is None:
            break
        directory = store.root/'outputs'/job['id']/str(index)/'item-0'
        path = directory/'submitted.json'
        if path.exists():
            data = json.loads(path.read_text(encoding='utf-8'))
            if data.get('videoId') != item['videoId'] or not data.get('analysisId'):
                raise NeedsAttention('原提交记录不匹配，无法安全取回结果。')
            return directory, data['analysisId']
        if not payload.get('retryOf'):
            break
        older = store.get_job(payload['retryOf'])
        if older['payload'].get('product') != payload['product']:
            break
        job = older
    return None


def workspace_url(address):
    """Only remember an actual, task-matched Jimeng workspace, never a redirect."""
    parsed = urlsplit(address)
    if parsed.scheme != 'https' or parsed.netloc != 'jimeng.jianying.com' or parsed.path != '/ai-tool/generate':
        return ''
    key = parse_qs(parsed.query).get('workspace', [''])[0]
    if not re.fullmatch(r'[A-Za-z0-9_-]{1,120}',key):
        return ''
    return 'https://jimeng.jianying.com/ai-tool/generate?workspace='+quote(key)


def recheck_workspace(context,url,token,decode):
    from pipeline.reverse_tab import open_background_tab
    probe=open_background_tab(context)
    try:
        probe.goto(url,wait_until='domcontentloaded',timeout=35000)
        # A restored conversation may take a few seconds to render its final code block.
        for _ in range(8):
            probe.wait_for_timeout(1500)
            if not probe.get_by_text(token,exact=False).count():
                continue
            output=probe.locator(rw.REPLY_SELECTOR)
            for text in output.all_inner_texts():
                if token not in text or '示例内容必须替换' in text:
                    continue
                result=decode(text)
                if result:
                    probe.wait_for_timeout(1500)
                    if text in output.all_inner_texts():
                        return result
    finally:
        probe.close()


def read_result(item, saved, cancelled):
    directory, token = saved
    if cancelled():
        raise Cancelled('已停止取回')
    def decode(text):
        try:
            result=rw.bound_analysis(text, token, item['videoId'])
        except (TypeError,ValueError,KeyError):
            return None
        if result:
            return {**item, 'analysis':result, 'raw':text,'ok':True,'recovered':True}
    for file in (directory/(item['videoId']+'.md'),directory/'response.txt'):
        if file.exists():
            result=decode(file.read_text(encoding='utf-8'))
            if result:
                return result
    from playwright.sync_api import sync_playwright, Error
    submitted=(directory/'submitted.json').stat().st_mtime
    workspace_file=directory/'workspace.txt'
    workspace=workspace_url(workspace_file.read_text('utf-8')) if workspace_file.exists() else ''
    probe_time=directory/'checked_at'
    last=probe_time.stat().st_mtime if probe_time.exists() else submitted
    if time.time()-max(submitted,(directory/'resume-at').stat().st_mtime if (directory/'resume-at').exists() else 0)>7200:
        raise NeedsAttention('原会话等待已超过两小时，请核对即梦页面后取回。不会再次发送。')
    matched=False
    invalid=False
    try:
        with sync_playwright() as playwright:
            browser=playwright.chromium.connect_over_cdp(rw.CDP,timeout=6500)
            for page in browser.contexts[0].pages:
                if cancelled():
                    raise Cancelled('已停止取回')
                if not page.url.startswith('https://jimeng.jianying.com/'):
                    continue
                if not page.get_by_text(token,exact=False).count():
                    continue
                matched=True
                current=workspace_url(page.url)
                if current and current!=workspace:
                    workspace=current
                    workspace_file.write_text(current,encoding='utf8')
                texts=page.locator(rw.REPLY_SELECTOR).all_inner_texts()
                for raw in sorted(texts,key=len,reverse=True):
                    if token not in raw or 'segments' not in raw or '示例内容必须替换' in raw:
                        continue
                    result=decode(raw)
                    if result:
                        previous=directory/'candidate.txt'
                        if previous.exists() and previous.read_text('utf-8')==raw:
                            (directory/'response.txt').write_text(raw,encoding='utf-8')
                            return result
                        previous.write_text(raw,encoding='utf-8')
                        raise AwaitingReply('已读到分镜，正在校验返回内容')
                    invalid=True
                if texts and len(texts[-1])<400 and any(k in texts[-1] for k in ('无法读取','无法下载','链接已失效','无法访问')):
                    raise NeedsAttention('即梦无法读取原片，请在原会话核对链接。不会再次发送。')
            if workspace and (not matched or time.time()-last>150) and not cancelled():
                probe_time.touch()
                try:
                    result=recheck_workspace(browser.contexts[0],workspace,token,decode)
                except Error:
                    result=None
                if result:
                    (directory/'response.txt').write_text(result['raw'],encoding='utf-8')
                    return result
    except Error:
        raise NeedsAttention('连接已断开，请在独立即梦窗口打开该次反解对话，再取回结果。') from None
    if matched:
        raise AwaitingReply('收到部分回复，正在等完整分镜' if invalid else '即梦处理中，结果会自动入库')
    raise NeedsAttention('请在独立即梦窗口中打开该次反解对话，然后取回原结果。不会再次发送。')
