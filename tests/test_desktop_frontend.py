import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

from leadflow_agent.config import Settings
from leadflow_agent.desktop import frontend_directory, mount_frontend

try:
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
except ImportError:
    FastAPI = TestClient = None


@unittest.skipIf(FastAPI is None or TestClient is None, 'Requires the optional API dependencies')
class DesktopFrontendTests(unittest.TestCase):
    def test_static_frontend_does_not_override_api(self):
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp)
            (directory / 'index.html').write_text('<h1>LeadFlow</h1>', encoding='utf-8')
            (directory / 'assets').mkdir()
            (directory / 'assets' / 'app.js').write_text('console.log("ok")', encoding='utf-8')
            app = FastAPI()

            @app.get('/api/v1/health')
            def health():
                return {'status': 'ok'}

            @app.put('/api/v1/settings')
            def settings():
                return {'saved': True}

            mount_frontend(app, directory)
            with TestClient(app) as client:
                self.assertEqual(client.get('/api/v1/health').json(), {'status': 'ok'})
                self.assertEqual(client.put('/api/v1/settings').json(), {'saved': True})
                self.assertIn('LeadFlow', client.get('/').text)
                self.assertEqual(client.get('/assets/app.js').status_code, 200)
                self.assertEqual(client.get('/api/v1/nonexistent').status_code, 404)

    def test_packaged_resources_and_data_use_separate_roots(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            resources = root / "install" / "_internal"
            state = root / "state"
            dotenv_file = root / ".env"
            dotenv_file.write_text("TAVILY_API_KEY=source-fixture\nLEADFLOW_DB=source.sqlite\n", encoding="utf-8")
            with (
                patch.object(sys, "frozen", True, create=True),
                patch.object(sys, "_MEIPASS", str(resources), create=True),
                patch.dict(os.environ, {"LEADFLOW_STATE_DIR": str(state)}, clear=True),
            ):
                settings = Settings.load(dotenv_file)
                self.assertEqual(frontend_directory(), resources / "frontend" / "dist")
                self.assertEqual(Path(settings.db_path), state / "data" / "leadflow.sqlite3")
                self.assertEqual(settings.tavily_api_key, "")

    def test_missing_build_fails_early(self):
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(FileNotFoundError):
                mount_frontend(FastAPI(), Path(tmp))


if __name__ == '__main__':
    unittest.main()
