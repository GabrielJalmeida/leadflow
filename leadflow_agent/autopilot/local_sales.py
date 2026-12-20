"""Private previews and explicit sales handoff, independent from publication."""

import re
import time
import unicodedata

from .conversation import classify
from .managed_sites import prepare, site_form
from .site_delivery import page
from .store import stamp, TaskConflict
from .production_files import InvalidArtifact
from . import sales_brief, attention
from .agency_skills import owner_requested

CLOSE = "Quero fechar por R$ 99"
ASK = "Me conte quais produtos ou serviços você oferece, para eu montar uma prévia com a cara do seu negócio."
CAPTION = "Preparei uma prévia de como o site pode ficar. Dá uma olhada! Se quiser, me conte o que mudaria. Se gostar, podemos seguir com a criação por R$ 99."
FOLLOW_INFO = "Se quiser, posso continuar a preparar a ideia para seu negócio. Ficou alguma dúvida? Para encerrar, diga PARE."
FOLLOW = "Conseguiu ver a prévia? Se quiser, posso ajustar algo ou tirar uma dúvida. Para encerrar, diga PARE."


def plain(s):
    return " ".join(
        "".join(
            c
            for c in unicodedata.normalize("NFD", s.casefold())
            if not unicodedata.combining(c)
        ).split()
    ).strip(" !.")


def preview_form(q, job):
    if job["kind"] != "preview":
        return None
    services = q.db.execute(
        "SELECT services FROM local_sales WHERE number=?", (job["number"],)
    ).fetchone()[0]
    key = job["lead_key"]
    brief = sales_brief.read(q.db, job["number"])
    lead = q.tasks.leads.get_lead(key) if key else None
    name = lead["name"].strip() if lead else sales_brief.business_label(brief,"Empresa de teste LeadFlow")
    if name == "Contato recebido pelo WhatsApp":
        name = sales_brief.business_label(brief,"Seu negócio")
    form = site_form(name, key or "test-leadflow", job["number"], services.replace(",", "\n"), brief=brief)
    return name, form

def preview(q, job, *, hosted=False):
    result=preview_form(q,job)
    return page(*result,demo=hosted) if result else None


def handoff(q, chat, body, mid, services):
    db, key, number = q.db, chat["lead_key"], chat["number"]
    if not key:
        db.execute("UPDATE local_messages SET state='cancelled' WHERE number=? AND state IN ('queued','sending') AND kind IN ('preview','preview_link','follow')",(number,))
        db.execute("UPDATE local_sales SET phase='closed',reason='Teste concluído — nenhuma compra realizada',closed_at=unixepoch() WHERE number=?", (number,))
        q.put(number,"reply","TESTE CONCLUÍDO: aceite reconhecido. Em uma venda real, a equipe receberia o fechamento. Nenhuma cobrança ou contratação foi realizada.")
        return
    job = None
    reason = "Cliente demonstrou aceite da criação por R$ 99"
    if db.execute("SELECT 1 FROM local_voice WHERE provider_id=? AND state='transcribed'",(mid,)).fetchone():
        reason += " · intenção em áudio; confirme o original antes do pagamento"
    db.execute("SAVEPOINT private_draft")
    try:
        job = prepare(q.tasks, key, number, services, mid, private=True, brief=sales_brief.read(db,number))
    except (ValueError, InvalidArtifact, TaskConflict):
        db.execute("ROLLBACK TO private_draft")
        reason += " · confira o projeto anterior ou os dados da página"
    finally:
        db.execute("RELEASE private_draft")
    db.execute(
        "UPDATE local_sales SET phase='closed',reason=?,closed_at=unixepoch(),job=? WHERE number=?",
        (reason, job, number),
    )
    q.ops.record_event(
        key,
        "sale_handoff",
        dict(text=body, provider_id=mid, job=job),
        stamp(q.tasks.clock()),
    )
    q.stop(number)


