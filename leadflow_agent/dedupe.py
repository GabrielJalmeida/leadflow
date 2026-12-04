from __future__ import annotations

import re
import unicodedata
from collections import defaultdict
from collections.abc import Iterable
from urllib.parse import urlparse

from .models import Lead, WebsiteStatus
from .validation import is_digital_contact_phone


def normalize_text(value: str | None) -> str:
    if not value:
        return ""
    value = unicodedata.normalize("NFKD", value)
    value = "".join(ch for ch in value if not unicodedata.combining(ch))
    value = value.casefold()
    value = re.sub(r"[^a-z0-9]+", " ", value)
    return " ".join(value.split())


def normalize_phone(value: str | None) -> str:
    return re.sub(r"\D+", "", value or "")


def _website_domain(value: str | None) -> str:
    if not value:
        return ""
    try:
        parsed = urlparse(value if "://" in value else f"https://{value}")
    except ValueError:
        return ""
    host = parsed.netloc.casefold().split(":", 1)[0]
    return host[4:] if host.startswith("www.") else host


def _instagram_identity(socials: list[str]) -> str:
    reserved = {"p", "reel", "reels", "stories", "explore", "accounts", "direct", "tv"}
    for value in socials:
        try:
            parsed = urlparse(value)
        except ValueError:
            continue
        host = parsed.netloc.casefold().split(":", 1)[0]
        if host not in {"instagram.com", "www.instagram.com"}:
            continue
        parts = [part for part in parsed.path.split("/") if part]
        if parts and parts[0].casefold() not in reserved:
            return parts[0].casefold()
    return ""


def _same_local_identity(a: Lead, b: Lead) -> bool:
    return (
        normalize_text(a.name) == normalize_text(b.name)
        and normalize_text(a.city) == normalize_text(b.city)
        and normalize_text(a.state) == normalize_text(b.state)
    )


def lead_key(lead: Lead) -> str:
    domain = _website_domain(lead.website)
    if domain:
        return f"domain:{domain}"
    instagram = _instagram_identity(lead.socials)
    if instagram:
        return f"instagram:{instagram}"
    provider_id = (lead.provider_id or "").strip()
    if provider_id:
        return f"provider:{lead.source_provider}:{provider_id}"
    if is_digital_contact_phone(lead.phone, country=lead.country):
        phone = normalize_phone(lead.phone)
        if len(phone) >= 8:
            return f"mobile:{phone}"
    return f"name:{normalize_text(lead.name)}|{normalize_text(lead.city)}|{normalize_text(lead.state)}"


def _provider_identity(lead: Lead) -> tuple[str, str]:
    return lead.source_provider, (lead.provider_id or "").strip()


def _mobile_identity(lead: Lead) -> str:
    if not is_digital_contact_phone(lead.phone, country=lead.country):
        return ""
    digits = normalize_phone(lead.phone)
    if lead.country.casefold() in {"brazil", "br", "brasil"} and len(digits) == 13 and digits.startswith("55"):
        return digits[2:]
    return digits


def _signals(lead: Lead) -> dict[str, str]:
    provider, provider_id = _provider_identity(lead)
    return {
        "provider": f"{provider}:{provider_id}" if provider and provider_id else "",
        "domain": _website_domain(lead.website),
        "instagram": _instagram_identity(lead.socials),
        "mobile": _mobile_identity(lead),
        "name": normalize_text(lead.name),
    }


