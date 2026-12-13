"""Start or reuse the local app independently of a terminal or agent session."""
import argparse
import json
import os
import signal
import subprocess
import sys
import time
import webbrowser
from urllib.error import URLError
from urllib.request import urlopen

from ingest import ROOT

APP_ID = 'maladevi-knowledge-atlas'


def health(port):
    try:
        with urlopen(f'http://127.0.0.1:{port}/api/health', timeout=1) as response:
            value = json.load(response)
        if value.get('app') != APP_ID or value.get('project') != str(ROOT):
            raise RuntimeError(f'Port {port} belongs to another application. Use --port with a free port.')
        return value
    except (URLError, TimeoutError, ConnectionError, json.JSONDecodeError):
        return None


def launch(port=8765, open_browser=True):
    address = f'http://127.0.0.1:{port}'
    existing = health(port)
    if existing:
        print(f'Already running: {address} (PID {existing["pid"]})')
        if open_browser:
            webbrowser.open(address)
        return existing
    runtime = ROOT / '.run'
    runtime.mkdir(exist_ok=True)
    log = runtime / f'server-{port}.log'
    flags = subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP | subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0
    with log.open('ab') as output:
        options = dict(cwd=ROOT, stdin=subprocess.DEVNULL, stdout=output, stderr=output,
                       creationflags=flags, start_new_session=os.name != 'nt')
        command = [sys.executable, str(ROOT / 'server.py'), '--port', str(port)]
        if os.name == 'nt':
            try:
                # Escape a parent's temporary job lifecycle when Windows permits it.
                process = subprocess.Popen(command, **{**options, 'creationflags': flags | subprocess.CREATE_BREAKAWAY_FROM_JOB})
            except PermissionError:
                process = subprocess.Popen(command, **options)
        else:
            process = subprocess.Popen(command, **options)
    deadline = time.monotonic() + 40
    while time.monotonic() < deadline:
        result = health(port)
        if result:
            (runtime / f'server-{port}.json').write_text(json.dumps(result), encoding='utf-8')
            print(f'Running independently: {address} (PID {result["pid"]})')
            print(f'You can close this window. Server log: {log}')
            if open_browser:
                webbrowser.open(address)
            return result
        if process.poll() is not None:
            raise RuntimeError(f'The app could not start. Read {log}')
        time.sleep(.2)
    raise RuntimeError(f'The app is still starting. Read {log} and try the address again.')


def stop(port=8765):
    existing = health(port)
    if not existing:
        print('The local app is already stopped.')
        return
    # Identity and checkout were checked over the live health endpoint before using this PID.
    os.kill(int(existing['pid']), signal.SIGTERM)
    print(f'Stopped the Maladevi local app on port {port}.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=8765)
    parser.add_argument('--no-open', action='store_true')
    parser.add_argument('--stop', action='store_true')
    args = parser.parse_args()
    try:
        stop(args.port) if args.stop else launch(args.port, not args.no_open)
    except (RuntimeError, OSError) as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