def respond(q, chat, body, mid, at):
    n, db = chat["number"], q.db
    db.execute("INSERT OR IGNORE INTO local_sales(number) VALUES(?)", (n,))
    sale = db.execute("SELECT * FROM local_sales WHERE number=?", (n,)).fetchone()

    def stage(value):
        if sale["phase"]=="render" and value in {"talk","services"}:
            return
        db.execute("UPDATE local_sales SET phase=? WHERE number=?", (value, n))

    if not time.time() - 86400 < at <= time.time() + 60:
        return
    # Supersede an unsent answer when the customer adds a second message.
    db.execute(
        "UPDATE local_messages SET state='cancelled' WHERE number=? AND state IN ('queued','sending') AND kind NOT IN ('initial','test','preview','preview_link')",
        (n,),
    )
    text = plain(body)
    intent = classify(body)
    if sale["phase"] == "closed":
        return
    if re.search(r"\b(atendente|humano|falar com alguem|falar com gabriel)\b|conteudo nao textual", text):
        attention.record(db,n,"human",mid,"Áudio não compreendido ou atendimento humano solicitado. Confira a conversa.",body)
        return q.stop(n)
    if intent == "later":
        db.execute("UPDATE local_messages SET state='cancelled' WHERE number=? AND state IN ('queued','sending') AND kind IN ('preview','preview_link')",(n,))
        stage("waiting")
        return

    def reply(message, kind="reply"):
        if kind=="preview":
            db.execute("UPDATE local_messages SET state='cancelled' WHERE number=? AND state IN ('queued','sending') AND kind IN ('preview','preview_link')",(n,))
        q.put(n, kind, message)

    previous=sales_brief.read(db,n)
    last=db.execute("SELECT body FROM local_messages WHERE number=? AND kind IN ('reply','assist') AND state='sent' ORDER BY id DESC LIMIT 1",(n,)).fetchone()
    expect_items=bool(sale["phase"]=="services" and last and re.search(r"produtos ou serviços|quais serviços|quais produtos",last[0],re.I))
    brief=sales_brief.update(previous,body,expect_items=expect_items)
    if chat["lead_key"]:
        lead=q.tasks.leads.get_lead(chat["lead_key"]) or {}
        if lead.get("segment"):
            brief["known_segment"]=lead["segment"][:120]
        if lead.get("name")=="Contato recebido pelo WhatsApp" and brief.get("name"):
            import json
            name=brief["name"].strip()
            if re.fullmatch(r"[\w .,'&+()/–-]{2,80}",name) and not re.search(r"\d{5}",name):
                row=db.execute("SELECT source_provider,payload_json FROM leads WHERE lead_key=?",(chat["lead_key"],)).fetchone()
                if row and row["source_provider"]=="whatsapp_inbound":
                    payload=json.loads(row["payload_json"]); payload["name"]=name
                    db.execute("UPDATE leads SET name=?,payload_json=? WHERE lead_key=?",
                               (name,json.dumps(payload,ensure_ascii=False),chat["lead_key"]))
    sales_brief.write(db,n,brief)
    voice=db.execute("SELECT 1 FROM local_voice WHERE provider_id=? AND state='transcribed'",(mid,)).fetchone()
    if sales_brief.purchase_intent(body) or re.fullmatch(
        r"(?:quero fechar|aceito(?: o site| a proposta)?|fechado|vamos fechar)(?: por)? (?:r\$ *)?99(?:,00)?(?: reais)?",text):
        proof=db.execute("SELECT processed FROM local_messages WHERE number=? AND kind='preview' AND state='sent' ORDER BY id DESC LIMIT 1",(n,)).fetchone()
        if proof and proof[0] and at >= proof[0] and sale["phase"]=="preview":
            attention.record(db,n,"purchase",mid,"Intenção de contratação por áudio: confira o original e assuma o fechamento." if voice else ("Cliente aceitou a proposta. Assuma o fechamento." if chat["lead_key"] else "Aceite de teste reconhecido. Nenhuma cobrança."),body)
            return handoff(q,chat,body,mid,sale["services"])
        attention.record(db,n,"purchase",mid,"Cliente demonstra intenção de contratar; a prévia ou os termos ainda precisam ser confirmados.",body)
        if chat["lead_key"]:
            # A buyer need not request a preview first. Stop autonomous
            # negotiation and let the owner confirm scope/payment directly.
            stage("waiting")
            return q.stop(n)
        stage("services")
        return reply("Que bom que você quer seguir! Nossa equipe cuida do fechamento. " + ASK)
    wants_preview = (intent == "interest" or bool(re.search(r"\b(previa|prototipo|exemplo|modelo|mostrar)\b",text)) or
        text in {"sim","claro","ok","pode","quero","pode ser","pode mandar","pode enviar"})
    if owner_requested(body):
        return reply("O Gabriel é o responsável pela empresa.")
    # A request for the actual site must not be confused with approval of an old image.
    if sale["phase"]=="preview" and re.search(r"\b(previa|prototipo|exemplo|modelo|link|site)\b",text) and re.search(r"\b(mostrar|mandar|enviar|abrir|ver|link|exemplo|prototipo)\b",text) and not re.search(r"\b(gostei|aprovado|fechar)\b",text):
        if brief.get("items"):
            brief["preview_requested"]=True
            sales_brief.write(db,n,brief)
            db.execute("UPDATE local_sales SET services=?,phase='render' WHERE number=?",(", ".join(brief["items"]),n))
            return reply(CAPTION,"preview")
    if wants_preview and sale["phase"] != "preview":
        brief["preview_requested"] = True
        sales_brief.write(db,n,brief)
    if brief.get("items") and (brief.get("preview_requested") or sale["phase"] in {"services","render","preview"}) and (
        (wants_preview and sale["phase"] not in {"preview","render"}) or
        brief.get("items")!=previous.get("items") or
        brief.get("differential")!=previous.get("differential") or
        re.match(r"(?i)\s*(?:serviços|servicos|produtos|vendemos|oferecemos)\s*:",body)):
        services=", ".join(brief["items"])
        db.execute("UPDATE local_sales SET services=?,phase='render' WHERE number=?",(services,n))
        return reply(CAPTION,"preview")
    if brief.get("business") and brief.get("business")!=previous.get("business") and sale["phase"]!="preview":
        stage("services")
        return reply("Legal! Vou pensar em uma página para "+brief["business"]+". O que você mais gostaria de destacar para seus clientes?")
    if text in {"oi","ola","bom dia","boa tarde","boa noite"}:
        return reply(body.strip("!.")+"! Tudo bem? Posso explicar a proposta ou mostrar uma ideia de site para seu negócio.")
    if re.search(r"\b(o que (?:inclui|esta incluso|vem)|como e o site|o que acompanha)\b",text):
        return reply("A página apresenta seu negócio, os produtos ou serviços que você escolher e um botão direto para o WhatsApp. É uma vitrine online, não uma loja virtual. Quer ver uma ideia para o seu negócio?")
    if text in {"obrigado","obrigada","valeu","muito obrigado","muito obrigada"}:
        return reply("Imagina! Fico à disposição se quiser tirar alguma dúvida.")
    if re.search(r"\b(prazo|quando|dias|entrega|demora)\b", text):
        return reply(
            "O prazo depende do escopo e será combinado com a equipe no fechamento. Posso mostrar uma prévia sem compromisso?"
        )
    if re.search(r"\b(mensal|mensalidade|dominio|hospedagem|hospedar)\b", text):
        return reply(
            "Os R$ 99 são pela criação da página. Domínio, hospedagem e manutenção são tratados separadamente com a equipe. Quer ver a prévia?"
        )
    if re.search(
        r"\b(pix|pagamento|pagar|fechar|fechado|aceito|comprar|contratar)\b", text
    ):
        if sale["phase"] == "preview":
            return reply(
                "Nossa equipe cuida do pagamento. Você quer seguir com a criação da página por R$ 99 ou gostaria de ajustar algo antes?"
            )
        stage("services")
        return reply(
            "Nossa equipe cuida do pagamento após o aceite. Vamos preparar a prévia primeiro. "
            + ASK
        )
    if intent == "objection" or re.search(
        r"\b(desconto|parcela|parcelar|caro|barato)\b", text
    ):
        return reply(
            "O valor é fixo em R$ 99 pela criação. Posso montar uma prévia sem compromisso para você avaliar antes de decidir."
        )
    if intent == "price" or re.search(r"\b(custa|preco|valor)\b", text):
        return reply(
            "A criação custa R$ 99 e inclui uma página com apresentação, "+("produtos" if sales_brief.category(brief) in {"toys","bakery","produce"} else "serviços")+" e botão de WhatsApp. Quer ver como ficaria?"
        )
    if re.search(
        r"\b(sistema|carrinho|checkout|e-commerce|loja virtual|agendamento)\b", text
    ):
        return reply(
            "Esta oferta é para uma página de apresentação com contato no WhatsApp. Não inclui loja virtual, agenda ou sistema. Uma página assim atende você?"
        )
    if (
        text
        in {
            "sim",
            "claro",
            "ok",
            "pode",
            "quero",
            "pode ser",
            "pode mandar",
            "pode enviar",
            "oi",
            "ola",
            "bom dia",
            "boa tarde",
            "boa noite",
        }
        or intent == "interest"
        or re.search(r"\b(previa|prototipo|exemplo|modelo|mostrar)\b", text)
    ):
        if sale["phase"] == "render" and db.execute("SELECT 1 FROM local_messages WHERE number=? AND kind='preview' AND state IN ('queued','sending')",(n,)).fetchone():
            return reply("A prévia já está na fila de produção. Se quiser, me diga mais sobre o que gostaria de destacar.")
        if sale["phase"] == "preview":
            return reply(
                "Que bom! O que achou da prévia? Posso ajustar algo ou, se estiver do jeito que você quer, podemos seguir com a criação por R$ 99."
            )
        if brief.get("items"):
            db.execute("UPDATE local_sales SET services=?,phase='render' WHERE number=?",(", ".join(brief["items"]),n))
            return reply(CAPTION,"preview")
        stage("services")
        return reply(ASK)
    if sale["phase"] == "preview":
        return reply("Posso ajustar a página. O que você gostaria de mudar?", "assist")
    stage("services")
    reply("Posso criar uma página de apresentação com botão de WhatsApp. " + ASK, "assist")


