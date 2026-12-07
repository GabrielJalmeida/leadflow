"""Local WhatsApp settings and the authenticated public callback."""
import hashlib
import hmac
import json
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from starlette.concurrency import run_in_threadpool

from .api import access
from .whatsapp import IMAGE_LIMIT, WhatsAppConfig, WhatsAppStore

router = APIRouter()


def local_request(request: Request):
    if request.headers.get("sec-fetch-site") == "cross-site":
        raise HTTPException(403, "Origem não permitida.")
    if request.method in {"POST", "PUT", "DELETE"}:
        media_type = request.headers.get("content-type", "").split(";", 1)[0]
        allowed = {"image/png", "image/jpeg"} if request.method == "PUT" and request.url.path.endswith("/flyer") else {"application/json"}
        if media_type not in allowed:
            raise HTTPException(415, "Formato de requisição não permitido.")


local = APIRouter(prefix="/api/v1/whatsapp", dependencies=[Depends(local_request)])


class Preferences(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    enabled: bool
    offer: str = Field(max_length=1500)
    template_name: str = Field(default="", pattern=r"^(?:[a-z0-9_]{1,128})?$")
    template_language: str = Field(default="pt_BR", pattern=r"^[a-z]{2,3}(_[A-Z]{2})?$")


class Pause(BaseModel):
    paused: bool


class FlyerApproval(BaseModel):
    authorized: Literal[True]


async def body_up_to(request, limit):
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > limit:
            raise HTTPException(413, "Arquivo ou requisição acima do tamanho permitido.")
        data.extend(chunk)
    return bytes(data)


@local.get("/settings")
def settings():
    with access() as tasks:
        return WhatsAppStore(tasks, WhatsAppConfig.load()).settings()


@local.put("/settings")
def save_settings(body: Preferences):
    with access() as tasks:
        return WhatsAppStore(tasks, WhatsAppConfig.load()).save_settings(**body.model_dump())


@local.get("/flyer")
def get_flyer():
    with access() as tasks:
        row = WhatsAppStore(tasks, WhatsAppConfig.load()).flyer()
        if not row["flyer"]:
            raise HTTPException(404, "Nenhum panfleto cadastrado.")
        return Response(row["flyer"], media_type=row["flyer_type"],
                        headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"})


@local.put("/flyer")
async def put_flyer(request: Request):
    data = await body_up_to(request, IMAGE_LIMIT)
    mime = request.headers["content-type"].split(";", 1)[0]
    png = data.startswith(b"\x89PNG\r\n\x1a\n") and data.endswith(b"IEND\xaeB\x60\x82")
    jpeg = data.startswith(b"\xff\xd8\xff") and data.endswith(b"\xff\xd9")
    if not ((mime == "image/png" and png) or (mime == "image/jpeg" and jpeg)):
        raise HTTPException(422, "Selecione uma imagem PNG ou JPEG válida.")
    def save():
        with access() as tasks:
            WhatsAppStore(tasks, WhatsAppConfig.load()).save_flyer(data, mime)
    await run_in_threadpool(save)
    return {"ok": True}


@local.delete("/flyer")
def delete_flyer():
    with access() as tasks:
        WhatsAppStore(tasks, WhatsAppConfig.load()).save_flyer(None, None)
        return {"ok": True}


@local.get("/leads/{key}")
def lead_status(key: str):
    with access() as tasks:
        return WhatsAppStore(tasks, WhatsAppConfig.load()).status(key)


@local.post("/leads/{key}/pause")
def pause(key: str, body: Pause):
    with access() as tasks:
        return WhatsAppStore(tasks, WhatsAppConfig.load()).toggle(key, body.paused)


@local.post("/leads/{key}/flyer")
def send_flyer(key: str, body: FlyerApproval):
    with access() as tasks:
        return WhatsAppStore(tasks, WhatsAppConfig.load()).queue_flyer(key)


@router.get("/webhooks/whatsapp", include_in_schema=False)
def challenge(request: Request):
    config = WhatsAppConfig.load()
    params = request.query_params
    value = params.get("hub.challenge", "")
    if not config.configured or params.get("hub.mode") != "subscribe" or not value.isascii() or not value.isdigit() or len(value) > 80:
        raise HTTPException(403, "Verificação recusada.")
    if not hmac.compare_digest(params.get("hub.verify_token", "").encode(), config.verify.encode()):
        raise HTTPException(403, "Verificação recusada.")
    return Response(value, media_type="text/plain")


def messages(payload, config):
    if not isinstance(payload, dict) or payload.get("object") != "whatsapp_business_account":
        return
    for entry in dict_items(payload.get("entry")):
        for change in dict_items(entry.get("changes")):
            value = change.get("value")
            if change.get("field") != "messages" or not isinstance(value, dict):
                continue
            metadata = value.get("metadata")
            if not isinstance(metadata, dict) or metadata.get("phone_number_id") != config.phone_id:
                continue
            for msg in dict_items(value.get("messages")):
                phone, timestamp, identifier = (str(msg.get(field, "")) for field in ("from", "timestamp", "id"))
                text = msg.get("text")
                if not (phone.isascii() and phone.isdigit() and 8 <= len(phone) <= 15 and timestamp.isascii()
                        and timestamp.isdigit() and len(timestamp) <= 12 and 1 <= len(identifier) <= 255):
                    continue
                message = text.get("body") if isinstance(text, dict) else None
                if not isinstance(message, str) or not message.strip():
                    message = "Mensagem com mídia ou tipo não suportado. Consulte a conversa no WhatsApp."
                yield phone, identifier, message.strip()[:4000], int(timestamp)


def dict_items(value):
    return (item for item in value if isinstance(item, dict)) if isinstance(value, list) else ()


@router.post("/webhooks/whatsapp", include_in_schema=False)
async def receive(request: Request):
    config = WhatsAppConfig.load()
    if not config.configured:
        raise HTTPException(503, "Integração indisponível.")
    data = await body_up_to(request, 1024 * 1024)
    expected = b"sha256=" + hmac.new(config.secret.encode(), data, hashlib.sha256).hexdigest().encode()
    if not hmac.compare_digest(request.headers.get("x-hub-signature-256", "").encode(), expected):
        raise HTTPException(403, "Assinatura inválida.")
    try:
        payload = json.loads(data)
    except (ValueError, RecursionError):
        raise HTTPException(400, "Evento inválido.") from None
    def save():
        with access() as tasks:
            WhatsAppStore(tasks, config).receive(messages(payload, config))
    await run_in_threadpool(save)
    return {"ok": True}


router.include_router(local)
