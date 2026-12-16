"""One job and one project per product. Only the reference analysis is reusable."""
import hashlib
import json
import re
import shutil
import socket
import subprocess
import threading
from pathlib import Path
from urllib.parse import urlparse

from pipeline.workflow_jobs import NeedsAttention, Cancelled, AwaitingReply

ROOT = Path(__file__).resolve().parent.parent
# Bucket locks coalesce concurrent requests for the same video without retaining every URL.
VIDEO_LOCKS = [threading.Lock() for _ in range(257)]


def browser_ready():
    try:
        with socket.create_connection(('127.0.0.1', 9233), timeout=0.5):
            return True
    except OSError:
        return False


def validate_batch(payload):
    p = payload.get('product') or {}
    if not all(isinstance(p.get(k), str) and p[k].strip() for k in ('name', 'asin', 'market')):
        raise ValueError('请选择具体商品和站点')
    if not isinstance(payload.get('items'), list) or not 1 <= len(payload['items']) <= 100:
        raise ValueError('每个商品请选择 1–100 条视频')
    ids, urls = set(), set()
    for row in payload['items']:
        uid = row.get('videoId', '')
        if not re.fullmatch(r'[A-Za-z0-9_-]{1,100}', uid) or uid in ids or row.get('url') in urls:
            raise ValueError('视频编号无效或重复')
        ids.add(uid)
        urls.add(row.get('url'))
        u = urlparse(row.get('url', ''))
        if u.scheme != 'https' or not u.hostname or u.username or u.password or re.search(r'[\s\\]',row['url']):
            raise ValueError('只接受完整 HTTPS 参考视频链接')
        if row.get('analysis'):
            if not isinstance(row['analysis'], dict) or not row['analysis'].get('segments'):
                raise ValueError('已有解析缺少分镜')
        elif not (u.hostname in ('live.kalowave.cn', 'kalodata.com', 'tiktok.com') or
                  u.hostname.endswith(('.kalowave.cn', '.kalodata.com', '.tiktok.com'))):
            raise ValueError('自动反解仅接收 Kalodata 或 TikTok 视频，其他来源可手动回填')
    if payload.get('provider') is not None:
        from pipeline.grok_reverse import validate_source
        validate_source(payload)
    return payload


def submit(store, payload):
    if 'retryOf' in payload or 'oneRequest' in payload:
        raise ValueError('请从原任务继续')
    validate_batch(payload)
    if 'videoApi' in payload:
        from pipeline.video_understanding import status
        if (not status()['configured'] or payload['videoApi'] != status()
                or payload.get('confirmVideoApi') is not True):
            raise ValueError('请先配置视频理解模型，再核对并确认本批请求')
    raw = json.dumps(payload, ensure_ascii=False, sort_keys=True)
    key = 'catalog-' + hashlib.sha256(raw.encode()).hexdigest()
    return store.create_job('catalog_batch', payload, key)


def authorize_one(store, jid, video_id):
    prior = store.get_job(jid)
    if prior['kind'] != 'catalog_batch' or prior['status'] != 'needs_attention':
        raise ValueError('仅限暂停中的反解任务')
    data = prior['payload']
    if len(data['items']) != 1 or data['items'][0]['videoId'] != video_id or data['items'][0].get('analysis'):
        raise ValueError('单次确认仅允许一条未解析的视频')
    if not ('0积分' in prior['error'] or '本次免费' in prior['error']):
        raise ValueError('请先以免费方式核对当前会话')
    return store.create_job('catalog_batch', {**data,'retryOf':jid,'oneRequest':video_id}, 'catalog-retry-'+jid)


