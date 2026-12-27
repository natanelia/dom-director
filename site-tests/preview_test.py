"""The optional Python preview serves only staged bytes and supports audio seeks."""
import hashlib
from http.client import HTTPConnection
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from threading import Thread
import unittest
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'tools'))
from preview_site import load_stage, preview_server


class LocalPreviewTests(unittest.TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.files = {
            'index.html': b'home',
            'prototype/index.html': b'prototype',
            'app.mjs': b'export {}',
            'assets/voice.test.mp3': b'0123456789',
            '.nojekyll': b'',
        }
        for name, data in self.files.items():
            path = self.root / name
            path.parent.mkdir(exist_ok=True)
            path.write_bytes(data)
        self.write_manifest(self.files)

    def write_manifest(self, files):
        digests = {name: hashlib.sha256(data).hexdigest() for name, data in files.items()}
        (self.root / '_build.json').write_text(json.dumps({'files': digests}))

    def start(self):
        server = preview_server(self.root)
        self.addCleanup(server.server_close)
        self.assertEqual(server.server_address[0], '127.0.0.1')
        thread = Thread(target=server.serve_forever, kwargs={'poll_interval': .02})
        thread.start()
        self.addCleanup(thread.join)
        self.addCleanup(server.shutdown)
        self.port = server.server_port

    def get(self, path='/assets/voice.test.mp3', interval=None, method='GET', **extra):
        connection = HTTPConnection('127.0.0.1', self.port, timeout=5)
        try:
            headers = {} if interval is None else {'Range': interval}
            connection.request(method, path, headers={**headers, **extra})
            response = connection.getresponse()
            return response.status, response.headers, response.read()
        finally:
            connection.close()

    def test_fixed_snapshot_including_directory_indexes(self):
        (self.root / 'notes.txt').write_bytes(b'local')
        self.start()
        (self.root / 'index.html').write_bytes(b'changed')
        for path, name in [('/?example=run', 'index.html'), ('/prototype/', 'prototype/index.html'),
                           ('/.nojekyll', '.nojekyll'), ('/app.mjs', 'app.mjs')]:
            status, _, body = self.get(path)
            self.assertEqual((status, body), (200, self.files[name]))
        self.assertEqual(self.get('/app.mjs')[1]['Content-Type'], 'text/javascript')
        self.assertEqual(self.get('/_build.json')[2], (self.root / '_build.json').read_bytes())
        self.assertEqual(self.get('/notes.txt')[0], 404)
        self.assertEqual(self.get('/assets/')[0], 404)
        self.assertEqual(self.get(method='POST')[0], 501)

    def test_full_and_head_responses(self):
        self.start()
        for verb in ('GET', 'HEAD'):
            status, headers, body = self.get(method=verb)
            self.assertEqual(status, 200)
            self.assertEqual(headers['Accept-Ranges'], 'bytes')
            self.assertEqual(headers['Content-Type'], 'audio/mpeg')
            self.assertEqual(headers['Content-Length'], '10')
            self.assertEqual(body, b'0123456789' if verb == 'GET' else b'')
        self.assertEqual(self.get('/index.html', 'bytes=0-1')[2], b'home')
        status, headers, body = self.get(interval='bytes=5-', **{'If-Range': '"unverified"'})
        self.assertEqual((status, body), (200, b'0123456789'))
        self.assertNotIn('Content-Range', headers)

    def test_startup_budgets_include_manifest_and_combined_asset_bytes(self):
        total = sum(map(len, self.files.values())) + (self.root / '_build.json').stat().st_size
        for key, limit in [('MAX_MANIFEST_BYTES', 32), ('MAX_FILES', 3), ('MAX_STAGE_BYTES', total - 1)]:
            with self.subTest(key=key), patch('preview_site.' + key, limit):
                with self.assertRaises(ValueError):
                    load_stage(self.root)
        with patch('preview_site.MAX_STAGE_BYTES', total):
            self.assertIn('/index.html', load_stage(self.root))

    def test_admission_and_worker_cleanup(self):
        with preview_server(self.root) as server:
            for _ in range(32):
                self.assertTrue(server.slots.acquire(blocking=False))
            connection = Mock()
            server.process_request(connection, ('127.0.0.1', 1234))
            connection.settimeout.assert_called_once_with(10)
            connection.close.assert_called_once()
            # One rejected request must not release a slot still in use.
            self.assertFalse(server.slots.acquire(blocking=False))
            with patch('preview_site.ThreadingHTTPServer.process_request_thread'):
                server.process_request_thread(Mock(), ('127.0.0.1', 1234))
            self.assertTrue(server.slots.acquire(blocking=False))
            server.slots.release()
            with patch('preview_site.ThreadingHTTPServer.process_request', side_effect=RuntimeError):
                with self.assertRaises(RuntimeError):
                    server.process_request(Mock(), ('127.0.0.1', 1234))
            self.assertTrue(server.slots.acquire(blocking=False))

    def test_single_audio_ranges(self):
        self.start()
        for interval, expected, span in [
            ('bytes=0-0', b'0', '0-0'), ('bytes=1-4', b'1234', '1-4'),
            ('bytes=6-', b'6789', '6-9'), ('bytes=-3', b'789', '7-9'),
            ('bytes=9-30', b'9', '9-9'), ('Bytes=-80', b'0123456789', '0-9'),
        ]:
            with self.subTest(interval=interval):
                status, headers, body = self.get(interval=interval)
                self.assertEqual((status, body), (206, expected))
                self.assertEqual(headers['Content-Range'], 'bytes ' + span + '/10')
                self.assertEqual(headers['Content-Length'], str(len(expected)))
                self.assertEqual(headers['Accept-Ranges'], 'bytes')

    def test_unsatisfied_and_unsupported_ranges(self):
        self.start()
        for interval in ('bytes=10-', 'bytes=-0', 'bytes=-', 'bytes=5-3', 'bytes=1-2,5-6', 'x'):
            with self.subTest(interval=interval):
                status, headers, body = self.get(interval=interval)
                self.assertEqual((status, body), (416, b''))
                self.assertEqual(headers['Content-Range'], 'bytes */10')

    def test_reject_missing_changed_or_unexpected_build_files(self):
        for name in ('../other', 'assets/./x', '/x', 'assets//x', '.hidden', '_build.json', 'absent'):
            with self.subTest(name=name):
                self.write_manifest({**self.files, name: b''})
                with self.assertRaises(ValueError):
                    load_stage(self.root)
        self.write_manifest({})
        with self.assertRaises(ValueError):
            load_stage(self.root)
        self.write_manifest({**self.files, 'index.html': b'different'})
        with self.assertRaisesRegex(ValueError, 'differs'):
            load_stage(self.root)

    def test_reject_linked_file_and_directory_even_when_bytes_match(self):
        for path, source in [('alias.html', 'index.html'), ('nested', 'prototype')]:
            target = self.root / source
            (self.root / path).symlink_to(target, target_is_directory=target.is_dir())
            name = path + '/index.html' if target.is_dir() else path
            self.write_manifest({**self.files, name: (self.root / name).read_bytes()})
            with self.assertRaisesRegex(ValueError, 'link'):
                load_stage(self.root)


if __name__ == '__main__':
    unittest.main(verbosity=2)
