"""Grounded conversational memory, independent of provider availability."""
import json
import re
from .agency_skills import normalize, profile

def read(db,number):
    row=db.execute("SELECT payload FROM local_briefs WHERE number=?",(number,)).fetchone()
    return json.loads(row[0]) if row else {}

def write(db,number,brief):
    db.execute("INSERT INTO local_briefs VALUES(?,?) ON CONFLICT(number) DO UPDATE SET payload=excluded.payload",
               (number,json.dumps(brief,ensure_ascii=False)))

def update(brief,body,*,expect_items=False):
    brief=dict(brief)
    read_diff=brief.get("differential")
    # Capture explicit business information, never arbitrary conversation as a service.
    match=re.search(r"(?i)\b(?:tenho|temos|somos|sou dono de|trabalho com|trabalhamos com|(?:eu\s+)?vendo|vendemos|(?:eu\s+)?faço|fabricamos)\s+(?:uma?\s+)?([^.!?;,]{3,100})",body)
    if match and not re.search(r"(?i)\b(dúvida|duvida|interesse|vontade|certeza)\b",match[1]) and not (brief.get("items") and re.search(r"(?i)\b(?:meu serviço|qualidade|artesanalmente|diferencial)\b",body)):
        brief["business"]=match[1].strip()
        products=re.search(r"(?i)\b(?:loja|comércio|fábrica)\s+de\s+(.+)",match[1])
        if not products and re.search(r"(?i)\b(?:vendo|vendemos|faço|fabricamos|trabalho com|trabalhamos com)\s+",match[0]):
            item=match[1].strip()
            if len(item)<=60 and not re.search(r"\d{5}|https|@",item):
                brief["items"]=[item]
                tail=body[match.end():].strip(" ,.;")
                if tail and len(tail)<=180 and re.search(r"(?i)fresc|entreg|personaliz|artesan|qualidade|selecionad",tail) and not re.search(r"(?i)https|@|\d{5}",tail):
                    brief["differential"]=tail[:1].upper()+tail[1:]
        if products and not brief.get("items"):
            brief["items"]=[products[1].strip()]
    name=re.search(r"(?i)\b(?:minha loja|minha empresa|nosso negócio|a empresa)\s+(?:se chama|chama-se)\s+([^.!?;,]{2,80})",body)
    if name:
        brief["name"]=name[1].strip()
    diff=re.search(r"(?i)\b(?:quero destacar|gostaria de destacar|nosso diferencial é|nosso diferencial e|diferencial:)\s+([^!?]{3,180})",body)
    if diff:
        brief["differential"]=diff[1].strip(" .")
    elif re.search(r"(?i)\b(?:meu serviço|meus produtos|minha produção|nossos produtos|nosso trabalho|tudo é feito)\b",body) and re.search(r"(?i)artesan|personaliz|qualidade|sob medida",body):
        brief["differential"]=body.strip(" .")[:180]
    explicit=re.fullmatch(r"(?i)\s*(?:serviços|servicos|produtos|oferecemos|vendemos|trabalhamos com)\s*:?\s+(.+)",body.strip())
    raw=explicit[1] if explicit else (body if "," in body and not match and not diff and brief.get("differential")==read_diff else "")
    if expect_items and not raw and not match and not diff and re.fullmatch(r"[\w &+()/-]{3,45}",body.strip(" .")):
        # Only short, concrete answers to a product/service question. Never
        # treat a greeting, decision, question, or generic praise as a service.
        if not re.search(r"\b(oi|ola|bom|boa|noite|tarde|dia|sim|claro|ok|pode|quero|custa|valor|preco|prazo|pagamento|interesse|fechar|comprar|site|previa|proposta|atendimento|cuidado|atencao|qualidade|obrigad[oa]|legal|gostei|perfeito|nao|como|isso|tudo|certo)\b",normalize(body)):
            raw=body
    items=list(dict.fromkeys(s.strip(" .") for s in raw.split(",") if s.strip()))
    if (1<=len(items)<=6 and len(", ".join(items))<=240
        and all(re.fullmatch(r"[\w &+()/-]{2,60}",v) for v in items)
        and not re.search(r"\b(nao|duvida|como|quero|obrigad[oa]|entendi|posso|gostei|tenho|nosso|minha|porque|qual|quais)\b|\d{5}|https",normalize(raw))):
        brief["items"]=items
    return brief

def business_label(brief,fallback):
    business=brief.get("business","")
    return brief.get("name") or (business[:1].upper()+business[1:] if business else fallback)

def category(brief, fallback=""):
    return profile(" ".join([brief.get("business",""), brief.get("known_segment",""), brief.get("name",""), " ".join(brief.get("items",[])), fallback]))

def purchase_intent(body):
    t=normalize(body)
    # Reject negation, conditional and price-only questions; a clear declaration may
    # contain a follow-up question about payment, including in a voice transcript.
    if re.search(r"\b(nao|talvez|se|pensar|depois|ainda|caro|desconto|parcelar|poderia)\b",t):
        return False
    if re.search(r"\b(?:quero|vou|decidi|vamos|aceito)\s+(?:mesmo\s+)?(?:fechar|comprar\s+(?:o\s+)?(?:servico|site|pagina)|contratar(?:\s+(?:o\s+)?(?:servico|site|pagina))?|aceitar|o site|a proposta)\b",t):
        return not (t.rstrip().endswith("?") and not re.search(r"[.!]\s*\w",t))
    return bool(re.fullmatch(r"\s*(?:fechado|aceito(?: o site| a proposta)?)(?: por)?(?:\s+r\$\s*99(?:,00)?)?[.! ]*",t))
