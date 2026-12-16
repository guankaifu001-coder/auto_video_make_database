"""Optional paid Dreamina generation: quote, explicit approval, resume, local archive.

Never stores credit tokens or temporary remote URLs. Submission identity is persisted
before the CLI run; an uncertain submission is observed, never automatically replayed.
"""
import hashlib
import json
import math
import re
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from pipeline.dreamina_bridge import run_cli, stable_node


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def media_checks(task):
    metadata, settings = task.get('metadata'), task.get('settings', {})
    if not metadata:
        return task
    warnings = []
    ratio = settings.get('ratio', '').split(':')
    if len(ratio) == 2 and metadata.get('height'):
        requested = float(ratio[0]) / float(ratio[1])
        actual = metadata['width'] / metadata['height']
        if abs(actual / requested - 1) > .03:
            warnings.append('实际画幅与请求不一致，请审片或在后期明确调整；未自动裁切或重新生成。')
    if abs(float(metadata.get('duration', 0)) - float(settings.get('duration', 0))) > .2:
        warnings.append('实际时长与请求不一致，请在使用前检查。')
    task['validation'] = {'specificationMatched': not warnings, 'warnings': warnings}
    return task


def quote_summary(data):
    items = data.get('items') or []
    total = data.get('totalMaxCredits')
    if not items or isinstance(total, bool) or not isinstance(total, int) or total < 0:
        raise ValueError('未取得完整报价；未知价格不能当作 0 积分。')
    if any(i.get('error') or isinstance(i.get('maxCredits'), bool) or not isinstance(i.get('maxCredits'), int) or i['maxCredits'] < 0 for i in items):
        raise ValueError('存在无法报价的生成项，不能批准部分报价。')
    if sum(i['maxCredits'] for i in items) != total:
        raise ValueError('逐项积分与总报价不一致，请重新查询。')
    return {'items': [{'nodeId': i.get('nodeId'), 'maxCredits': i['maxCredits']} for i in items],
            'totalMaxCredits': total, 'draftVersion': data.get('draftVersion'),
            'consumptionSubject': data.get('consumptionSubject')}


def validate_settings(payload, models):
    payload = dict(payload)
    if payload.get('uploadConsent') is not True:
        raise ValueError('请确认将提示词和所选素材提交给即梦。')
    prompt = str(payload.get('prompt', '')).strip()
    if not prompt or len(prompt) > 15000:
        raise ValueError('请填写 1–15000 字的生成提示词。')
    model = next((m for m in models if m.get('model') == payload.get('model')), None)
    if not model:
        raise ValueError('请选择实时目录中的视频模型。')
    duration = payload.get('duration')
    if isinstance(duration, bool) or not isinstance(duration, (float, int)) or not math.isfinite(duration):
        raise ValueError('时长必须为有效数字。')
    ids = payload.get('mediaIds') or []
    if not isinstance(ids, list) or len(ids) != len(set(ids)) or len(ids) > 12 or any(not re.fullmatch(r'[a-f0-9]{64}', str(x)) for x in ids):
        raise ValueError('请选择已上传的图片，不支持任意文件路径。')
    if payload.get('mode') not in ('t2v', 'first_last_frame', 'm2v'):
        raise ValueError('不支持的视频生成方式。')
    errors = []
    for mode in model.get('modes', []):
        if mode.get('name') != payload['mode']:
            continue
        try:
            flags = {f['flag']: f for f in mode.get('flags', [])}
            for field in ('ratio', 'resolution', 'duration'):
                rule = flags.get('--' + field, {})
                value = payload.get(field)
                if field == 'resolution' and isinstance(value, str):
                    value = next((v for v in rule.get('values', []) if str(v).lower() == value.lower()), value)
                    payload[field] = value
                if rule.get('values') and value not in rule['values']:
                    raise ValueError(field + ' 不在模型支持范围内')
                if field == 'duration':
                    if value < rule.get('min', value) or value > rule.get('max', value):
                        raise ValueError('模型支持时长 %s–%s 秒' % (rule.get('min'), rule.get('max')))
                    if rule.get('step') and abs((value - rule.get('min', 0)) / rule['step'] - round((value - rule.get('min', 0)) / rule['step'])) > .0001:
                        raise ValueError('时长不符合模型步长')
            refs = mode.get('references', {})
            if not refs.get('min', 0) <= len(ids) <= refs.get('max', 0):
                raise ValueError('该模式需要 %s–%s 个参考素材' % (refs.get('min', 0), refs.get('max', 0)))
            image_rule = next((r for r in refs.get('types', []) if r.get('mediaType') == 'image'), None)
            if ids and (not image_rule or not image_rule.get('min', 0) <= len(ids) <= image_rule.get('max', 0)):
                raise ValueError('参考图片数量不符合模型要求')
            count = flags.get('--count', {})
            if count.get('min', 1) > 1:
                raise ValueError('本版仅支持每次一个产物，请选择支持单产物的模型')
            return {'title': str(payload.get('title', '工作台视频'))[:100], 'prompt': prompt,
                    'model': model['model'], 'modelName': model.get('displayName', model['model']),
                    'mode': payload['mode'], 'duration': duration, 'ratio': payload['ratio'],
                    'resolution': payload['resolution'], 'mediaIds': ids,
                    'segmentId': str(payload.get('segmentId') or ''), 'uploadConsent': True}
        except ValueError as exc:
            errors.append(str(exc))
    raise ValueError('参数不符合模型能力：' + ('；'.join(dict.fromkeys(errors)) or '没有此生成模式'))


