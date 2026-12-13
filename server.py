"""Local-only web server. python server.py [--open] [--rebuild]."""
import argparse
import importlib
import json
import mimetypes
import os
import threading
import webbrowser
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlsplit

from ingest import DB, ROOT, build
from knowledge import Knowledge
import chat


def within(root, relative):
    path = (Path(root) / relative).resolve()
    return path if path.is_relative_to(Path(root).resolve()) else None


_chat_lock = threading.Lock()
_chat_loaded = {'mtime': Path(chat.__file__).stat().st_mtime}


def refresh_chat():
    """Reloads chat.py after it changes, so answer-format and provider updates apply without restarting the app."""
    try:
        mtime = Path(chat.__file__).stat().st_mtime
    except OSError:
        return
    if mtime != _chat_loaded['mtime']:
        with _chat_lock:
            if mtime != _chat_loaded['mtime']:
                importlib.reload(chat)
                _chat_loaded['mtime'] = mtime


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        route = urlsplit(self.path).path
        if route not in ('/api/chat', '/api/chat/config'):
            self.json({'error': 'Unknown API endpoint'}, 404)
            return
        if self.server.public_mode:
            if route == '/api/chat/config':
                self.json({'error': 'AI provider configuration is managed by the site administrator.'}, 403)
                return
            host = self.headers.get('Host', '')
            origin = self.headers.get('Origin')
            if not host or origin not in (None, 'https://' + host, 'http://' + host):
                self.json({'error': 'Chat requests must come from this application.'}, 403)
                return
        else:
            # Only the app's own origin may spend the locally configured provider key.
            expected = f'127.0.0.1:{self.server.server_port}'
            if self.headers.get('Host') != expected or self.headers.get('Origin') not in (None, 'http://' + expected):
                self.json({'error': 'Chat requests must come from the local app.'}, 403)
                return
        if self.headers.get('Content-Type', '').split(';')[0].strip() != 'application/json':
            self.json({'error': 'Use application/json.'}, 415)
            return
        store = None
        try:
            refresh_chat()
            # Room for the question plus four long answered turns of history, including Hindi (3 bytes per letter).
            size = int(self.headers.get('Content-Length', '0'))
            if not 0 < size <= 250000:
                self.json({'error': 'Chat request is too large or empty.'}, 413)
                return
            payload = json.loads(self.rfile.read(size))
            if route == '/api/chat/config':
                chat.save_configuration(payload)
                self.json(chat.status())
                return
            store = Knowledge(self.server.db_path)
            self.json(chat.answer(payload, store))
        except (ValueError, KeyError) as exc:
            self.json({'error': str(exc)}, 400)
        except chat.ChatError as exc:
            self.json({'error': str(exc)}, 503)
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception:
            self.json({'error': 'Chat could not complete this request. Source search is still available.'}, 500)
        finally:
            if store:
                store.close()

    def do_GET(self):
        url = urlsplit(self.path)
        params = {k: v[0] for k, v in parse_qs(url.query).items()}
        try:
            if url.path.startswith('/api/'):
                self.api(url.path, params)
            elif url.path.startswith('/archive/'):
                store = Knowledge(self.server.db_path)
                try:
                    archive = Path(store.summary()['archive'])
                finally:
                    store.close()
                self.file(within(archive, unquote(url.path[len('/archive/'):])) )
            else:
                self.file(within(ROOT / 'static', 'index.html' if url.path == '/' else unquote(url.path.lstrip('/'))))
        except (ValueError, KeyError) as exc:
            self.json({'error': str(exc)}, 400)
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception as exc:
            self.log_error('%s', exc)
            self.json({'error': 'The request failed. See the server log.'}, 500)

    def api(self, route, p):
        if route == '/api/chat/status':
            refresh_chat()
            state = chat.status()
            if self.server.public_mode:
                state['public'] = True
                if not state.get('configured'):
                    state['message'] = 'Source search is ready.'
            self.json(state)
            return
        if route == '/api/health':
            self.json({'app': 'maladevi-knowledge-atlas', 'project': str(ROOT), 'pid': os.getpid(), 'version': 2})
            return
        store = Knowledge(self.server.db_path)
        try:
            if route == '/api/summary':
                self.json(store.summary())
            elif route == '/api/search':
                self.json(store.search(p.get('q', ''), p.get('kind', ''), int(p.get('limit', 40)), int(p.get('offset', 0))))
            elif route == '/api/node':
                node = store.get(p['id'])
                self.json(node or {'error': 'Node not found'}, 200 if node else 404)
            elif route == '/api/related':
                self.json(store.related(p['id'], p.get('relation', ''), int(p.get('limit', 60)), int(p.get('offset', 0))))
            elif route == '/api/graph':
                graph = store.graph(p.get('focus', ''), p.get('mode', 'overview'), int(p.get('limit', 100)))
                self.json(graph or {'error': 'Node not found'}, 200 if graph else 404)
            elif route == '/api/timeline':
                self.json(store.timeline())
            elif route == '/api/inventory':
                self.json(store.setting('inventory'))
            elif route == '/api/export':
                self.json(store.export(), download='maladevi-knowledge-graph.json')
            else:
                self.json({'error': 'Unknown API endpoint'}, 404)
        finally:
            store.close()

    def json(self, value, status=200, download=None):
        data = json.dumps(value, ensure_ascii=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        if download:
            self.send_header('Content-Disposition', 'attachment; filename="' + download + '"')
        self.end_headers()
        self.wfile.write(data)

    def file(self, path):
        if path is None or not path.is_file():
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        mime = mimetypes.guess_type(path.name)[0] or 'application/octet-stream'
        # Archive HTML is research input, not trusted application code.
        data = path.read_bytes()
        self.send_response(200)
        self.send_header('Content-Type', mime + ('; charset=utf-8' if mime.startswith('text/') else ''))
        self.send_header('Content-Length', str(len(data)))
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Cache-Control', 'no-store')
        if '/archive/' in self.path:
            self.send_header('Content-Security-Policy', "sandbox; default-src 'none'; img-src https: data:; style-src 'unsafe-inline'")
        self.end_headers()
        self.wfile.write(data)


def create_server(port=8765, db_path=DB, host='127.0.0.1'):
    server = ThreadingHTTPServer((host, port), Handler)
    server.db_path = db_path
    server.bind_host = host
    server.public_mode = host not in ('127.0.0.1', 'localhost')
    return server


if __name__ == '__main__':
    default_port = int(os.environ.get('PORT', '8765'))
    default_host = os.environ.get('HOST', '0.0.0.0' if os.environ.get('PORT') else '127.0.0.1')
    parser = argparse.ArgumentParser()
    parser.add_argument('--host', default=default_host)
    parser.add_argument('--port', type=int, default=default_port)
    parser.add_argument('--open', action='store_true')
    parser.add_argument('--rebuild', action='store_true')
    args = parser.parse_args()
    if args.rebuild or not DB.exists():
        print(json.dumps(build(), ensure_ascii=False, indent=2))
    httpd = create_server(args.port, host=args.host)
    address = f'http://{args.host}:{httpd.server_port}'
    print(f'Maladevi Knowledge Graph: {address}', flush=True)
    if args.open:
        threading.Timer(0.6, lambda: webbrowser.open(address)).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()
