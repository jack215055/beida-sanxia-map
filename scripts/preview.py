"""Serve the local map and proxy its parking feed with a short cache."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
from threading import Lock
from time import monotonic
from urllib.parse import urlsplit

import requests

PUBLIC = Path(__file__).resolve().parents[1] / 'public'
FEED = 'https://data.ntpc.gov.tw/api/datasets/e09b35a5-a738-48cc-b0f5-570b67ad9c78/json'
lock = Lock()
cached_at = float('-inf')
cached_body = b''


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(PUBLIC), **kwargs)

    def do_GET(self):
        if urlsplit(self.path).path != '/api/parking':
            return super().do_GET()

        global cached_at, cached_body
        try:
            with lock:
                if monotonic() - cached_at >= 45:
                    counts = {}
                    for page in range(2):
                        response = requests.get(FEED, params={'size': 1000, 'page': page}, timeout=6)
                        response.raise_for_status()
                        for row in response.json():
                            counts[row['ID']] = row['AVAILABLECAR']
                    if not counts:
                        raise ValueError('No parking records')
                    cached_body = json.dumps(counts).encode()
                    cached_at = monotonic()
                body = cached_body
        except (requests.RequestException, KeyError, TypeError, ValueError):
            self.send_error(502, 'parking feed unavailable')
            return

        self.send_response(200)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(body)


if __name__ == '__main__':
    ThreadingHTTPServer(('127.0.0.1', 8767), Handler).serve_forever()
