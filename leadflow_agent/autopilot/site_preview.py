"""Build a non-interactive HTML projection from a bounded static site archive."""
from base64 import b64encode, b64decode
from html import escape
from html.parser import HTMLParser
from io import BytesIO
import posixpath
import re
from urllib.parse import unquote, urlsplit
from zipfile import BadZipFile, ZipFile
from zlib import error as ZlibError

from .production_files import InvalidArtifact

DOCUMENT_LIMIT = 512 * 1024
ASSET_LIMIT = 2 * 1024 * 1024
EMBED_BUDGET = 12 * 1024 * 1024
ALLOWED = frozenset((
    "main header footer nav section article aside div span p h1 h2 h3 h4 h5 h6 a img picture "
    "ul ol li dl dt dd blockquote pre code strong em b i small br hr figure figcaption "
    "table caption thead tbody tfoot th tr td details summary address time mark sup sub button "
    "label input select option textarea fieldset legend"
).split())
VOID = {"img", "br", "hr", "input"}
SKIP_CONTENT = {"script", "noscript", "iframe", "template", "object", "svg", "math", "video", "audio"}
SAFE_ATTRS = {
    "id", "class", "title", "alt", "width", "height", "lang", "dir", "role", "aria-label", "aria-hidden",
    "colspan", "rowspan", "open", "placeholder", "value", "for", "type", "name",
}
ASSET_MEDIA = {
    ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp",
    ".avif": "image/avif", ".ico": "image/x-icon", ".woff": "font/woff", ".woff2": "font/woff2",
}
CSS_URL = re.compile(r"""url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)""", re.I)
PREVIEW_CSP = (
    "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; "
    "base-uri 'none'; form-action 'none'; frame-src 'none'; object-src 'none'"
)


def _path(reference, base=""):
    try:
        url = urlsplit(reference)
    except ValueError:
        return None
    if url.scheme or url.netloc or not url.path:
        return None
    raw = unquote(url.path)
    if not raw or "\\" in raw or "\x00" in raw or raw.startswith("//"):
        return None
    candidate = posixpath.normpath(raw.lstrip("/") if raw.startswith("/") else posixpath.join(base, raw))
    if candidate == ".." or candidate.startswith(("../", "/")):
        return None
    return candidate


