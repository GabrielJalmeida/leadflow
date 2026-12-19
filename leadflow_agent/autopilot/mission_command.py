"""Interpret a mission draft, never execute it. The user confirms the form."""
import json
import re
import unicodedata
from pydantic import BaseModel, ConfigDict, Field
from ..http import JsonHttpClient
from ..config import Settings
from .agency_skills import DIRECTION

UF = set("AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split())
SEGMENTS = r"oficinas? mec[aâ]nicas?|auto\s?el[eé]tricas?|sal[õo]es de beleza|cl[ií]nicas? de est[eé]tica|pet\s?shops?|lojas? de roupas?|confeitarias?|barbearias?|marcenarias?|restaurantes?|padarias?|academias?|chaveiros?|floriculturas?|fot[oó]grafos?|dentistas?|pizzarias?|imobili[aá]rias?"

class Draft(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    segment: str = Field(default="", max_length=120)
    city: str = Field(default="", max_length=120)
    state: str = Field(default="", max_length=2)
    target: int = Field(default=10, ge=1, le=100)
    instagram: bool = False
    no_site: bool = True

class Command(BaseModel):
    message: str = Field(min_length=1, max_length=1000)
    draft: Draft = Field(default_factory=Draft)

def local(message, draft):
    result = draft.model_dump()
    text = " ".join(message.split()).strip(" .")
    norm = unicodedata.normalize("NFKD", text.casefold()).encode("ascii","ignore").decode()
    if "instagram" in norm:
        result["instagram"] = not bool(re.search(r"(?:sem|nao prioriz\w*) instagram", norm))
    if "sem site" in norm or "sem website" in norm:
        result["no_site"] = True
    text = re.sub(r",\s*([A-Za-z]{2})(?=\s*(?:[,;]|$))", lambda m: " "+m[1] if m[1].upper() in UF else m[0], text)
    main = re.split(r"[,;]|\s+(?:prioriz\w*|com whatsapp|sem (?:web)?site)\b", text, maxsplit=1, flags=re.I)[0].strip()
    main = re.sub(r"^(?:(?:quero|preciso|por favor)\s+)*(?:buscar|busque|procurar|procure|prospectar|prospecte|encontre|achar|ache|localize)?\s*", "", main, flags=re.I)
    count = re.match(r"^(\d{1,3})\s+(?:leads? (?:de |do |da )?)?", main, re.I)
    if count:
        n=int(count[1])
        if not 1 <= n <= 100:
            return result, False
        result["target"]=n
        main=main[count.end():]
    uf = re.search(r"(?:[/\s-]+)([A-Za-z]{2})$",main)
    if uf and uf[1].upper() in UF:
        result["state"]=uf[1].upper()
        main=main[:uf.start()].strip()
    pair = re.match(r"^(.+?)\s+em\s+(.+)$",main,re.I)
    if not pair:
        pair = re.match(r"^("+SEGMENTS+r")\s+(.+)$",main,re.I)
    if pair:
        result.update(segment=pair[1].strip(),city=pair[2].strip())
        return result, True
    city = re.match(r"^(?:cidade|em|para)\s*[: ]\s*(.+)$",main,re.I)
    segment = re.match(r"^(?:segmento|ramo)\s*[: ]\s*(.+)$",main,re.I)
    if city: result["city"]=city[1].strip()
    if segment: result["segment"]=segment[1].strip()
    if not pair and re.fullmatch(r"\d{1,3}",main) and 1<=int(main)<=100:
        result["target"]=int(main)
    return result, bool(city or segment or count or uf)

def interpret(command, settings=None):
    settings = settings or Settings.load()
    parsed, recognized = local(command.message, command.draft)
    source = "local"
    # Deterministic recognition handles ordinary commands, even offline.
    # Broader phrasing and follow-up requests are interpreted by Gemini.
    if settings.gemini_api_key and re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,100}", settings.gemini_model):
        try:
            schema={"type":"OBJECT","properties":{
                "segment":{"type":"STRING"},"city":{"type":"STRING"},"state":{"type":"STRING"},
                "target":{"type":"INTEGER"},"instagram":{"type":"BOOLEAN"},"no_site":{"type":"BOOLEAN"}},
                "required":list(Draft.model_fields)}
            raw=JsonHttpClient(timeout=12).post_json(
                f"https://generativelanguage.googleapis.com/v1beta/models/{settings.gemini_model}:generateContent",
                headers={"x-goog-api-key":settings.gemini_api_key},
                payload={"systemInstruction":{"parts":[{"text":DIRECTION+" Interprete o comando em português e atualize somente os campos explicitamente solicitados de uma pesquisa comercial. Mantenha campos anteriores quando não alterados. UF brasileira de duas letras; não invente cidade ou segmento. Campos desconhecidos ficam vazios. Não execute nenhuma ação. Quantidade de 1 a 100; no_site e instagram são prioridades."}]},
                "contents":[{"role":"user","parts":[{"text":json.dumps({"comando":command.message,"formulario":parsed},ensure_ascii=False)}]}],
                "generationConfig":{"temperature":0,"responseMimeType":"application/json","responseSchema":schema}})
            candidate=raw["candidates"][0]
            if candidate.get("finishReason")!="STOP": raise ValueError()
            result=Draft.model_validate_json(candidate["content"]["parts"][0]["text"])
            if result.state and result.state.upper() not in UF: raise ValueError()
            parsed=result.model_dump()
            parsed["state"]=result.state.upper()
            source="gemini"
        except Exception:
            pass
    try:
        result=Draft.model_validate(parsed)
    except ValueError:
        result=command.draft
        recognized=False
    missing=[label for key,label in (("segment","segmento"),("city","cidade")) if not getattr(result,key)]
    if missing:
        reply="Informe "+ " e ".join(missing)+"."
    elif source=="local" and not recognized:
        reply="Não identifiquei uma alteração clara. Diga, por exemplo, “Buscar 10 oficinas mecânicas em Fortaleza CE”."
    else:
        reply=f"Meta: {result.target} empresas de {result.segment} em {result.city} {result.state}. Confira os campos e inicie quando estiver pronto."
    return {"draft":result.model_dump(),"reply":reply,"source":source}
