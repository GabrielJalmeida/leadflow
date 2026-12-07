"""Bounded, inert imports and portable production instructions."""
from io import BytesIO
from pathlib import Path, PurePosixPath
import re
import stat
import struct
from zipfile import BadZipFile, ZIP_DEFLATED, ZIP_STORED, ZipFile
from zlib import crc32, error as ZlibError


LIMITS = {"concept": 4 * 1024 * 1024, "site": 8 * 1024 * 1024}
NAMES = {"concept": "conceito.png", "site": "site.zip"}
MAX_EXPANDED = 24 * 1024 * 1024
SITE_TYPES = {".html", ".htm", ".css", ".js", ".json", ".txt", ".md",
              ".png", ".jpg", ".jpeg", ".webp", ".ico", ".avif", ".woff", ".woff2"}
PRODUCTION_SKILL = Path(__file__).with_name("PRODUCTION_SKILL.md").read_text(encoding="utf-8")
WINDOWS_RESERVED = {"con", "prn", "aux", "nul", *(f"com{i}" for i in range(1, 10)),
                    *(f"lpt{i}" for i in range(1, 10))}


class InvalidArtifact(Exception):
    pass


def _check_png(content: bytes):
    if not content.startswith(b"\x89PNG\r\n\x1a\n"):
        raise InvalidArtifact("Envie a imagem do conceito em PNG.")
    first, has_data, offset = True, False, 8
    while offset + 12 <= len(content):
        size, kind = struct.unpack_from(">I4s", content, offset)
        end = offset + 12 + size
        if end > len(content) or crc32(content[offset + 4:end - 4]) != struct.unpack_from(">I", content, end - 4)[0]:
            break
        if first:
            if kind != b"IHDR" or size != 13:
                break
            width, height = struct.unpack_from(">II", content, offset + 8)
            if not 1 <= width <= 5000 or not 1 <= height <= 5000:
                raise InvalidArtifact("O PNG deve ter no máximo 5.000 pixels por lado.")
            first = False
        elif kind == b"IDAT":
            has_data = has_data or size > 0
        elif kind == b"IEND":
            if size == 0 and has_data and end == len(content):
                return
            break
        offset = end
    raise InvalidArtifact("O PNG está incompleto ou não passou na validação de integridade.")


def _safe_member(info):
    name = info.orig_filename
    parts = name.rstrip("/").split("/")
    if not name or name != info.filename or len(name) > 240 or any(
        not part or part.startswith(".") or part.endswith((" ", ".")) or
        re.search(r'[\\:*?"<>|\x00-\x1f]', part) or
        part.split(".", 1)[0].casefold() in WINDOWS_RESERVED
        for part in parts
    ):
        return False
    mode = stat.S_IFMT(info.external_attr >> 16)
    if mode not in {0, stat.S_IFDIR if info.is_dir() else stat.S_IFREG}:
        return False
    return info.is_dir() or PurePosixPath(name).suffix.lower() in SITE_TYPES


def _check_site(content: bytes):
    try:
        with ZipFile(BytesIO(content)) as archive:
            files = archive.infolist()
            if len(files) > 150 or sum(item.file_size for item in files) > MAX_EXPANDED:
                raise InvalidArtifact("O ZIP pode ter até 150 entradas e 24 MiB descompactado.")
            seen = set()
            for item in files:
                name = item.filename.rstrip("/").casefold()
                if (not _safe_member(item) or name in seen or item.flag_bits & 1 or
                        item.compress_type not in {ZIP_STORED, ZIP_DEFLATED}):
                    raise InvalidArtifact("O ZIP contém um caminho, tipo de arquivo ou compactação não permitido.")
                seen.add(name)
            if not any(i.filename == "index.html" and i.file_size for i in files):
                raise InvalidArtifact("Inclua um index.html não vazio na raiz do ZIP.")
            if archive.testzip() is not None:
                raise InvalidArtifact("O ZIP não passou na validação de integridade.")
    except (BadZipFile, RuntimeError, NotImplementedError, OSError, EOFError, ValueError, ZlibError) as exc:
        raise InvalidArtifact("Envie um ZIP válido de site estático.") from exc


def validate_artifact(kind: str, content: bytes):
    if not 0 < len(content) <= LIMITS[kind]:
        raise InvalidArtifact(f"Envie um arquivo de até {LIMITS[kind] // (1024 * 1024)} MiB.")
    if kind == "concept":
        _check_png(content)
    else:
        _check_site(content)