def schedule(q, *, commercial_time=True):
    """One reminder per authorized conversation; never after silence at initial outreach."""
    db = q.db
    for row in db.execute(
        """SELECT c.*,s.phase,
             (SELECT kind FROM local_messages WHERE number=c.number AND state IN ('sent','received')
                AND created>=c.authorized_at ORDER BY id DESC LIMIT 1) AS last_kind,
             (SELECT processed FROM local_messages WHERE number=c.number AND state IN ('sent','received')
                AND created>=c.authorized_at ORDER BY id DESC LIMIT 1) AS last_at
          FROM local_chats c JOIN local_sales s USING(number)
          WHERE c.owner=? AND c.state IN ('active','test_sales')
            AND s.phase IN ('preview','services','talk')
            AND EXISTS(SELECT 1 FROM local_messages WHERE number=c.number AND kind='in'
                AND state='received' AND created>=c.authorized_at AND created>unixepoch()-86400)
            AND NOT EXISTS(SELECT 1 FROM local_messages WHERE number=c.number
                AND ((kind='follow' AND created>=c.authorized_at) OR state IN ('sending','queued','uncertain')))""",
        (q.owner,),
    ).fetchall():
        lab = row["lead_key"] is None
        if not lab and not commercial_time:
            continue
        if row["last_kind"] not in {"reply","assist","preview","preview_link"} or not row["last_at"]:
            continue
        if time.time()-row["last_at"] < (90 if lab else 14400):
            continue
        if q.valid(row):
            q.put(row["number"],"follow",FOLLOW if row["phase"]=="preview" else FOLLOW_INFO)


