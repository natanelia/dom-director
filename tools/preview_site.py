#!/usr/bin/env python3
"""Preview a staged DOM Director site on loopback with seekable narration."""
import argparse
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import re
from threading import BoundedSemaphore


TYPES = {
    '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json',
    '.mp3': 'audio/mpeg', '.txt': 'text/plain; charset=utf-8',
}
MAX_STAGE_BYTES = 32 * 1024 * 1024
MAX_FILES = 1024
MAX_MANIFEST_BYTES = 128 * 1024


def load_stage(directory):
    """Snapshot the build once. HTTP requests never resolve filesystem paths."""
    def read(name, limit):
        path = directory
        if len(name) > 256:
            raise ValueError('Build path too long.')
        for part in name.split('/'):
            if name != '.nojekyll' and not re.fullmatch(r'[a-zA-Z0-9_-][a-zA-Z0-9_.-]*', part):
                raise ValueError(f'Unexpected build path {name!r}')
            path = path / part
            if path.is_symlink():
                raise ValueError(f'Unexpected link in build path {name!r}')
        if not path.is_file():
            raise ValueError(f'Missing build file {name!r}')
        size = path.stat().st_size
        if size > limit:
            raise ValueError('Site exceeds the local preview size limit.')
        with path.open('rb') as source:
            data = source.read(size + 1)
        if len(data) != size:
            raise ValueError('File size changed during preview startup.')
        return data

    manifest = read('_build.json', MAX_MANIFEST_BYTES)
    files = json.loads(manifest)['files']
    if not isinstance(files, dict) or 'index.html' not in files or '_build.json' in files:
        raise ValueError('Expected a site build manifest with an index page.')
    if len(files) > MAX_FILES:
        raise ValueError('Too many files for the local preview.')
    assets = {'/_build.json': manifest}
    remaining = MAX_STAGE_BYTES - len(manifest)
    for name, digest in files.items():
        data = read(name, remaining)
        remaining -= len(data)
        if hashlib.sha256(data).hexdigest() != digest:
            raise ValueError(f'Content differs from the build manifest for {name!r}')
        assets['/' + name] = data
    return assets


class LocalServer(ThreadingHTTPServer):
    """Keep idle browser connections from exhausting the preview process."""
    def __init__(self, port, handler):
        self.slots = BoundedSemaphore(32)
        super().__init__(('127.0.0.1', port), handler)

    def process_request(self, request, client_address):
        request.settimeout(10)
        if not self.slots.acquire(blocking=False):
            self.shutdown_request(request)
            return
        try:
            super().process_request(request, client_address)
        except BaseException:
            self.slots.release()
            raise

    def process_request_thread(self, request, client_address):
        try:
            super().process_request_thread(request, client_address)
        finally:
            self.slots.release()


def byte_range(header, size):
    """Return a half-open slice for a single MP3 range, including suffixes."""
    match = re.fullmatch(r'bytes=(\d{0,18})-(\d{0,18})', header.strip(), re.ASCII | re.IGNORECASE)
    if not match or not size:
        return None
    first, last = match.groups()
    if first:
        start = int(first)
        end = min(int(last) + 1, size) if last else size
    else:
        start = max(0, size - int(last or 0))
        end = size
    return (start, end) if start < end else None


def preview_server(directory, port=0):
    assets = load_stage(Path(directory))

    class Preview(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_HEAD(self):
            self.serve(body=False)

        def do_GET(self):
            self.serve(body=True)

        def serve(self, body):
            name = self.path.partition('?')[0]
            if name.endswith('/'):
                name += 'index.html'
            data = assets.get(name)
            if data is None:
                self.send_error(404)
                return
            kind = TYPES.get(Path(name).suffix, 'application/octet-stream')
            size = len(data)
            request = self.headers.get('Range') if body and kind == 'audio/mpeg' else None
            # This no-store preview issues no entity validator for If-Range.
            if request is not None and 'If-Range' not in self.headers:
                interval = byte_range(request, size)
                if interval is None:
                    self.send_response(416)
                    self.send_header('Content-Range', f'bytes */{size}')
                    self.send_header('Content-Length', '0')
                    self.end_headers()
                    return
                start, end = interval
                self.send_response(206)
                self.send_header('Content-Range', f'bytes {start}-{end - 1}/{size}')
            else:
                start, end = 0, size
                self.send_response(200)
            if kind == 'audio/mpeg':
                self.send_header('Accept-Ranges', 'bytes')
            self.send_header('Content-Type', kind)
            self.send_header('Content-Length', str(end - start))
            self.send_header('Cache-Control', 'no-store')
            self.end_headers()
            if body:
                try:
                    self.wfile.write(data[start:end])
                except (BrokenPipeError, ConnectionResetError):
                    pass  # A seek or page exit can cancel an in-flight read.

    return LocalServer(port, Preview)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', nargs='?', default='site-dist', type=Path)
    parser.add_argument('--port', type=int, default=8080)
    args = parser.parse_args()
    if not 0 <= args.port <= 65535:
        parser.error('Choose a port between 0 and 65535. Use 0 for any available port.')
    try:
        with preview_server(args.directory, args.port) as server:
            print(f'Open http://127.0.0.1:{server.server_port}/  (Ctrl+C to stop)', flush=True)
            server.serve_forever()
    except KeyboardInterrupt:
        pass
    except (OSError, KeyError, TypeError, ValueError) as error:
        parser.error(f'Could not preview the site. {error}')


if __name__ == '__main__':
    main()
