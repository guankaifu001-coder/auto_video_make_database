"""Loopback-only API and static host for the executable canvas MVP."""
import argparse
import json
import mimetypes
import sys
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit, unquote

from .assets import ROOT, SAMPLE_ASSETS
from .graph import NODE_TYPES, GraphError, validate_graph
from .provider import Connection, ModelError
from .runs import RunManager


connection = Connection()
runs = RunManager(connection)


class Handler(BaseHTTPRequestHandler):
    server_version = 'MeiyingCanvas/0.2'

    def log_message(self, format, *args):
        # Log routes and statuses only, never bodies, prompts, headers, or keys.
        print('%s %s' % (self.command, urlsplit(self.path).path), flush=True)

    def json_response(self, code, data):
        body = json.dumps(data, ensure_ascii=False).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.end_headers()
        self.wfile.write(body)

    def read_json(self):
        host = self.headers.get('Host', '')
        if host.split(':')[0] not in ('127.0.0.1', 'localhost'):
            raise PermissionError('仅允许本机访问。')
        origin = self.headers.get('Origin')
        if origin and urlsplit(origin).netloc != host:
            raise PermissionError('不接受其他网站的模型调用请求。')
        if not self.headers.get('Content-Type', '').startswith('application/json'):
            raise ValueError('请求必须为 JSON。')
        size = int(self.headers.get('Content-Length', '0'))
        if not 0 < size <= 32 * 1024 * 1024:
            raise ValueError('请求为空或超过 32 MB。')
        return json.loads(self.rfile.read(size))

    def do_GET(self):
        path = urlsplit(self.path).path
        try:
            if path == '/api/bootstrap':
                return self.json_response(200, {'connection': connection.public(), 'node_types': NODE_TYPES,
                    'capabilities': {'text': True, 'images': True, 'video': False, 'tts': False}, 'version': '0.2.0'})
            if path == '/api/connection':
                return self.json_response(200, connection.public())
            if path == '/api/runs':
                return self.json_response(200, runs.recent())
            if path.startswith('/api/runs/'):
                run_id = path.split('/')[3]
                return self.json_response(200, runs.get(run_id))
            if path == '/api/health':
                return self.json_response(200, {'ok': True, 'service': 'executable-canvas'})
            self.static(path)
        except KeyError:
            self.json_response(404, {'error': '记录不存在。'})
        except (ValueError, OSError):
            self.json_response(400, {'error': '无法读取请求内容。'})

    def do_POST(self):
        try:
            data = self.read_json()
            path = urlsplit(self.path).path
            if path == '/api/connection/test':
                return self.json_response(200, connection.test())
            if path == '/api/connection':
                return self.json_response(200, connection.configure(data))
            if path == '/api/graph/validate':
                return self.json_response(200, {'order': validate_graph(data)})
            if path == '/api/runs':
                key = self.headers.get('Idempotency-Key') or str(uuid.uuid4())
                return self.json_response(202, runs.create(data, key))
            self.json_response(404, {'error': '接口不存在。'})
        except PermissionError as exc:
            self.json_response(403, {'error': str(exc)})
        except (ValueError, GraphError) as exc:
            self.json_response(422, {'error': str(exc)})
        except ModelError as exc:
            self.json_response(502, {'error': str(exc)})
        except Exception:
            self.json_response(500, {'error': '本机服务发生错误，请查看运行状态。'})

    def static(self, path):
        if path.startswith('/sample-images/'):
            root, relative = SAMPLE_ASSETS, path.removeprefix('/sample-images/')
        elif path.startswith('/design-preview/'):
            root, relative = ROOT / 'design', path.removeprefix('/design-preview/') or 'index.html'
        else:
            root, relative = ROOT / 'app' / 'dist', path.lstrip('/') or 'index.html'
        file = (root / unquote(relative)).resolve()
        if not file.is_relative_to(root.resolve()) or not file.is_file():
            self.json_response(404, {'error': '文件不存在。'})
            return
        body = file.read_bytes()
        self.send_response(200)
        self.send_header('Content-Type', (mimetypes.guess_type(file.name)[0] or 'application/octet-stream') +
                         ('; charset=utf-8' if file.suffix in ('.html', '.js', '.css', '.md') else ''))
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-cache')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.end_headers()
        self.wfile.write(body)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=3010)
    args = parser.parse_args()
    server = ThreadingHTTPServer(('127.0.0.1', args.port), Handler)
    print('Meiying Canvas http://127.0.0.1:%d' % args.port, flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        server.server_close()


if __name__ == '__main__':
    main()
