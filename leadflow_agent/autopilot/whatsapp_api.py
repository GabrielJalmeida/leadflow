"""Local WhatsApp settings and the authenticated public callback."""
import hashlib
import hmac
import json
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, ConfigDict, Field, SecretStr
from starlette.concurrency import run_in_threadpool

from ..local_installation import InstallationError, dpapi_available
from .wa_connection import graph, lock, signals, verify_number
from .api import access
from .wa_tunnel import tunnel
from . import wa_agent
from ..config import Settings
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


class Connection(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    phone_id: str = Field(pattern=r"^[0-9]{1,32}$")
    version: str = Field(pattern=r"^v[0-9]{1,3}\.[0-9]{1,2}$")
    token: SecretStr = Field(max_length=8192)
    secret: SecretStr = Field(max_length=512)
    verify: SecretStr = Field(max_length=512)


@local.get("/connection")
def connection():
    with lock:
        try:
            config, source = WhatsAppConfig.read()
        except (InstallationError, OSError, ValueError, TypeError, AttributeError):
            config, source = WhatsAppConfig(), "error"
        return {"source": source, "configured": config.configured, "windows": dpapi_available(),
                "phone_id": config.phone_id, "version": config.version,
                "signals": dict(signals) if config.configured else {}}


def replace_connection(config):
    if not dpapi_available():
        raise HTTPException(409, "O cofre requer Windows. Em outros sistemas use as variáveis LEADFLOW_WA_.")
    try:
        current = WhatsAppConfig.load()
        if current.configured and current.phone_id == config.phone_id:
            config.persist()
            return
        with access() as tasks:
            with tasks.transaction():
                tasks.conn.execute("UPDATE whatsapp_preferences SET enabled=0")
                tasks.conn.execute("UPDATE whatsapp_outbox SET state='cancelled', flyer=NULL WHERE state='queued'")
        config.persist()
    except (InstallationError, OSError):
        raise HTTPException(409, "Falha ao gravar no cofre do Windows. Confira as permissões e o atendimento.") from None


@local.put("/connection")
def save_connection(body: Connection):
    with lock:
        previous = WhatsAppConfig.load()
        same = previous.configured and previous.phone_id == body.phone_id
        values = [getattr(body, key).get_secret_value().strip() or (getattr(previous, key) if same else "")
                  for key in ("token", "secret", "verify")]
        config = WhatsAppConfig(body.phone_id, body.version, *values)
        if not config.configured:
            raise HTTPException(422, "Preencha os três segredos sem espaços. Ao trocar o número, informe todos novamente.")
        replace_connection(config)
        return connection()


@local.delete("/connection")
def disconnect():
    tunnel.stop()
    with lock:
        replace_connection(WhatsAppConfig())
        return connection()


@local.post("/connection/check")
def check_connection():
    config = WhatsAppConfig.load()
    if not config.configured:
        raise HTTPException(409, "Salve os dados da conexão primeiro.")
    with lock:
        for key in ("checked", "number", "name"):
            signals.pop(key, None)
    try:
        verify_number(config)
    except InstallationError as error:
        raise HTTPException(409, str(error)) from None
    return connection()


@local.post("/connection/subscribe")
def subscribe(waba: str = Query(pattern=r"^[0-9]{1,32}$")):
    config = WhatsAppConfig.load()
    if not config.configured:
        raise HTTPException(409, "Salve os dados da conexão primeiro.")
    try:
        phones = graph(config, f"{waba}/phone_numbers?fields=id&limit=100")
        if not any(phone.get("id") == config.phone_id for phone in dict_items(phones.get("data"))):
            raise HTTPException(409, "Número ausente na lista da conta. Confira o ID da conta do WhatsApp Business.")
        if graph(config, f"{waba}/subscribed_apps", subscribe=True).get("success") is not True:
            raise HTTPException(409, "A Meta não confirmou a assinatura.")
    except InstallationError as error:
        raise HTTPException(409, str(error)) from None
    config.record("subscribed")
    return connection()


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
    config.record("challenge")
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
            items = list(messages(payload, config))
            WhatsAppStore(tasks, config).receive(items)
        if items:
            config.record("incoming")
    await run_in_threadpool(save)
    return {"ok": True}


@local.get("/tunnel")
def tunnel_status():
    return tunnel.status()


@local.post("/tunnel")
def start_tunnel():
    if tunnel.status()["running"]:
        return tunnel.status()
    if not WhatsAppConfig.load().configured:
        raise HTTPException(409, "Salve as credenciais antes de iniciar o túnel.")
    with lock:
        signals.pop("challenge", None)
        signals.pop("incoming", None)
        signals.pop("subscribed", None)
    return tunnel.start(challenge, receive)


@local.delete("/tunnel")
def stop_tunnel():
    tunnel.stop()
    return tunnel.status()


class AgentOptions(BaseModel):
    ai: bool
    instructions: str = Field(default="", max_length=1200)
    limit: int = Field(ge=1, le=100)


@local.get("/agent")
def agent():
    with access() as tasks:
        return {**wa_agent.preferences(tasks.conn), **wa_agent.usage(tasks),
                "available": bool(Settings.load().gemini_api_key)}


@local.put("/agent")
def save_agent(body: AgentOptions):
    if body.ai and not Settings.load().gemini_api_key:
        raise HTTPException(409, "Cadastre a chave Gemini em Instalação e backup.")
    with access() as tasks:
        with tasks.transaction():
            if wa_agent.preferences(tasks.conn) != body.model_dump():
                wa_agent.write_value(tasks.conn, "agent", body.model_dump())
                tasks.conn.execute("UPDATE whatsapp_outbox SET state='cancelled' WHERE kind='reply' AND state='queued'")
                tasks.conn.execute("UPDATE whatsapp_threads SET paused=1,notice='Revisar conversa' WHERE notice='Analisando mensagem'")
    return agent()


@local.get("/inbox")
def inbox():
    config = WhatsAppConfig.load()
    with access() as tasks:
        rows = tasks.conn.execute(
            "SELECT t.lead_key,l.name,t.paused,t.notice,o.updated_at,o.payment_state,o.contact_state "
            "FROM whatsapp_threads t JOIN leads l USING(lead_key) JOIN commercial_orders o USING(lead_key) "
            "WHERE t.phone_id=? AND o.contact_state NOT IN ('declined','opted_out') "
            "AND l.lifecycle_status NOT IN ('ignored','hidden','lost','won') ORDER BY t.paused DESC,o.updated_at DESC",
            (config.phone_id,))
        items = []
        for row in rows:
            last = tasks.conn.execute("SELECT kind,payload_json FROM commercial_order_events "
                                      "WHERE lead_key=? AND kind IN ('reply','outgoing') ORDER BY id DESC LIMIT 1",
                                      (row["lead_key"],)).fetchone()
            preview = ""
            if last:
                data = json.loads(last["payload_json"])
                preview = ("Cliente · " if last["kind"] == "reply" else "Enviado · ") + str(data.get("text") or data.get("note") or "")[:160]
            items.append({**dict(row), "preview": preview})
        return {"items": items}


@local.get("/inbox/{key}")
def inbox_lead(key: str):
    with access() as tasks:
        store = WhatsAppStore(tasks, WhatsAppConfig.load())
        if not store.status(key)["bound"]:
            raise HTTPException(404, "Conversa não vinculada a este número.")
        return store.operations._lead(key)



from . import wa_installer as installer


@local.post('/connection/discover')
def discover_numbers(body: installer.Credentials):
    return installer.discover(body)


@local.post('/connection/prepare')
def prepare_installation(body: installer.Selection):
    installer.prepare(body,replace_connection)
    return connection()


@local.post('/connection/route')
def install_callback(body: installer.Route):
    return installer.route(body)


@local.post('/connection/diagnose')
def diagnose_installation(body: installer.Problem):
    return installer.diagnose(body)


router.include_router(local)
