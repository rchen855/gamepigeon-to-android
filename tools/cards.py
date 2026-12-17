"""Makes the page and picture that give each game its own card in a chat.

    python tools/cards.py [https://where.you/host/it/]

then open http://localhost:8124/cards in a browser and wait for "Done".
Run it again after changing a board, a game's name or docs/index.html.
"""
import re
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
DOCS = HERE.parent / 'docs'
SITE = sys.argv[1] if len(sys.argv) > 1 else 'https://rchen855.github.io/gamepigeon-to-android/'
NAMES = {
    'cp': 'Cup Pong', 'c4': 'Four in a Row', 'ch': 'Chess', 'ck': 'Checkers', 'rv': 'Reversi', 'db': 'Dots &amp; Boxes',
    'mc': 'Mancala', 'gm': 'Gomoku', 'p8': '8 Ball', 'p9': '9 Ball', 'ko': 'Knockout', 'pb': 'Paintball', 'sb': 'Shuffleboard',
    'gf': 'Mini Golf', 'tk': 'Tanks', 'ar': 'Archery', 'dt': 'Darts', 'bb': 'Basketball', 'bs': 'Sea Battle', 'fl': 'Filler',
    'c8': 'Crazy 8', 'wh': 'Word Hunt', 'an': 'Anagrams', 'wb': 'Word Bites', 'tq': '20 Questions',
}


def swap(html, pattern, new):
    html, n = re.subn(pattern, lambda _: new, html)
    assert n == 1, pattern
    return html


home = (DOCS / 'index.html').read_text(encoding='utf-8')
for code, name in NAMES.items():
    page = swap(home, r'<meta charset="utf-8">', '<meta charset="utf-8">\n<base href="../">')
    page = swap(page, r'<title>.*?</title>', f'<title>{name}</title>')
    page = swap(page, r'<meta property="og:title"[^>]*>', f'<meta property="og:title" content="Let\'s play {name}!">')
    page = swap(page, r'<meta property="og:image"[^>]*>', f'<meta property="og:image" content="{SITE}card-{code}.png">')
    (DOCS / code).mkdir(exist_ok=True)
    (DOCS / code / 'index.html').write_text(page, encoding='utf-8', newline='\n')


class Handler(SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'  # one connection for everything, as Windows can run short of them

    def do_GET(self):
        if self.path == '/cards':
            body = (HERE / 'cards.html').read_bytes()
            self.send_response(200)
            self.send_header('Content-Type', 'text/html')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        else:
            super().do_GET()

    def do_POST(self):
        code = self.path.removeprefix('/save/')
        ok = code in NAMES
        data = self.rfile.read(int(self.headers['Content-Length']))
        if ok:
            (DOCS / f'card-{code}.png').write_bytes(data)
        self.send_response(204 if ok else 404)
        self.send_header('Content-Length', '0')
        self.end_headers()


ThreadingHTTPServer(('127.0.0.1', 8124), partial(Handler, directory=str(DOCS))).serve_forever()