def enroll_permissions(q):
    permissions = dict(
        q.db.execute(
            "SELECT number,proof FROM local_permissions WHERE owner=? AND expires>unixepoch()",
            (q.owner,),
        )
    )
    if not permissions:
        return
    for row in q.db.execute("SELECT number FROM web_greetings WHERE state IN ('review','open')"):
        permissions.pop(row[0], None)
    matches = {}
    for c in q.candidates():
        if c["number"] in permissions:
            matches.setdefault(c["number"], []).append(c)
    for number, candidates in matches.items():
        if len(candidates) != 1:
            continue
        c = candidates[0]
        lead = q.tasks.leads.get_lead(c["key"])
        if (
            lead["website"]["url"]
            or lead["website"]["status"] != "not_found"
            or q.tasks.leads.get_proposal(c["key"])
        ):
            continue
        q.db.execute("SAVEPOINT enroll_lead")
        try:
            q.authorize(
                c["key"], number, c["body"], "Registro externo · " + permissions[number]
            )
        except TaskConflict:
            q.db.execute("ROLLBACK TO enroll_lead")
        finally:
            q.db.execute("RELEASE enroll_lead")
        enrolled = q.db.execute(
            "SELECT 1 FROM local_chats WHERE number=?", (number,)
        ).fetchone()
        if enrolled:
            break


