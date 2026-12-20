from contextlib import closing
import os
import json
from pathlib import Path
import sqlite3
import tempfile
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from leadflow_agent.api import create_app
from leadflow_agent.config import Settings
from leadflow_agent.local_installation import (
    InstallationError, InstallationPaths, activate_pending_data, cancel_data_change,
    copy_database, create_backup, runtime_config, schedule_data_change, sqlite_metadata,
    adopt_desktop_database,
    stored_credentials, update_credential,
)
from leadflow_agent.search_service import SearchRequest, execute_search
from leadflow_agent.storage import DB_SCHEMA_VERSION, LeadStore


class InstallationPhaseTests(unittest.TestCase):
    def setUp(self):
        directory = self.enterContext(tempfile.TemporaryDirectory())
        self.root = Path(directory)
        self.paths = InstallationPaths(self.root / "state")
        self.enterContext(patch.dict(os.environ, {"LEADFLOW_STATE_DIR": str(self.paths.root)}, clear=True))

    def seed_database(self):
        database = Path(Settings.load().db_path)
        with closing(LeadStore(str(database))):
            pass
        return database

    def test_wal_backup_restore_preserves_both_bases(self):
        original = self.seed_database()
        with closing(sqlite3.connect(original)) as writer:
            writer.execute("PRAGMA journal_mode=WAL")
            writer.execute("CREATE TABLE supplemental_test (label TEXT)")
            writer.execute("INSERT INTO supplemental_test VALUES ('first')")
            writer.commit()

            backup = create_backup(self.paths, original)
            target_folder = self.root / "Dados São Paulo"
            schedule_data_change(self.paths, mode="move", path=str(target_folder))
            writer.execute("INSERT INTO supplemental_test VALUES ('second')")
            writer.commit()
            moved = activate_pending_data(self.paths, original, max_schema=DB_SCHEMA_VERSION)

        self.assertEqual(moved.parent, target_folder)
        self.assertEqual(Path(Settings.load().db_path), moved)
        self.assertTrue(original.is_file())
        self.assertEqual(runtime_config(self.paths)["previous_database"], str(original))
        schedule_data_change(self.paths, mode="restore", path=str(backup))
        restored = activate_pending_data(self.paths, moved, max_schema=DB_SCHEMA_VERSION)
        self.assertNotIn(restored, (moved, backup, original))
        for path, items in ((original, ["first", "second"]), (moved, ["first", "second"]), (restored, ["first"])):
            with closing(sqlite3.connect(path)) as connection:
                self.assertEqual([row[0] for row in connection.execute("SELECT label FROM supplemental_test")], items)
        self.assertEqual(sqlite_metadata(backup)["schema"], DB_SCHEMA_VERSION)

    def test_existing_database_selection_precedes_legacy(self):
        original = self.seed_database()
        legacy = self.paths.root / "operacao-147-nova.db"
        copy_database(original, legacy)
        self.paths.config.write_text('{"database": '+json.dumps(str(original))+'}')
        adopt_desktop_database(self.paths)
        self.assertEqual(Path(Settings.load().db_path), original)
        self.assertTrue(legacy.is_file())

    def test_restore_copy_pauses_without_altering_backup(self):
        original = self.seed_database()
        with closing(sqlite3.connect(original)) as db, db:
            db.execute("INSERT INTO app_settings(key,value_json) VALUES('agency_paused','false')")
            db.execute("INSERT INTO app_settings(key,value_json) VALUES('contact_cap','7')")
        backup = create_backup(self.paths, original)
        schedule_data_change(self.paths, mode="restore", path=str(backup))
        restored = activate_pending_data(self.paths, original, max_schema=DB_SCHEMA_VERSION)
        for path, paused in ((original, "false"), (backup, "false"), (restored, "true")):
            with closing(sqlite3.connect(path)) as db:
                self.assertEqual(db.execute("SELECT value_json FROM app_settings WHERE key='agency_paused'").fetchone()[0], paused)
                self.assertEqual(db.execute("SELECT value_json FROM app_settings WHERE key='contact_cap'").fetchone()[0], "7")

    def test_cancel_invalid_copy_and_explicit_override(self):
        original = self.seed_database()
        folder = self.root / "target"
        schedule_data_change(self.paths, mode="move", path=str(folder))
        cancel_data_change(self.paths)
        self.assertEqual(activate_pending_data(self.paths, original, max_schema=DB_SCHEMA_VERSION), original)
        self.assertFalse(folder.exists())
        invalid = self.root / "invalid.sqlite"
        invalid.write_text("This is not SQLite.", encoding="utf-8")
        with self.assertRaises(sqlite3.Error):
            schedule_data_change(self.paths, mode="restore", path=str(invalid))
        with self.assertRaises(InstallationError):
            schedule_data_change(self.paths, mode="move", path="relative")
        with self.assertRaises(FileExistsError):
            copy_database(original, original)
        with patch.dict(os.environ, {"LEADFLOW_DB": str(original)}), self.assertRaises(InstallationError):
            schedule_data_change(self.paths, mode="move", path=str(folder))
        self.assertEqual(sqlite_metadata(original)["schema"], DB_SCHEMA_VERSION)
        backup = create_backup(self.paths, original)
        schedule_data_change(self.paths, mode="restore", path=str(backup))
        backup.unlink()
        with self.assertRaises(sqlite3.Error):
            activate_pending_data(self.paths, original, max_schema=DB_SCHEMA_VERSION)
        self.assertEqual(Path(Settings.load().db_path), original)
        self.assertIn("pending_data", runtime_config(self.paths))

    def test_setup_credentials_redaction_and_request_scope(self):
        secret = "installation-secret-sentinel"
        app = create_app()
        app.state.desktop_mode = True

        def simulated_dpapi(data, *, decrypt):
            return bytes.fromhex(data.decode())[::-1] if decrypt else data[::-1].hex().encode()

        with (
            TestClient(app, base_url="http://127.0.0.1:8765") as client,
            patch("leadflow_agent.local_installation.dpapi_available", return_value=True),
            patch("leadflow_agent.setup_api.dpapi_available", return_value=True),
            patch("leadflow_agent.local_installation._dpapi", side_effect=simulated_dpapi),
        ):
            self.assertTrue(client.get("/api/v1/setup").json()["first_run"])
            self.assertEqual(client.get("/api/v1/leads", headers={"Origin": "http://127.0.0.1:9199"}).status_code, 403)
            route = "/api/v1/setup/providers/tavily"
            body = {"key": secret}
            self.assertEqual(client.put(route, json=body, headers={"Origin": "http://localhost:9199"}).status_code, 403)
            self.assertEqual(client.put(route, json=body, headers={"Sec-Fetch-Site": "cross-site"}).status_code, 403)
            self.assertEqual(client.put(route, content="key=value", headers={"Content-Type": "text/plain"}).status_code, 415)
            invalid = client.put(route, json={"key": {"value": secret}})
            self.assertEqual(invalid.status_code, 422)
            self.assertNotIn(secret, invalid.text)
            self.assertEqual(client.put(route, json=body, headers={"Origin": "http://127.0.0.1:8765"}).json(), {"saved": True})
            self.assertNotIn(secret.encode(), self.paths.credentials.read_bytes())
            self.assertEqual(Settings.load().tavily_api_key, secret)
            current = client.get("/api/v1/setup")
            self.assertNotIn(secret, current.text)
            self.assertEqual(current.json()["providers"]["tavily"]["source"], "protected")
            with patch("leadflow_agent.setup_api._connectivity", side_effect=RuntimeError(f"upstream rejected {secret}")):
                result = client.post(route + "/test", json={})
            self.assertFalse(result.json()["ok"])
            self.assertNotIn(secret, result.text)
            self.assertEqual(client.delete(route).json(), {"removed": True})
            self.assertFalse(self.paths.credentials.exists())

            unreadable = b"unreadable-protected-content"
            self.paths.credentials.write_bytes(unreadable)
            with patch("leadflow_agent.local_installation._dpapi", side_effect=InstallationError("Unreadable vault")):
                self.assertEqual(client.get("/api/v1/setup").json()["credential_error"], "Unreadable vault")
                self.assertEqual(client.post("/api/v1/setup/recover-credentials", json={}).status_code, 200)
            self.assertFalse(self.paths.credentials.exists())
            preserved, = self.paths.root.glob("credentials-recovery-*.dpapi")
            self.assertEqual(preserved.read_bytes(), unreadable)

    def test_unavailable_database_blocks_reads_but_leaves_recovery_open(self):
        app = create_app()
        app.state.database_error = "Selected database is missing"
        with TestClient(app) as client:
            self.assertFalse(client.get("/api/v1/health").json()["database_ready"])
            self.assertEqual(client.get("/api/v1/settings").status_code, 503)
            self.assertEqual(client.get("/api/v1/leads").status_code, 503)
            self.assertEqual(client.get("/api/v1/setup").json()["data"]["problem"], app.state.database_error)
        self.assertFalse(self.paths.database.exists())

    def test_saved_budget_still_applies_when_fulfillment_increases_search(self):
        with TestClient(create_app()) as client:
            route = "/api/v1/setup/preferences"
            self.assertEqual(client.put(route, json={"provider": "auto", "search_cap": 2, "llm_cap": 1}).status_code, 200)
            self.assertEqual(client.put(route, json={"provider": "auto", "search_cap": 51, "llm_cap": 1}).status_code, 422)
        request = SearchRequest(segment="marcenaria", city="São Paulo", raw_discovery=True, fulfill_quota=True)
        with patch("leadflow_agent.search_service.build_agent", side_effect=RuntimeError("stop before providers")) as build:
            with self.assertRaisesRegex(RuntimeError, "stop before providers"):
                execute_search(request, persist=False)
        budget = build.call_args.kwargs["run_controller"].budget
        self.assertEqual((budget.max_search_calls, budget.max_llm_calls), (2, 1))

    @unittest.skipUnless(os.name == "nt", "DPAPI requires Windows")
    def test_native_dpapi(self):
        key = "native-dpapi-regression-key"
        update_credential(self.paths, "tavily", key)
        self.assertNotIn(key.encode(), self.paths.credentials.read_bytes())
        self.assertEqual(stored_credentials(self.paths), {"tavily": key})
