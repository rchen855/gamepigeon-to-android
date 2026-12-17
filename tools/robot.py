"""Serves Volley with the robot player attached: http://localhost:8125/robot"""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
DOCS = HERE.parent / 'docs'


class Handler(SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'  # one connection for everything, as Windows can run short of them

    def do_GET(self):
        path = self.path.split('?')[0]
        if path not in ('/robot', '/robot.js', '/clockwork.js'):
            return super().do_GET()
        if path == '/robot':
            page = (DOCS / 'index.html').read_text(encoding='utf-8').replace('src="app.js"', 'src="robot.js"')
            body, kind = page.encode(), 'text/html'
        else:
            body, kind = (HERE / path[1:]).read_bytes(), 'text/javascript'
        self.send_response(200)
        self.send_header('Content-Type', kind)
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def log_message(self, *args):
        pass


ThreadingHTTPServer(('127.0.0.1', 8125), partial(Handler, directory=str(DOCS))).serve_forever()
