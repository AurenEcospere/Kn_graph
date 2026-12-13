import json
import socket
import subprocess
import sys
import time
import unittest

from ingest import ROOT
from launch import health, stop


class LauncherTests(unittest.TestCase):
    def test_launch_survives_launcher_exit_and_second_launch_reuses_server(self):
        with socket.socket() as sock:
            sock.bind(('127.0.0.1', 0))
            port = sock.getsockname()[1]
        command = [sys.executable, str(ROOT / 'launch.py'), '--port', str(port), '--no-open']
        try:
            first = subprocess.run(command, capture_output=True, text=True, timeout=50)
            self.assertEqual(first.returncode, 0, first.stderr)
            running = health(port)
            self.assertIsNotNone(running, 'Server must survive the launcher process exiting')
            second = subprocess.run(command, capture_output=True, text=True, timeout=10)
            self.assertEqual(second.returncode, 0, second.stderr)
            self.assertIn('Already running', second.stdout)
            self.assertEqual(health(port)['pid'], running['pid'])
        finally:
            stop(port)


if __name__ == '__main__':
    unittest.main()
