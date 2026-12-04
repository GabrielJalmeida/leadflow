"""Exercise the frozen release from a different working directory and a restricted PATH."""
from contextlib import contextmanager
import json
import os
from pathlib import Path
import re
import shutil
import signal
import socket
import subprocess
import sys
from tempfile import TemporaryDirectory
from time import monotonic, sleep
from urllib.error import HTTPError, URLError
from urllib.request import ProxyHandler, Request, build_opener

http = build_opener(ProxyHandler({}))


def free_port():
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        return listener.getsockname()[1]


def request(port, path, *, method="GET", payload=None, expected=200, headers=None):
    body = None if payload is None else json.dumps(payload).encode("utf-8")
    obj = Request(f"http://127.0.0.1:{port}{path}", data=body, method=method,
                  headers={"Content-Type": "application/json", **(headers or {})})
    try:
        response = http.open(obj, timeout=3)
    except HTTPError as exc:
        response = exc
    with response:
        data = response.read()
        assert response.status == expected, (path, response.status, data)
        return json.loads(data) if response.headers.get_content_type() == "application/json" else data


def api(port, path, **kwargs):
    return request(port, f"/api/v1/{path}", **kwargs)


def command(exe, directory, env, *args):
    return subprocess.run([str(exe), *args], cwd=directory, env=env, capture_output=True, timeout=15)


@contextmanager
def desktop(exe, directory, env, port):
    with (directory / "smoke-desktop.log").open("wb") as log:
        process = subprocess.Popen([str(exe), "--no-browser", "--port", str(port)], cwd=directory, env=env,
                                   stdout=log, stderr=subprocess.STDOUT)
        try:
            deadline = monotonic() + 20
            while process.poll() is None and monotonic() < deadline:
                try:
                    if api(port, "health")["database_ready"]:
                        break
                except (OSError, URLError):
                    pass
                sleep(0.15)
            else:
                raise RuntimeError((directory / "smoke-desktop.log").read_text(encoding="utf-8", errors="replace"))
            yield
        finally:
            if process.poll() is None:
                # Noninteractive Windows runners may lack a console signal group.
                if os.name == "nt":
                    process.terminate()
                else:
                    process.send_signal(signal.SIGINT)
                try:
                    process.wait(10)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait(5)


def smoke(exe):
    exe = exe.resolve()
    with TemporaryDirectory(prefix="leadflow Release São Paulo ") as temp:
        directory = Path(temp)
        old_bundle = directory / "Aplicativo anterior"
        new_bundle = directory / "Aplicativo atualizado"
        state = directory / "Dados do usuário"
        for destination in (old_bundle, new_bundle):
            shutil.copytree(exe.parent, destination)
        old_exe, new_exe = old_bundle / exe.name, new_bundle / exe.name
        test_key = "leadflow-dpapi-fixture-no-live-calls"
        env = {name: value for name, value in os.environ.items()
               if not name.startswith(("LEADFLOW_", "PYTHON"))
               and name not in {"GEMINI_API_KEY", "GEMINI_MODEL", "TAVILY_API_KEY", "BRAVE_SEARCH_API_KEY", "OUTSCRAPER_API_KEY"}}
        env["PATH"] = str(Path(env["SYSTEMROOT"]) / "System32") if os.name == "nt" else "/usr/bin:/bin"
        env["LEADFLOW_STATE_DIR"] = str(state)
        (directory / ".env").write_text("TAVILY_API_KEY=ignored-dotenv-fixture\nLEADFLOW_DB=ignored.sqlite\n", encoding="utf-8")
        port = free_port()

        version = command(old_exe, directory, env, "--version")
        assert version.returncode == 0 and version.stdout.startswith(b"LeadFlow "), version
        diagnosis = command(old_exe, directory, env, "--diagnose", "--port", str(port))
        assert diagnosis.returncode == 0 and b"Frontend compilado: sim" in diagnosis.stdout, diagnosis

        with desktop(old_exe, directory, env, port):
            assert command(old_exe, directory, env, "--port", str(port), "--no-browser").returncode == 2
            assert command(old_exe, directory, env, "--port", str(free_port()), "--no-browser").returncode == 2
            homepage = request(port, "/")
            asset = re.search(rb'src="(/assets/[^"]+\.js)"', homepage)
            assert asset and request(port, asset[1].decode("ascii")), homepage
            info = api(port, "setup")
            assert info["first_run"] and not info["providers"]["tavily"]["configured"]
            assert info["python"]["browser_audit"] is False
            original = Path(info["data"]["database"])
            assert original.is_relative_to(state)
            api(port, "setup/providers/tavily/test", method="POST", payload={}, expected=409)
            api(port, "setup", expected=403, headers={"Origin": "http://127.0.0.1:12345"})

            if os.name == "nt":
                assert info["secure_storage"]
                api(port, "setup/providers/tavily", method="PUT", payload={"key": test_key})
                assert test_key.encode() not in (state / "credentials.dpapi").read_bytes()
                status = api(port, "setup")
                assert status["providers"]["tavily"]["source"] == "protected"
                assert test_key not in json.dumps(status)

            initial = api(port, "settings")["settings"]
            initial["contact_message_template"] = "Mensagem presente no backup"
            api(port, "settings", method="PUT", payload=initial)
            saved = Path(api(port, "setup/backup", method="POST", payload={})["path"])
            initial["contact_message_template"] = "Mensagem posterior ao backup"
            api(port, "settings", method="PUT", payload=initial)
            api(port, "setup/complete", method="POST", payload={})

        shutil.rmtree(old_bundle)
        with desktop(new_exe, directory, env, port):
            assert api(port, "settings")["settings"]["contact_message_template"] == initial["contact_message_template"]
            assert api(port, "setup")["completed"]
            if os.name == "nt":
                assert api(port, "setup")["providers"]["tavily"]["source"] == "protected"
            api(port, "setup/data-change", method="POST", payload={"mode": "restore", "path": str(saved)})

        with desktop(new_exe, directory, env, port):
            active = Path(api(port, "setup")["data"]["database"])
            assert active != original and original.is_file() and saved.is_file()
            assert api(port, "settings")["settings"]["contact_message_template"] == "Mensagem presente no backup"
            if os.name == "nt":
                api(port, "setup/providers/tavily", method="DELETE")
                assert not (state / "credentials.dpapi").exists()

        assert not (directory / "ignored.sqlite").exists()
        assert not list(new_bundle.rglob("*.sqlite3"))
        print(f"OK: frozen application, HTTP assets, first run, restricted PATH, restart, restore ({sys.platform}).")


if __name__ == "__main__":
    smoke(Path(sys.argv[1]))