def to_library(product, items, run_id):
    exe = shutil.which('node')
    if not exe:
        raise NeedsAttention('服务电脑缺少 Node.js，反解结果已保留')
    p = subprocess.run([exe, str(ROOT/'pipeline'/'batch_library.mjs')],
                       input=json.dumps(dict(product=product, items=items, runId=run_id), ensure_ascii=False),
                       encoding='utf8', capture_output=True, timeout=60,
                       creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    if p.returncode:
        raise ValueError('素材库转换失败，请检查解析格式或本机 Node 版本')
    return json.loads(p.stdout)


def execute_batch(executor, job, out, progress, cancelled):
    payload = validate_batch(job['payload'])
    product, items = payload['product'], payload['items']
    rows = {}
    if payload.get('retryOf'):
        prior = executor.store.get_job(payload['retryOf'])
        if prior['kind'] != 'catalog_batch' or any(prior['payload'][k] != payload[k] for k in ['product', 'items']):
            raise ValueError('原任务与商品不一致')
        rows = {v['url']: {**v, 'reused': True} for v in prior['partial'].get('videos', []) if v.get('ok')}
    pid = (job.get('partial') or {}).get('projectId') or 'auto-' + job['id']
    grok=payload.get('provider')=='grok-web'
    prior_state=job.get('partial') or {}
    count = prior_state.get('count',0)
    submitted_at=prior_state.get('submittedAt')

    def checkpoint(message):
        good = [r for r in rows.values() if r.get('ok')]
        summary = dict(message=message, completed=len(good), total=len(items), count=count,submittedAt=submitted_at,
                       reused=sum(bool(r.get('reused')) for r in good), projectId=pid if count else None)
        summary['archived']=prior_state.get('archived',0)
        progress({**summary, 'videos': list(rows.values())})
        return summary

    def reuse(item):
        url = item['url']
        data = item if item.get('analysis') else executor.store.cached_reference(url)
        if data:
            rows[url] = {**item, 'analysis': data['analysis'], 'raw': data.get('raw', ''), 'reused': True, 'ok': True}
            return True
        return False

    for item in items:
        if item['url'] not in rows:
            reuse(item)
    checkpoint('匹配已有视频解析')
    stopped = None
    for index, item in enumerate(items):
        url = item['url']
        if url in rows:
            continue
        lock = VIDEO_LOCKS[hash(url) % len(VIDEO_LOCKS)]
        while not lock.acquire(timeout=.25):
            if cancelled():
                break
        else:
            try:
                if cancelled():
                    break
                if reuse(item):
                    continue
                if payload.get('videoApi'):
                    from pipeline.video_understanding import analyze
                    checkpoint(f"视频 API 分析第 {index+1} / {len(items)} 条")
                    row = analyze(item,payload['videoApi'])
                    rows[url]=row
                    executor.store.cache_reference(url,row['analysis'],row['raw'])
                    checkpoint('视频 API 返回成功，正在整理素材')
                    continue
                if grok:
                    from pipeline.grok_reverse import reverse,folder
                    if executor.store.is_waiting_for(url,job['id']):
                        raise AwaitingReply('其他商品已提交同一参考，等结果后自动复用')
                    receipt_path=folder(executor.store,item)/'sent.json'
                    checkpoint('正在读取 Grok 原回复' if receipt_path.exists() else '正在检查 Grok 登录并准备原片链接')
                    try:
                        row=reverse(executor,item,cancelled)
                    finally:
                        if receipt_path.exists():
                            submitted_at=receipt_path.stat().st_mtime
                            checkpoint('已记录 Grok 请求，正在核对原对话')
                    rows[url]=row
                    checkpoint('Grok 已返回，正在校验并入库')
                    continue
                if job['kind']=='catalog_batch':
                    from pipeline.reverse_recovery import receipt,read_result
                    saved=receipt(executor.store,job,item)
                    if saved:
                        if payload.get('retryOf') and not submitted_at:(saved[0]/'resume-at').touch()
                        checkpoint(f'正在取回第 {index+1} 条已提交的反解，不会再次发送')
                        row=read_result(item,saved,cancelled)
                        rows[url]=row
                        executor.store.cache_reference(url,row['analysis'],row['raw'])
                        checkpoint('已取回原反解，正在提取片段')
                        continue
                # While another product is awaiting this video, use its eventual cache entry.
                if executor.store.is_waiting_for(url,job['id']):
                    raise AwaitingReply('其他商品已提交同一参考，等结果后自动复用')
                if not browser_ready():
                    raise NeedsAttention('请打开独立即梦窗口，确认登录后点继续。已完成的参考不会重跑。')
                checkpoint(f"正在反解第 {index+1} / {len(items)} 条视频")
                single = out/str(index)
                single.mkdir(exist_ok=True)
                sub = {**job, 'payload': {'items': [item], 'product': product['name']}}
                if len(items)==1 and payload.get('oneRequest')==item['videoId']:
                    sub['metered_once'] = True
                def live(stage):
                    if stage.get('phase'):
                        checkpoint(f"第 {index+1} / {len(items)} 条 · "+stage['phase'])
                result = executor.reverse(sub, single, live, cancelled)
                row = result['results'][0]
                if row.get('url') != url or row.get('videoId') != item['videoId'] or not row.get('ok'):
                    raise ValueError('反解结果与视频不符，请核对原片')
                rows[url] = row
                executor.store.cache_reference(url, row['analysis'], row.get('raw', ''))
            except AwaitingReply as exc:
                if grok:
                    if submitted_at:
                        executor.store.mark_waiting(url,job['id'])
                    stopped=exc
                    break
                from pipeline.reverse_recovery import receipt
                saved = receipt(executor.store, job, item)
                if not saved and '自动复用' not in str(exc):
                    raise NeedsAttention('本次发送状态未知，请检查即梦原会话。不会自动重新提交。')
                if saved:
                    submitted_at=(saved[0]/'submitted.json').stat().st_mtime
                    executor.store.mark_waiting(url,job['id'])
                stopped=exc
                break
            except (NeedsAttention, Cancelled) as exc:
                executor.store.end_wait(url,job['id'])
                stopped = exc
                break
            except Exception as exc:
                rows[url] = {**item, 'ok': False, 'error': str(exc)[:300]}
            finally:
                lock.release()
            checkpoint('正在整理钩子、卖点和收尾')
            continue
        break

    good = [rows[i['url']] for i in items if rows.get(i['url'], {}).get('ok')]
    if good and (not count or len(good)!=prior_state.get('archived',0)):
        result = to_library(product, good, job['id'])
        for problem in result['errors']:
            for v in good:
                if v['videoId'] == problem['videoId']:
                    v.update(ok=False, error=problem['error'])
        count = len(result['state']['library'])
        if count:
            if prior_state.get('projectId') and prior_state.get('archived'):
                pid='auto-'+job['id']+'-'+str(len(good))
            executor.store.save_project(pid, result['state'], 0)
            for v in good:
                if v.get('ok') and (v.get('reused') or grok):
                    executor.store.cache_reference(v['url'], v['analysis'], v.get('raw', ''))
    prior_state['archived']=sum(1 for v in good if v.get('ok'))
    summary = checkpoint(str(stopped) if isinstance(stopped,AwaitingReply) else f'已收录 {count} 个片段')
    if cancelled():
        raise Cancelled('已取消，已入库的解析仍可使用')
    if stopped:
        raise stopped
    if not count or summary['completed'] != len(items):
        raise NeedsAttention(next((x['error'] for x in rows.values() if not x.get('ok')), '没有可用的解析结果'))
    return summary
