"""Local WhatsApp connection and read-only Graph number verification."""
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
import json
import os
import re
from threading import RLock
from urllib.error import HTTPError
from urllib.request import HTTPRedirectHandler, Request, build_opener

from ..local_installation import InstallationError, _atomic_write, _dpapi, installation_paths

lock = RLock()
signals = {}


def vault():
    return installation_paths().root / "whatsapp.dpapi"


@dataclass(frozen=True)
class WhatsAppConfig:
    phone_id: str = ""
    version: str = ""
    token: str = field(default="", repr=False)
    secret: str = field(default="", repr=False)
    verify: str = field(default="", repr=False)

    @classmethod
    def environment(cls):
        return cls(*(os.getenv(f"LEADFLOW_WA_{key}", "").strip() for key in
                     ("PHONE_ID", "API_VERSION", "TOKEN", "APP_SECRET", "VERIFY_TOKEN")))

    @classmethod
    def read(cls):
        try:
            raw = vault().read_bytes()
        except FileNotFoundError:
            return cls.environment(), "environment"
        data = json.loads(_dpapi(raw, decrypt=True))
        if data == {}:
            return cls(), "off"
        config = cls(**data)
        if not config.configured:
            raise InstallationError("Dados inválidos no cofre.")
        return config, "windows"

    @classmethod
    def load(cls):
        try:
            return cls.read()[0]
        except (InstallationError, OSError, ValueError, TypeError, AttributeError):
            return cls()

    @property
    def configured(self):
        return bool(re.fullmatch(r"[0-9]{1,32}", self.phone_id) and re.fullmatch(r"v[0-9]{1,3}\.[0-9]{1,2}", self.version)
                    and all(value and value.isprintable() and value.isascii() and not any(c.isspace() for c in value)
                            for value in (self.token, self.secret, self.verify)))

    def persist(self):
        data = asdict(self) if self.configured else {}
        encrypted = _dpapi(json.dumps(data).encode(), decrypt=False)
        _atomic_write(vault(), encrypted)
        signals.clear()

    def record(self, event, **values):
        with lock:
            if self == self.load():
                signals[event] = datetime.now(timezone.utc).isoformat()
                signals.update(values)


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def graph(config, resource, subscribe=False, *, payload=None):
    url = f"https://graph.facebook.com/{config.version}/{resource}"
    headers = {"Authorization": f"Bearer {config.token}"}
    data = b"" if subscribe else None
    if payload is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(payload).encode()
    request = Request(url, headers=headers, data=data)
    try:
        with build_opener(NoRedirect).open(request, timeout=10) as response:
            result = json.loads(response.read(65536))
            if isinstance(result, dict):
                return result
    except HTTPError as error:
        error.close()
        if error.code in (401, 403):
            raise InstallationError("A Meta recusou o acesso. Confira a validade e as permissões do token.") from None
        if error.code == 429:
            raise InstallationError("Limite de consultas da Meta atingido. Tente mais tarde.") from None
        raise InstallationError(f"A Meta respondeu HTTP {error.code}. Confira o ID, a versão e o acesso do token à conta.") from None
    except (OSError, ValueError):
        raise InstallationError("Falha ao consultar a Meta. Confira a conexão e tente novamente.") from None
    raise InstallationError("A Meta retornou uma resposta inesperada.")


def verify_number(config):
    result = graph(config, f"{config.phone_id}?fields=id,display_phone_number,verified_name")
    if result.get("id") != config.phone_id or not result.get("display_phone_number"):
        raise InstallationError("A Meta não confirmou esse Phone Number ID.")
    config.record("checked", number=str(result["display_phone_number"])[:50],
                  name=str(result.get("verified_name") or "")[:120])
