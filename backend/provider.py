"""Server-only access to a configured Responses or Chat Completions service."""
import json
import os
import threading
import time
import tomllib
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path


class ModelError(RuntimeError):
    pass


def extract_response_text(response):
    parts = []
    if isinstance(response.get('output_text'), str):
        parts.append(response['output_text'])
    if not parts:
        for item in response.get('output', []):
            if item.get('type') != 'message':
                continue
            for content in item.get('content', []):
                if content.get('type') == 'output_text':
                    parts.append(content.get('text', ''))
    if not parts and response.get('choices'):
        content = response['choices'][0].get('message', {}).get('content', '')
        if isinstance(content, str):
            parts.append(content)
        elif isinstance(content, list):
            parts.extend(c.get('text', '') for c in content if c.get('type') == 'text')
    text = '\n'.join(p for p in parts if p).strip()
    if not text:
        raise ModelError('模型没有返回文本结果；不会用示例答案替代。')
    return text


class Connection:
    def __init__(self):
        self.lock = threading.RLock()
        self.settings = {'source': 'local', 'model': '', 'base_url': '', 'protocol': 'responses'}
        self.models, self.last_test = [], None
        self._custom_key = ''
        self._load_local()

    def _load_local(self):
        config = Path.home() / '.codex' / 'config.toml'
        if config.exists():
            data = tomllib.loads(config.read_text(encoding='utf-8'))
            provider_id = data.get('model_provider', '')
            provider = data.get('model_providers', {}).get(provider_id, {})
            if provider.get('base_url'):
                self.settings.update(source='local', provider_id=provider_id,
                    base_url=provider['base_url'].rstrip('/'), model=data.get('model', ''),
                    protocol=provider.get('wire_api', 'responses'))
                return
        if os.environ.get('OPENAI_API_KEY'):
            self.settings.update(source='environment', provider_id='environment',
                base_url=os.environ.get('OPENAI_BASE_URL', 'https://api.openai.com/v1').rstrip('/'),
                model='gpt-4.1-mini', protocol='responses')

    def credentials(self):
        with self.lock:
            settings = dict(self.settings)
            if settings['source'] == 'local':
                config = Path.home() / '.codex' / 'config.toml'
                data = tomllib.loads(config.read_text(encoding='utf-8'))
                provider = data.get('model_providers', {}).get(settings.get('provider_id'), {})
                # Never forward local configuration headers to a changed/custom URL.
                if provider.get('base_url', '').rstrip('/') != settings['base_url']:
                    raise ModelError('本机模型地址已变化，请重新选择本机配置。')
                headers = dict(provider.get('http_headers', {}))
                for name, env_name in provider.get('env_http_headers', {}).items():
                    if os.environ.get(env_name):
                        headers[name] = os.environ[env_name]
                token = provider.get('experimental_bearer_token') or os.environ.get(provider.get('env_key', ''), '')
                if token:
                    headers['Authorization'] = 'Bearer ' + token
            elif settings['source'] == 'environment':
                headers = {'Authorization': 'Bearer ' + os.environ.get('OPENAI_API_KEY', '')}
            else:
                headers = {}
                if self._custom_key:
                    name = settings.get('key_header', 'Authorization')
                    headers[name] = ('Bearer ' if name == 'Authorization' else '') + self._custom_key
            return settings, headers

    def public(self):
        with self.lock:
            return {**self.settings, 'has_credentials': self._has_credentials(),
                    'models': list(self.models), 'last_test': self.last_test,
                    'credential_storage': 'server-only'}

    def _has_credentials(self):
        try:
            return bool(self.credentials()[1])
        except Exception:
            return False

    def configure(self, data):
        with self.lock:
            if data.get('source') == 'local':
                self._load_local()
            else:
                base = str(data.get('base_url', '')).strip().rstrip('/')
                parsed = urllib.parse.urlsplit(base)
                if parsed.scheme not in ('https', 'http') or not parsed.hostname or parsed.username or parsed.password or parsed.query or parsed.fragment:
                    raise ModelError('请输入不带密钥或查询参数的模型服务地址。')
                if parsed.scheme == 'http' and parsed.hostname not in ('127.0.0.1', 'localhost', '::1'):
                    raise ModelError('远程模型服务请使用 HTTPS。')
                protocol = data.get('protocol', 'responses')
                if protocol not in ('responses', 'chat_completions'):
                    raise ModelError('不支持的模型接口协议。')
                header = data.get('key_header', 'Authorization')
                if header not in ('Authorization', 'x-api-key'):
                    raise ModelError('请选择支持的认证头。')
                self.settings = {'source': 'custom', 'provider_id': 'custom', 'base_url': base,
                                 'protocol': protocol, 'model': str(data.get('model', '')), 'key_header': header}
                if data.get('api_key'):
                    self._custom_key = str(data['api_key'])
            if data.get('model'):
                self.settings['model'] = str(data['model'])[:150]
            self.models, self.last_test = [], None
        return self.public()

    def _request(self, path, payload=None, timeout=120, snapshot=None):
        settings, auth = snapshot or self.credentials()
        if not settings.get('base_url'):
            raise ModelError('尚未配置模型服务。')
        headers = {'Accept': 'application/json', 'Content-Type': 'application/json', **auth}
        body = json.dumps(payload, ensure_ascii=False).encode('utf-8') if payload is not None else None
        req = urllib.request.Request(settings['base_url'] + path, data=body, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=timeout) as response:
                return json.load(response)
        except urllib.error.HTTPError as exc:
            raw = exc.read(12000).decode('utf-8', errors='replace')
            try:
                error = json.loads(raw).get('error', {})
                message = error.get('message', '') if isinstance(error, dict) else str(error)
            except ValueError:
                message = ''
            for secret in auth.values():
                if secret:
                    message = message.replace(secret, '[redacted]').replace(secret.removeprefix('Bearer '), '[redacted]')
            raise ModelError('模型服务返回 HTTP %d%s' % (exc.code, '：' + message[:500] if message else '。')) from None
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            raise ModelError('无法完成模型请求（%s）。请检查服务地址、网络或稍后查看运行记录。' % type(exc).__name__) from None

    def test(self):
        started = time.monotonic()
        data = self._request('/models', timeout=20)
        models = [m['id'] for m in data.get('data', []) if isinstance(m, dict) and isinstance(m.get('id'), str)]
        with self.lock:
            self.models = models
            self.last_test = {'ok': True, 'latency_ms': round((time.monotonic() - started) * 1000)}
        return self.public()

    def generate(self, model, system, prompt, images):
        snapshot = self.credentials()
        settings = snapshot[0]
        if settings['protocol'] in ('responses',):
            content = [{'type': 'input_text', 'text': prompt}]
            content.extend({'type': 'input_image', 'image_url': image} for image in images[:4])
            payload = {'model': model, 'input': [
                {'role': 'system', 'content': [{'type': 'input_text', 'text': system}]},
                {'role': 'user', 'content': content}], 'max_output_tokens': 7000, 'store': False}
            path = '/responses'
        else:
            content = [{'type': 'text', 'text': prompt}]
            content.extend({'type': 'image_url', 'image_url': {'url': image}} for image in images[:4])
            payload = {'model': model, 'messages': [{'role': 'system', 'content': system},
                       {'role': 'user', 'content': content}], 'max_tokens': 7000}
            path = '/chat/completions'
        started = time.monotonic()
        response = self._request(path, payload, timeout=180, snapshot=snapshot)
        return {'text': extract_response_text(response), 'response': response,
                'model': response.get('model', model), 'provider': settings.get('provider_id'),
                'response_id': response.get('id'), 'usage': response.get('usage', {}),
                'elapsed_ms': round((time.monotonic() - started) * 1000)}