def _same_business(current: Lead, incoming: Lead, existing: dict[str, str], new: dict[str, str]) -> bool:
    for field in ("country", "city", "state"):
        before, after = (normalize_text(getattr(lead, field)) for lead in (current, incoming))
        if field == "country":
            before = "brazil" if before in {"brasil", "br"} else before
            after = "brazil" if after in {"brasil", "br"} else after
        if before and after and before != after:
            return False

    if existing["provider"] and existing["provider"] == new["provider"]:
        return True
    current_provider, current_id = _provider_identity(current)
    incoming_provider, incoming_id = _provider_identity(incoming)
    if current_provider and current_provider == incoming_provider and current_id and incoming_id and current_id != incoming_id:
        return False

    current_address = normalize_text(current.address)
    incoming_address = normalize_text(incoming.address)
    if current_address and incoming_address and current_address != incoming_address:
        return False
    if existing["mobile"] and new["mobile"]:
        if existing["mobile"] != new["mobile"]:
            return False
        # A shared switchboard or contact may serve more than one business.
        return existing["name"] == new["name"] or (
            bool(current_address) and current_address == incoming_address
        )

    if not (current.city and incoming.city and _same_local_identity(current, incoming)):
        return False
    if any(existing[field] and new[field] and existing[field] != new[field] for field in ("domain", "instagram")):
        return False
    return bool(new["name"])


class LeadIdentityIndex:
    def __init__(self, leads: Iterable[tuple[str, Lead]] = ()):
        self._records: dict[str, tuple[Lead, dict[str, str]]] = {}
        self._by_signal: dict[tuple[str, str], set[str]] = defaultdict(set)
        for key, lead in leads:
            self.put(key, lead)

    def put(self, key: str, lead: Lead) -> None:
        if key in self._records:
            for signal in self._records[key][1].items():
                if signal[1]:
                    self._by_signal[signal].discard(key)
        signals = _signals(lead)
        self._records[key] = (lead, signals)
        for signal in signals.items():
            if signal[1]:
                self._by_signal[signal].add(key)

    def match(self, lead: Lead) -> str | None:
        signals = _signals(lead)
        candidates: set[str] = set()
        for signal in signals.items():
            if signal[1]:
                candidates.update(self._by_signal.get(signal, ()))
        matches = []
        provider_matches = []
        for key in candidates:
            current, current_signals = self._records[key]
            if _same_business(current, lead, current_signals, signals):
                matches.append(key)
                if signals["provider"] and signals["provider"] == current_signals["provider"]:
                    provider_matches.append(key)
        hits = provider_matches or matches
        return hits[0] if len(hits) == 1 else None


def find_duplicate_key(existing: dict[str, Lead], incoming: Lead) -> str | None:
    return LeadIdentityIndex(existing.items()).match(incoming)


def merge_leads(current: Lead, incoming: Lead) -> Lead:
    for attr in (
        "address", "email", "website", "rating", "review_count",
        "latitude", "longitude", "provider_url",
    ):
        if getattr(current, attr) in (None, "") and getattr(incoming, attr) not in (None, ""):
            setattr(current, attr, getattr(incoming, attr))

    if not current.provider_id and incoming.provider_id and (
        not current.source_provider or current.source_provider == incoming.source_provider
    ):
        current.source_provider = incoming.source_provider
        current.provider_id = incoming.provider_id

    if incoming.phone:
        current_is_digital = is_digital_contact_phone(current.phone, country=current.country)
        incoming_is_digital = is_digital_contact_phone(incoming.phone, country=incoming.country)
        if not current.phone or (incoming_is_digital and not current_is_digital):
            current.phone = incoming.phone

    if current.website:
        current.website_status = WebsiteStatus.PRESENT
    elif current.website_status == WebsiteStatus.UNKNOWN and incoming.website_status != WebsiteStatus.UNKNOWN:
        current.website_status = incoming.website_status

    current.discovery_confidence = max(current.discovery_confidence, incoming.discovery_confidence)
    for field_name, confidence in incoming.field_confidence.items():
        current.field_confidence[field_name] = max(current.field_confidence.get(field_name, 0.0), confidence)

    current.socials = list(dict.fromkeys([*current.socials, *incoming.socials]))
    current.categories = list(dict.fromkeys([*current.categories, *incoming.categories]))
    current.evidence.extend(incoming.evidence)
    if incoming.discovered_query and incoming.discovered_query not in current.discovered_query.split(" | "):
        current.discovered_query = " | ".join(filter(None, [current.discovered_query, incoming.discovered_query]))
    return current