def refine(q, job):
    """Resolve an ambiguous question outside the write transaction. Never let the model close an order."""
    from ..config import Settings
    from . import wa_agent

    if job["kind"] not in {"assist","reply"} or job["body"].startswith("TESTE CONCLUÍDO") or job["body"]=="O Gabriel é o responsável pela empresa.":
        return
    db = q.db
    cfg = wa_agent.preferences(db)
    if not cfg["ai"]:
        return
    settings = Settings.load()
    if not settings.gemini_api_key:
        return
    with q.tasks.transaction():
        quota = wa_agent.usage(q.tasks)
        if quota["calls"] >= cfg["limit"] or q.tasks.agency_paused():
            return
        quota["calls"] += 1
        wa_agent.write_value(db, "usage", quota)
        history = [
            [
                kind,
                re.sub(
                    r"https?://\S+|\S+@\S+|\+?\d[\d ().-]{7,}\d",
                    "[contato]",
                    body[:500],
                ),
            ]
            for kind, body in db.execute(
                "SELECT kind,body FROM local_messages WHERE number=? AND state IN ('sent','received') ORDER BY id DESC LIMIT 8",
                (job["number"],),
            )
        ]
    try:
        if job["kind"]=="reply":
            action = None
            rewritten=wa_agent.rewrite(settings,job["body"],history[::-1],sales_brief.read(db,job["number"]),cfg["instructions"])
        else:
            rewritten=None
            brief=sales_brief.read(db,job["number"])
            lead=q.tasks.leads.get_lead(job["lead_key"]) if job["lead_key"] else {"segment":brief.get("business","Teste de atendimento")}
            action = wa_agent.choose(
                settings,lead,"Criação de página por R$ 99, sem hospedagem.",
                cfg["instructions"],history[::-1],natural=True,
            )
            if isinstance(action,dict):
                draft=action.get("reply")
                action=action.get("action")
            else:
                draft=None
    except Exception:
        return
    choices = {
        "offer": "A criação da página custa R$ 99. Inclui apresentação, serviços e botão de contato. "
        + ASK,
        "goal": "Qual é o principal objetivo da página para o seu negócio?",
        "audience": "Que tipo de cliente você quer atrair com o site?",
        "services": ASK,
        "objection": "O que pesa mais na decisão, o investimento ou o que a página inclui?",
        "preview": "Posso montar uma prévia privada aqui mesmo. " + ASK,
        "close": "Para fechar, primeiro precisamos conferir a prévia. " + ASK,
    }
    with q.tasks.transaction():
        if not db.execute(
            "SELECT 1 FROM local_messages WHERE id=? AND state='sending'", (job["id"],)
        ).fetchone():
            return
        if action in {"later", "stop", "human"}:
            db.execute(
                "UPDATE local_messages SET state='cancelled' WHERE id=?", (job["id"],)
            )
            if action == "human":
                attention.record(db,job["number"],"human",job["id"],"O agente precisa de intervenção humana para responder.")
                q.stop(job["number"])
            else:
                db.execute(
                    "UPDATE local_sales SET phase='waiting' WHERE number=?",
                    (job["number"],),
                )
            return
        if rewritten:
            job["body"]=rewritten
            db.execute("UPDATE local_messages SET body=? WHERE id=?",(rewritten,job["id"]))
        if action == "preview":
            brief = sales_brief.read(db,job["number"])
            if brief.get("items") and brief.get("preview_requested") and not db.execute("SELECT 1 FROM local_messages WHERE number=? AND kind='preview' AND state IN ('queued','sending','sent')",(job["number"],)).fetchone():
                db.execute("UPDATE local_sales SET services=?,phase='render' WHERE number=?",(", ".join(brief["items"]),job["number"]))
                db.execute("UPDATE local_messages SET kind='preview',body=? WHERE id=?",(CAPTION,job["id"]))
                job.update(kind="preview",body=CAPTION)
                return
        if action in choices:
            job["body"] = wa_agent.validate_rewrite(choices[action],draft) if draft else choices[action]
            db.execute(
                "UPDATE local_messages SET body=? WHERE id=?", (job["body"], job["id"])
            )
            if action in {"goal", "audience", "objection"}:
                db.execute(
                    "UPDATE local_sales SET phase='talk' WHERE number=? AND phase NOT IN ('render','preview')",
                    (job["number"],),
                )