class PreviewParser(HTMLParser):
    def __init__(self, archive):
        super().__init__(convert_charrefs=True)
        self.archive = archive
        self.names = set(archive.namelist()) if archive else set()
        self.parts = []
        self.styles = []
        self.skip = None
        self.capture = None
        self.title = []
        self.style = []
        self.style_bytes = 0
        self.language = ""
        self.body_attributes = ""
        self.viewport = False
        self.h1 = 0
        self.images_no_alt = 0
        self.inactive_links = 0
        self.missing = set()
        self.limits_reached = False
        self.embedded_bytes = 0
        self.cached_assets = {}

    def _resource(self, reference, base, prefixes):
        # Bounded inline raster only; never accept SVG/HTML or remote links.
        if reference.startswith("data:image/jpeg;base64,") and "image/" in prefixes:
            encoded=reference.split(",",1)[1]
            if len(encoded) <= DOCUMENT_LIMIT and self.embedded_bytes+len(reference)<=EMBED_BUDGET:
                try:
                    raw=b64decode(encoded,validate=True)
                    if raw.startswith(b"\xff\xd8") and raw.endswith(b"\xff\xd9"):
                        self.embedded_bytes+=len(reference)
                        return reference
                except ValueError:
                    pass
            return None
        path = _path(reference, base)
        media = ASSET_MEDIA.get(posixpath.splitext(path or "")[1].lower(), "")
        if not media.startswith(prefixes):
            return None
        if path not in self.names:
            self.missing.add(path)
            return None
        if path not in self.cached_assets:
            if self.archive.getinfo(path).file_size > ASSET_LIMIT:
                self.limits_reached = True
                return None
            raw = self.archive.read(path)
            self.cached_assets[path] = f"data:{media};base64,{b64encode(raw).decode('ascii')}"
        asset = self.cached_assets[path]
        if self.embedded_bytes + len(asset) > EMBED_BUDGET:
            self.limits_reached = True
            return None
        self.embedded_bytes += len(asset)
        return asset

    def _css(self, css, base=""):
        def replace_url(match):
            reference = next(value for value in match.groups() if value is not None).strip()
            asset = self._resource(reference, base, ("image/", "font/"))
            return f'url("{asset}")' if asset else 'url("data:,")'

        # Escape raw '<' before putting CSS into the head of the new document.
        return CSS_URL.sub(replace_url, css).replace("<", r"\3c ")

    def _stylesheet(self, css, base=""):
        size = len(css.encode("utf-8"))
        if self.style_bytes + size > DOCUMENT_LIMIT:
            self.limits_reached = True
            return
        self.style_bytes += size
        self.styles.append(self._css(css, base))

    def _attributes(self, tag, attributes):
        result = {name: value or "" for name, value in attributes.items() if name in SAFE_ATTRS}
        if attributes.get("style"):
            result["style"] = self._css(attributes["style"])
        if tag == "a":
            href = attributes.get("href") or ""
            if href.startswith("#"):
                result["href"] = href
            elif href:
                self.inactive_links += 1
                path = _path(href)
                if path and path not in self.names:
                    self.missing.add(path)
        if tag == "img":
            src = self._resource(attributes.get("src") or "", "", ("image/",))
            if src:
                result["src"] = src
        if tag in {"button", "input", "select", "textarea", "fieldset"}:
            result["disabled"] = ""
            if tag == "input":
                result["type"] = "text"
        return "".join(f' {name}="{escape(value, quote=True)}"' for name, value in result.items())

    def handle_starttag(self, tag, attrs):
        if self.skip or self.capture:
            return
        attributes = dict(attrs)
        if tag in SKIP_CONTENT:
            self.skip = tag
        elif tag in {"title", "style"}:
            self.capture = tag
        elif tag == "html":
            self.language = attributes.get("lang") or ""
        elif tag == "meta" and (attributes.get("name") or "").lower() == "viewport":
            self.viewport = bool(attributes.get("content"))
        elif tag == "link" and "stylesheet" in (attributes.get("rel") or "").lower().split():
            path = _path(attributes.get("href") or "")
            if path in self.names and path.lower().endswith(".css"):
                if self.archive.getinfo(path).file_size > DOCUMENT_LIMIT:
                    self.limits_reached = True
                else:
                    self._stylesheet(self.archive.read(path).decode("utf-8", "replace"), posixpath.dirname(path))
            elif path:
                self.missing.add(path)
        elif tag == "body":
            self.body_attributes = self._attributes(tag, attributes)
        elif tag in ALLOWED:
            self.h1 += tag == "h1"
            self.images_no_alt += tag == "img" and "alt" not in attributes
            self.parts.append(f"<{tag}{self._attributes(tag, attributes)}>")

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        self.handle_endtag(tag)

    def handle_endtag(self, tag):
        if self.skip:
            if self.skip == tag:
                self.skip = None
        elif self.capture:
            if self.capture == tag:
                if tag == "style":
                    self._stylesheet("".join(self.style))
                    self.style.clear()
                self.capture = None
        elif tag in ALLOWED and tag not in VOID:
            self.parts.append(f"</{tag}>")

    def handle_data(self, data):
        if self.skip:
            return
        if self.capture == "title":
            self.title.append(data)
        elif self.capture == "style":
            self.style.append(data)
        else:
            self.parts.append(escape(data))

    def result(self):
        title = "".join(self.title).strip()[:140]
        css = "".join(f"<style>{value}</style>" for value in self.styles)
        html = (
            f'<!doctype html><html lang="{escape(self.language or "pt-BR", quote=True)}"><head>'
            '<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
            f"<title>{escape(title or 'Prévia local')}</title>{css}</head>"
            f"<body{self.body_attributes}>{''.join(self.parts)}</body></html>"
        )
        return html, {
            "title": title,
            "language_declared": bool(self.language),
            "viewport_declared": self.viewport,
            "h1_count": self.h1,
            "images_without_alt": self.images_no_alt,
            "inactive_links": self.inactive_links,
            "missing_local_paths": sorted(self.missing)[:24],
            "limited_assets": self.limits_reached,
        }


def inspect_html(source, archive=None):
    parser = PreviewParser(archive)
    parser.feed(source)
    parser.close()
    return parser.result()


def inspect_archive(content):
    try:
        with ZipFile(BytesIO(content)) as archive:
            if archive.getinfo("index.html").file_size > DOCUMENT_LIMIT:
                raise InvalidArtifact("O index.html excede o limite de 512 KiB para prévia.")
            return inspect_html(archive.read("index.html").decode("utf-8", "replace"), archive)
    except (BadZipFile, RuntimeError, NotImplementedError, OSError, EOFError, KeyError, ValueError, AssertionError, ZlibError) as exc:
        raise InvalidArtifact("Não foi possível ler os arquivos para a prévia.") from exc
