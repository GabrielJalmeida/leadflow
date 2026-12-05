"""Narrow model contract: a model chooses an angle, never executes a tool."""
from __future__ import annotations

from dataclasses import dataclass
import hashlib
import json
from pathlib import Path
import re
from typing import Protocol

from ..http import HTTPError, JsonHttpClient

PROMPT_VERSION = "outreach-v1"
CATALOG = {"currency": "BRL", "creation_minor": 9900, "monthly_minor": 4900}
ANGLES = ("introduce_landing_page", "explore_interest", "improve_existing_presence")
STYLES = ("direct", "friendly")
SKILL = Path(__file__).with_name("SKILL.md").read_text(encoding="utf-8")
SKILL_HASH = hashlib.sha256(SKILL.encode()).hexdigest()


class ModelFailure(Exception):
    def __init__(self, code: str, retryable: bool = False):
        super().__init__(code)
        self.code, self.retryable = code, retryable


@dataclass(frozen=True)
class ModelResult:
    content: dict
    input_tokens: int | None = None
    output_tokens: int | None = None
    total_tokens: int | None = None


class Gateway(Protocol):
    def generate(self, facts: dict, model: str) -> ModelResult: ...


def allowed_angles(facts: dict) -> list[str]:
    return list(ANGLES if facts["website_status"] == "present" else ANGLES[:2])


class SimulationGateway:
    def generate(self, facts: dict, model: str) -> ModelResult:
        angle = "improve_existing_presence" if facts["website_status"] == "present" else "explore_interest"
        return ModelResult({"angle": angle, "message_style": "friendly", "evidence_ids": []})


class GeminiGateway:
    def __init__(self, key: str, http: JsonHttpClient | None = None):
        self.key = key
        self.http = http or JsonHttpClient(timeout=30)

    def generate(self, facts: dict, model: str) -> ModelResult:
        if not self.key:
            raise ModelFailure("missing_key")
        if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,100}", model):
            raise ModelFailure("invalid_model")
        # No name, phone, email, URLs, free-form evidence or review notes leave the machine.
        data = {"website_status": facts["website_status"], "identity_status": facts["identity_status"],
                "opportunity_type": facts["opportunity_type"], "evidence": facts["evidence"],
                "allowed_angles": allowed_angles(facts), "catalog": CATALOG}
        schema = {"type": "OBJECT", "properties": {
            "angle": {"type": "STRING", "enum": allowed_angles(facts)},
            "message_style": {"type": "STRING", "enum": list(STYLES)},
            "evidence_ids": {"type": "ARRAY", "items": {"type": "STRING"}, "maxItems": 12}},
            "required": ["angle", "message_style", "evidence_ids"]}
        try:
            raw = self.http.post_json(
                f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                headers={"x-goog-api-key": self.key},
                payload={"systemInstruction": {"parts": [{"text": SKILL}]},
                         "contents": [{"role": "user", "parts": [{"text": json.dumps(data, ensure_ascii=False)}]}],
                         "generationConfig": {"temperature": 0.2, "maxOutputTokens": 512,
                                              "responseMimeType": "application/json", "responseSchema": schema}})
        except HTTPError as exc:
            if exc.status_code is None:
                raise ModelFailure("network", True) from None
            if exc.status_code in (401, 403):
                raise ModelFailure("provider_auth") from None
            if exc.status_code in (400, 404):
                raise ModelFailure("invalid_model_or_request") from None
            if exc.status_code == 429:
                raise ModelFailure("provider_rate_limit", True) from None
            raise ModelFailure("provider_unavailable", exc.status_code is None or exc.status_code == 408 or exc.status_code >= 500) from None
        except (OSError, TimeoutError):
            raise ModelFailure("network", True) from None
        try:
            candidate = raw["candidates"][0]
            if candidate.get("finishReason") not in (None, "STOP"):
                raise ValueError
            result = json.loads("".join(p["text"] for p in candidate["content"]["parts"]))
            usage = raw.get("usageMetadata") or {}
            def count(key):
                value = usage.get(key)
                return value if type(value) is int and value >= 0 else None
            return ModelResult(result, count("promptTokenCount"), count("candidatesTokenCount"), count("totalTokenCount"))
        except (KeyError, IndexError, TypeError, ValueError, AttributeError):
            raise ModelFailure("invalid_output") from None


def render(facts: dict, result: ModelResult) -> dict:
    output = result.content
    if not isinstance(output, dict) or set(output) != {"angle", "message_style", "evidence_ids"}:
        raise ModelFailure("invalid_output")
    angle, style, ids = output["angle"], output["message_style"], output["evidence_ids"]
    if angle not in allowed_angles(facts) or style not in STYLES or not isinstance(ids, list):
        raise ModelFailure("invalid_output")
    known = {e["id"] for e in facts["evidence"]}
    if len(ids) > 12 or any(not isinstance(i, str) or i not in known for i in ids) or len(set(ids)) != len(ids):
        raise ModelFailure("invalid_output")
    intro = "Olá! Tudo bem?" if style == "friendly" else "Olá!"
    pitch = {
        "introduce_landing_page": "Trabalho com criação de páginas comerciais personalizadas.",
        "explore_interest": "Trabalho com criação de páginas comerciais e gostaria de saber se isso faria sentido para o seu negócio.",
        "improve_existing_presence": "Trabalho com páginas comerciais que complementam a presença digital de empresas.",
    }[angle]
    # Offer is deterministic; no claims about the lead or unapproved hosting/terms.
    price = f"R$ {CATALOG['creation_minor']//100} pela criação e R$ {CATALOG['monthly_minor']//100}/mês"
    return {"message": f"{intro} {pitch} Minha oferta inicial é de {price}. Posso explicar a proposta sem compromisso?",
            "angle": angle, "style": style, "evidence_ids": ids, "catalog": dict(CATALOG)}