class DreaminaGeneration:
    def __init__(self, store, cli=run_cli, synchronous=False):
        self.store, self.cli, self.synchronous = store, cli, synchronous
        self.lock = threading.RLock()
        self.pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix='dreamina-generation')
        self.busy = set()
        self.catalog_cache = None
        self.observer_stop = threading.Event()
        self.observer = None
        with store.connect() as db:
            db.execute('CREATE TABLE IF NOT EXISTS dreamina_generation_tasks(id TEXT PRIMARY KEY, request_key TEXT UNIQUE, fingerprint TEXT, record TEXT, updated REAL)')
            rows = db.execute('SELECT id,record FROM dreamina_generation_tasks').fetchall()
            for row in rows:
                record = json.loads(row['record'])
                if record['status'] in ('preparing', 'confirming', 'submitting', 'downloading'):
                    record.update(status='unknown' if record.get('submitAttempted') else 'needs_attention',
                                  message='服务曾中断。已尝试提交的任务只能查询恢复，不自动重新生成。')
                    db.execute('UPDATE dreamina_generation_tasks SET record=? WHERE id=?', (json.dumps(record, ensure_ascii=False), row['id']))

    def start_observer(self):
        if self.observer is None:
            self.observer = threading.Thread(target=self._observe_running, daemon=True, name='dreamina-status-observer')
            self.observer.start()

    def stop_observer(self):
        self.observer_stop.set()

    def _observe_running(self):
        # Only read existing submissions. Never auto-approve or auto-submit.
        while not self.observer_stop.wait(15):
            try:
                for task in self.list():
                    if task['status'] == 'running' and task.get('submitAttempted'):
                        self.refresh(task['id'])
                    elif task['status'] == 'done' and task['settings'].get('segmentId') and not task.get('clip'):
                        self.attach(task['id'])
            except Exception:
                # A per-task error is persisted by schedule; storage faults are
                # retried by the observer without changing submission identity.
                continue

    def catalog(self):
        with self.lock:
            if self.catalog_cache and time.time() - self.catalog_cache[0] < 300:
                return self.catalog_cache[1]
        models = self.cli(['model', 'ls', '--type', 'video']).get('items') or []
        # Public CLI capability catalog, not raw provider payloads.
        models = [{k: m[k] for k in ('model', 'displayName', 'modes') if k in m} for m in models if m.get('type', 'video') == 'video']
        with self.lock:
            self.catalog_cache = (time.time(), models)
        return models

    def get(self, task_id):
        with self.store.connect() as db:
            row = db.execute('SELECT record FROM dreamina_generation_tasks WHERE id=?', (task_id,)).fetchone()
        if not row:
            raise KeyError('即梦生成任务不存在。')
        return media_checks(json.loads(row['record']))

    def list(self):
        with self.store.connect() as db:
            rows = db.execute('SELECT record FROM dreamina_generation_tasks ORDER BY updated DESC LIMIT 50').fetchall()
        return [media_checks(json.loads(r['record'])) for r in rows]

    def save(self, task):
        task['updated'] = time.time()
        with self.store.connect() as db:
            db.execute('UPDATE dreamina_generation_tasks SET record=?,updated=? WHERE id=?',
                       (json.dumps(task, ensure_ascii=False), task['updated'], task['id']))

    def schedule(self, task_id, callback):
        with self.lock:
            if task_id in self.busy:
                return
            self.busy.add(task_id)
        def work():
            try:
                callback()
            except Exception as exc:
                task = self.get(task_id)
                task['status'] = 'unknown' if task.get('submitAttempted') else 'needs_attention'
                task['message'] = str(exc)[:1000]
                self.save(task)
            finally:
                with self.lock:
                    self.busy.discard(task_id)
        if self.synchronous:
            work()
        else:
            self.pool.submit(work)

    def create(self, payload, key):
        settings = validate_settings(payload, self.catalog())
        if not key or len(key) > 150:
            raise ValueError('缺少有效提交编号。')
        for mid in settings['mediaIds']:
            media = self.store.media(mid)
            if not media['mime'].startswith('image/'):
                raise ValueError('本版参考素材只接受图片。')
        sid = settings['segmentId']
        if sid:
            from pipeline.segment_store import SegmentStore
            unit = SegmentStore(self.store).unit(sid)
            content = json.loads(unit['data'])
            if settings['prompt'] != content['prompt'] or abs(settings['duration'] - float(content['duration'])) > .01:
                raise ValueError('绑定片段必须使用原审核提示词和时长；修改请回工作台重新审阅。')
        identity = digest(settings)
        with self.lock, self.store.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            previous = db.execute('SELECT fingerprint,record FROM dreamina_generation_tasks WHERE request_key=?', (key,)).fetchone()
            if previous:
                if previous['fingerprint'] != identity:
                    raise ValueError('同一提交编号对应不同输入。')
                return json.loads(previous['record'])
            task_id = uuid.uuid4().hex
            task = {'id': task_id, 'status': 'preparing', 'message': '准备画布和生成报价，尚未生成或扣积分。',
                    'settings': settings, 'created': time.time(), 'updated': time.time(), 'steps': {},
                    'projectId': str(uuid.uuid4()), 'nodeId': stable_node(task_id + 'video'),
                    'updateId': str(uuid.uuid4()), 'submitId': str(uuid.uuid4()),
                    'submitAttempted': False, 'quote': None, 'quoteFingerprint': None}
            db.execute('INSERT INTO dreamina_generation_tasks VALUES(?,?,?,?,?)',
                       (task_id, key, identity, json.dumps(task, ensure_ascii=False), task['updated']))
        self.schedule(task_id, lambda: self.prepare(task_id))
        return self.get(task_id)

    def step(self, task, name, args, fields):
        if name in task['steps']:
            return task['steps'][name]
        task['message'] = '准备即梦：' + name
        self.save(task)
        receipt = self.cli(args)
        safe = {k: receipt[k] for k in fields if k in receipt}
        task['steps'][name] = safe
        self.save(task)
        return safe

    def prepare(self, task_id):
        task = self.get(task_id)
        account = self.cli(['auth', 'account'])
        discovery = account.get('teamSpaceDiscovery', {})
        if discovery.get('status') != 'known' or discovery.get('hasTeamSpace'):
            raise ValueError('团队或个人消费空间需先明确选择；当前入口只支持已确认无团队空间的个人账号。')
        task['accountId'] = str(account['userId'])
        task['accountName'] = account.get('displayName', '')
        self.save(task)
        project = self.step(task, '创建画布', ['canvas', 'create', task['settings']['title'][:30], '--project-id', task['projectId']], ['project'])['project']
        if project.get('projectId') != task['projectId']:
            raise ValueError('画布回执身份不匹配。')
        web_url = project.get('webUrl', '')
        if web_url.startswith('https://jimeng.jianying.com/'):
            task['webUrl'] = web_url
        folder = self.store.root / 'dreamina-generation' / task_id
        folder.mkdir(parents=True, exist_ok=True)
        refs = []
        for index, mid in enumerate(task['settings']['mediaIds']):
            from PIL import Image
            source = Path(self.store.media(mid)['path'])
            with Image.open(source) as image:
                image.verify()
            with Image.open(source) as image:
                if image.width * image.height > 50_000_000:
                    raise ValueError('图片过大，请压缩后重新上传。')
                target = folder / ('reference-%d.png' % index)
                image.convert('RGB').save(target)
            rid = str(uuid.uuid5(uuid.NAMESPACE_URL, task_id + mid))
            uploaded = self.step(task, '上传图片%d' % (index + 1), ['resource', 'upload', '--project-id', task['projectId'],
                 '--file', target, '--type', 'image', '--resource-id', rid, '--import-kind', 'local_upload'], ['resourceId'])
            nid = stable_node(task_id + mid)
            self.step(task, '图片节点%d' % (index + 1), ['node', 'create', 'image', '--project-id', task['projectId'],
                '--node-id', nid, '--update-id', str(uuid.uuid5(uuid.NAMESPACE_URL, task_id + mid + 'update')),
                '--submit-id', str(uuid.uuid5(uuid.NAMESPACE_URL, task_id + mid + 'import')),
                '--resource-id', uploaded['resourceId'], '--import-kind', 'local_upload', '--title', '我方参考图%d' % (index + 1)], [])
            refs.append('node:' + nid)
        settings = task['settings']
        args = ['node', 'create', 'video', '--project-id', task['projectId'], '--node-id', task['nodeId'],
                '--update-id', task['updateId'], '--mode', settings['mode'], '--model', settings['model'],
                '--prompt', settings['prompt'], '--duration', settings['duration'], '--ratio', settings['ratio'],
                '--resolution', settings['resolution'], '--count', '1', '--title', settings['title']]
        for ref in refs:
            args += ['--ref', ref]
        self.step(task, '视频草稿', args, [])
        task['quote'] = self.get_quote(task)
        task['quoteFingerprint'] = digest(task['quote'])
        task.update(status='awaiting_approval', message='报价已返回，等待你明确确认积分上限；尚未提交生成。')
        self.save(task)

    def get_quote(self, task):
        quote = quote_summary(self.cli(['node', 'quote', '--project-id', task['projectId'], '--node-id', task['nodeId']]))
        if len(quote['items']) != 1 or quote['items'][0]['nodeId'] != task['nodeId']:
            raise ValueError('报价不是本次生成节点，停止提交。')
        subject = quote.get('consumptionSubject') or {}
        if subject.get('kind') != 'personal' or str(subject.get('userId')) != task['accountId']:
            raise ValueError('报价消费主体与已确认个人账号不一致。')
        return quote

    def submit(self, task_id, approval):
        with self.lock:
            task = self.get(task_id)
            if task.get('submitAttempted') or task_id in self.busy:
                return task
            if task['status'] != 'awaiting_approval':
                raise ValueError('当前任务未取得可确认报价。')
            ceiling = approval.get('creditCeiling')
            if approval.get('approved') is not True or approval.get('quoteFingerprint') != task['quoteFingerprint']:
                raise ValueError('请针对当前报价明确确认，旧报价或未勾选确认不能生成。')
            if isinstance(ceiling, bool) or not isinstance(ceiling, int) or ceiling < task['quote']['totalMaxCredits'] or ceiling > 100000:
                raise ValueError('积分上限低于当前报价或无效。')
            if str(self.cli(['auth', 'account']).get('userId')) != task['accountId']:
                raise ValueError('登录账号已变化，请停止本次提交。')
            task.update(status='confirming', creditCeiling=ceiling, approvedAt=time.time(), message='正在核对最新报价。')
            self.save(task)
        self.schedule(task_id, lambda: self._submit(task_id))
        return self.get(task_id)

    def _submit(self, task_id):
        task = self.get(task_id)
        latest = self.get_quote(task)
        if digest(latest) != task['quoteFingerprint']:
            task.update(quote=latest, quoteFingerprint=digest(latest), status='awaiting_approval', message='草稿或报价发生变化，请重新查看并确认。')
            self.save(task)
            return
        confirmation = self.cli(['node', 'confirm', '--project-id', task['projectId'], '--node-id', task['nodeId'],
                                 '--credit-ceiling', task['creditCeiling']])
        token = confirmation.get('creditConfirmationToken')
        if not token:
            raise ValueError('即梦未签发积分确认，未提交生成。')
        task.update(status='submitting', submitAttempted=True, message='已明确批准，正在提交同一个生成任务。')
        self.save(task)
        try:
            response = self.cli(['node', 'run', '--project-id', task['projectId'], '--node-id', task['nodeId'],
                                 '--submit-id', task['submitId'], '--credit-token', token])
        finally:
            token = None
            confirmation = None
        items = response.get('items') or []
        item = next((i for i in items if i.get('submitId') == task['submitId'] and i.get('nodeId') == task['nodeId']), None)
        if not item:
            raise ValueError('提交结果不完整，仅能按原提交编号查询，不能重复生成。')
        task['submissionState'] = item.get('state')
        if str(item.get('state', '')).lower() == 'accepted':
            task.update(status='running', message='即梦已受理，等待生成。可关闭窗口，稍后查询。')
        else:
            task.update(status='unknown', message='提交未明确受理，请查询原任务；不会自动重新提交。')
        self.save(task)

    def refresh(self, task_id):
        task = self.get(task_id)
        if task['status'] == 'done':
            if task['settings'].get('segmentId') and not task.get('clip'):
                return self.attach(task_id)
            return task
        if not task.get('submitAttempted'):
            if task['status'] == 'needs_attention':
                self.schedule(task_id, lambda: self.prepare(task_id))
                return self.get(task_id)
            return task
        self.schedule(task_id, lambda: self._refresh(task_id))
        return self.get(task_id)

    def _refresh(self, task_id):
        task = self.get(task_id)
        observation = self.cli(['operation', 'status', task['submitId'], '--project-id', task['projectId']])
        task['operationState'] = observation.get('state')
        resources = observation.get('resources') or []
        task['resources'] = [{k: r[k] for k in ('resourceId', 'state', 'serviceCode', 'message') if k in r} for r in resources]
        state = str(observation.get('state', '')).lower()
        if any(str(r.get('state')).lower() == 'failed' for r in resources) or state in ('failed', 'rejected'):
            task.update(status='failed', message='即梦生成失败；保留原提交与资源记录，不会自动重试扣积分。')
        else:
            success = [r for r in resources if str(r.get('state')).lower() == 'succeeded' and r.get('resourceId')]
            if success and state in ('succeeded', 'completed'):
                task.update(status='downloading', message='真实资源已完成，正在下载并校验视频。')
                self.save(task)
                folder = self.store.root / 'dreamina-generation' / task_id
                folder.mkdir(parents=True, exist_ok=True)
                target = folder / 'generated.mp4'
                rid = success[0]['resourceId']
                self.cli(['resource', 'download', rid, '--project-id', task['projectId'], '--output', target])
                from pipeline.segment_store import probe_video
                metadata = probe_video(target)
                if not metadata.get('duration') or target.stat().st_size > 200 * 1024 * 1024:
                    raise ValueError('生成文件无效或超过工作台媒体上限。')
                media = self.store.add_media(task['settings']['title'] + '.mp4', 'video/mp4', target.read_bytes())
                task.update(status='done', message='视频已生成并归档，尚未人工审片。', resourceId=rid, media=media, metadata=metadata)
            else:
                task.update(status='running' if state in ('pending', 'running', 'in_progress') else 'unknown',
                            message='生成仍在进行，请稍后查询。' if state in ('pending', 'running', 'in_progress') else '尚无明确成功资源，请继续查询原任务。')
        self.save(task)

        if task['status'] == 'done' and task['settings'].get('segmentId'):
            self.attach(task_id)

    def attach(self, task_id):
        with self.lock:
            task = self.get(task_id)
            if task.get('clip'):
                return task
            if task['status'] != 'done' or not task['settings'].get('segmentId'):
                raise ValueError('仅已完成且明确绑定片段的任务可以归档到片段库。')
            from pipeline.segment_store import SegmentStore
            segments = SegmentStore(self.store)
            # Recover an interrupted attachment without creating a second version.
            existing = next((c for c in segments.list_clips(task['settings']['segmentId'])
                             if c['mediaId'] == task['media']['id']), None)
            task['clip'] = existing or segments.add_clip(task['settings']['segmentId'], task['media']['id'])
            self.save(task)
            return task
