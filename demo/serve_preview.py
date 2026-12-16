"""Workbench preview with optional LAN access and fresh responses."""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


class PreviewHandler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, '.mjs':'text/javascript; charset=utf-8', '.json':'application/json; charset=utf-8', '.html':'text/html; charset=utf-8'}

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, no-cache, must-revalidate')
        self.send_header('Pragma', 'no-cache')
        self.send_header('Expires', '0')
        self.send_header('X-Content-Type-Options', 'nosniff')
        super().end_headers()


class StudioServer(ThreadingHTTPServer):
    # One studio load imports dozens of modules at once.
    request_queue_size = 128


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=3014)
    parser.add_argument('--host', default='127.0.0.1')
    args = parser.parse_args()
    handler = partial(PreviewHandler, directory=str(Path(__file__).resolve().parent))
    StudioServer((args.host, args.port), handler).serve_forever()
