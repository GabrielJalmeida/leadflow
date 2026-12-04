"""Build, test and archive LeadFlow for Windows x64."""
from hashlib import sha256
from importlib.metadata import distributions
import os
from pathlib import Path
import platform
import re
import shutil
import struct
import subprocess
import sys
from zipfile import ZIP_DEFLATED, ZipFile

from smoke import smoke

PACKAGING = Path(__file__).resolve().parent
ROOT = PACKAGING.parents[1]
BUILD = ROOT / "build" / "windows"
RELEASE = ROOT / "dist" / "windows"
PRIVATE_DIRECTORIES = {".git", ".venv", "node_modules", "output", "logs", "backups", "__pycache__"}
PRIVATE_EXTENSIONS = {".db", ".sqlite", ".sqlite3", ".dpapi", ".log", ".pem", ".pfx", ".key"}
SECRET_PATTERN = re.compile(rb"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----")
HTML_ASSET = re.compile(rb'(?:src|href)="(/assets/[^"]+)"')


def windows_x64_executable(path):
    with path.open("rb") as stream:
        header = stream.read(64)
        if len(header) < 64 or header[:2] != b"MZ":
            return False
        stream.seek(struct.unpack_from("<I", header, 60)[0])
        return stream.read(6) == b"PE\x00\x00\x64\x86"


def bundle_files(bundle):
    for path in sorted(bundle.rglob("*")):
        if path.is_symlink() or getattr(path, "is_junction", lambda: False)():
            raise ValueError(f"O pacote contém um link: {path}")
        if path.is_dir():
            continue
        if not path.is_file():
            raise ValueError(f"Arquivo inválido no pacote: {path}")
        relative = path.relative_to(bundle)
        lowered = relative.name.lower()
        parts = set(map(str.lower, relative.parts))
        public_ca = relative.as_posix() == "_internal/certifi/cacert.pem"
        if (parts & PRIVATE_DIRECTORIES or lowered.startswith((".env", "credentials"))
                or (path.suffix.lower() in PRIVATE_EXTENSIONS and not public_ca)
                or lowered.endswith(("-wal", "-shm", "-journal"))):
            raise ValueError(f"Arquivo privado no pacote: {relative}")
        with path.open("rb") as stream:
            header = stream.read(16)
        text_file = path.suffix.lower() in {".html", ".js", ".json", ".css", ".txt", ".md"}
        if header == b"SQLite format 3\x00" or ((text_file or public_ca) and SECRET_PATTERN.search(path.read_bytes())):
            raise ValueError(f"Conteúdo privado no pacote: {relative}")
        yield path, relative


def verify(bundle):
    exe = bundle / "LeadFlow.exe"
    frontend = bundle / "_internal" / "frontend" / "dist"
    if not exe.is_file() or not windows_x64_executable(exe):
        raise ValueError("O artefato não contém um executável PE x64 do LeadFlow.")
    if not (bundle / "_internal" / "python312.dll").is_file():
        raise ValueError("O runtime Python 3.12 não foi incluído.")
    index = (frontend / "index.html").read_bytes()
    assets = HTML_ASSET.findall(index)
    if not assets or not any(asset.endswith(b".js") for asset in assets):
        raise ValueError("O frontend não referencia um bundle JavaScript local.")
    for asset in assets:
        path = frontend / asset.decode("utf-8").lstrip("/")
        if not path.resolve().is_relative_to(frontend.resolve()) or not path.is_file():
            raise ValueError(f"Recurso da interface ausente: {asset!r}")
    return exe


def include_licenses(bundle):
    proof = bundle / "Licenças"
    proof.mkdir()
    python_license = Path(sys.base_prefix) / "LICENSE.txt"
    if not python_license.is_file():
        raise FileNotFoundError(f"Licença do Python indisponível em {python_license}.")
    shutil.copy2(python_license, proof / "Python.txt")
    for dist in distributions():
        name = dist.metadata["Name"]
        files = [file for file in dist.files or [] if ".dist-info" in file.parts[0] and
                 ("/licenses/" in file.as_posix() or file.name.lower().startswith(("license", "copying", "notice")))]
        if files:
            target = proof / name
            target.mkdir()
            for file in files:
                # License files are small. Preserve any internal license directory structure.
                destination = target.joinpath(*file.parts[1:])
                destination.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(dist.locate_file(file), destination)


def subprocess_run(arguments, *, cwd=ROOT, env=None):
    subprocess.run(arguments, cwd=cwd, env=env, check=True)


def main():
    if (os.name != "nt" or platform.machine().lower() not in {"amd64", "x86_64"}
            or sys.maxsize <= 2**32 or sys.version_info[:2] != (3, 12)):
        raise SystemExit("Gere o ZIP no Windows x64 com Python 3.12 x64.")

    env = {**os.environ, "VITE_LEADFLOW_API": "/api/v1"}
    npm = [os.environ["COMSPEC"], "/d", "/c", "npm"]
    subprocess_run([*npm, "ci"], cwd=ROOT / "frontend", env=env)
    subprocess_run([*npm, "run", "build"], cwd=ROOT / "frontend", env=env)
    subprocess_run([sys.executable, "-m", "PyInstaller", "--noconfirm", "--clean",
                    "--distpath", str(BUILD / "bundle"), "--workpath", str(BUILD / "work"), str(PACKAGING / "LeadFlow.spec")])

    bundle = BUILD / "bundle" / "LeadFlow"
    exe = verify(bundle)
    shutil.copy2(ROOT / "LICENSE", bundle / "LICENSE.txt")
    shutil.copy2(PACKAGING / "LEIA-ME.txt", bundle / "LEIA-ME.txt")
    include_licenses(bundle)
    files = list(bundle_files(bundle))
    smoke(exe)

    from runpy import run_path
    version = run_path(str(ROOT / "leadflow_agent" / "__init__.py"))["__version__"]
    RELEASE.mkdir(parents=True, exist_ok=True)
    archive = RELEASE / f"LeadFlow-{version}-windows-x64.zip"
    temporary = archive.with_suffix(".tmp")
    try:
        with ZipFile(temporary, "w", compression=ZIP_DEFLATED, compresslevel=6) as output:
            for source, relative in files:
                output.write(source, (Path("LeadFlow") / relative).as_posix())
        with ZipFile(temporary) as output:
            if (bad_zip_entry := output.testzip()) is not None:
                raise ValueError(f"Falha de integridade do ZIP em {bad_zip_entry}")
        temporary.replace(archive)
    finally:
        temporary.unlink(missing_ok=True)
    checksum = sha256(archive.read_bytes()).hexdigest()
    archive.with_suffix(".zip.sha256").write_text(f"{checksum}  {archive.name}\n", encoding="utf-8")
    print(f"Pacote Windows: {archive}")


if __name__ == "__main__":
    main()
