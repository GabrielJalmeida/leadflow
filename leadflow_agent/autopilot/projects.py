"""Local project dossier. Operator edits and receipts are append-only."""
import json
import re
from datetime import date
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field

from .store import TaskConflict, TaskMissing, stamp
from .operations import OperationsStore


class Form(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)


class Offer(Form):
    revision: int = Field(ge=0)
    title: str = Field(min_length=1,max_length=120)
    terms: str = Field(min_length=1,max_length=1100)
    price: str = Field(min_length=1,max_length=140)
    deadline: str = Field(min_length=1,max_length=100)
    questions: str = Field(default='',max_length=1200)
    tone: str = Field(default='',max_length=400)
    contextual: bool = False


class Brief(Form):
    revision: int = Field(ge=0)
    offer: int = Field(ge=0)
    goal: str = Field(default='',max_length=400)
    audience: str = Field(default='',max_length=400)
    services: str = Field(default='',max_length=800)
    objections: str = Field(default='',max_length=400)
    materials: str = Field(default='',max_length=800)
    concept: str = Field(default='',max_length=1000)
    approved: bool = False
    monthly: int = Field(default=0,ge=0,le=99999999)
    start: str = Field(default='',pattern=r'^(20[0-9]{2}-(0[1-9]|1[012]))?$')
    due: int = Field(default=10,ge=1,le=28)
    allowance: int | None = Field(default=None,ge=0,le=999)


class Entry(Form):
    kind: Literal['monthly','expense']
    amount: int = Field(gt=0,le=99999999)
    reference: str = Field(min_length=3,max_length=120)
    month: str = Field(pattern=r'^20[0-9]{2}-(0[1-9]|1[012])$')


def catalog(db, revision=None):
    row = db.execute("SELECT * FROM agency_offers WHERE id=coalesce(?,(SELECT max(id) FROM agency_offers))",
                     (revision,)).fetchone()
    if not row:
        return None
    return {**json.loads(row['body']), 'revision':row['id'], 'created':row['created_at']}


def public_offer(value):
    return f"{value['title']}\n{value['terms']}\n{value['price']}\nPrazo combinado na oferta: {value['deadline']}"


def save_offer(tasks, form):
    db = tasks.conn
    with tasks.transaction():
        if (catalog(db) or {}).get('revision',0)!=form.revision:
            raise TaskConflict("A oferta foi alterada. Recarregue antes de editar.")
        body = form.model_dump(exclude={'revision'})
        db.execute("INSERT INTO agency_offers(body,created_at) VALUES(?,?)",(json.dumps(body),stamp(tasks.clock())))
        db.execute("UPDATE whatsapp_preferences SET offer=?",(public_offer(body),))
        db.execute("""UPDATE whatsapp_threads SET paused=1,notice='Oferta alterada · confira a conversa'
                      WHERE lead_key IN (SELECT lead_key FROM whatsapp_outbox WHERE kind='reply' AND state='queued')""")
        db.execute("UPDATE whatsapp_outbox SET state='cancelled' WHERE kind='reply' AND state='queued'")
        return catalog(db)


def memory(db, key):
    row = db.execute("SELECT body FROM project_briefs WHERE lead_key=? ORDER BY revision DESC LIMIT 1",(key,)).fetchone()
    return json.loads(row[0]) if row else Brief(revision=0,offer=0).model_dump()


def save_memory(tasks, key, form):
    with tasks.transaction():
        db = tasks.conn
        order = OperationsStore(tasks).require_active(key,fulfillment=True)
        previous = memory(db,key)
        if previous['revision']!=form.revision:
            raise TaskConflict("O briefing mudou. Recarregue antes de editar.")
        if form.offer and not catalog(db,form.offer):
            raise TaskConflict("Oferta inexistente.")
        if order['payment_state']!='none' and form.offer!=previous['offer'] and previous['offer']:
            raise TaskConflict("A oferta do pedido aceito está protegida.")
        if form.approved and not (form.concept and form.goal and form.services):
            raise TaskConflict("Confirme objetivo, serviços e conceito antes da aprovação.")
        if form.monthly and not form.start:
            raise TaskConflict("Defina o primeiro mês da mensalidade.")
        body = form.model_dump()
        body['revision'] += 1
        db.execute("INSERT INTO project_briefs VALUES(?,?,?,?,?)",
                   (key,body['revision'],json.dumps(body),form.offer or None,stamp(tasks.clock())))
        db.execute("UPDATE whatsapp_threads SET paused=1,notice='Briefing alterado · revisar resposta' WHERE lead_key=? "
                   "AND EXISTS (SELECT 1 FROM whatsapp_outbox WHERE lead_key=? AND kind='reply' AND state='queued')",(key,key))
        db.execute("UPDATE whatsapp_outbox SET state='cancelled' WHERE lead_key=? AND kind='reply' AND state='queued'",(key,))
        return body


def check_reference(db, reference):
    if not reference.strip() or db.execute("""SELECT 1 FROM commercial_orders WHERE trim(payment_reference)=? COLLATE NOCASE
        UNION ALL SELECT 1 FROM project_entries WHERE kind='monthly' AND reference=? COLLATE NOCASE""",
        (reference.strip(),reference.strip())).fetchone():
        raise TaskConflict("Referência de pagamento vazia ou já utilizada.")


def add_entry(tasks,key,entry):
    with tasks.transaction():
        db = tasks.conn
        order = OperationsStore(tasks).require_active(key,fulfillment=True)
        if entry.kind == 'monthly':
            config = memory(db,key)
            if order['payment_state']!='paid' or config['monthly']!=entry.amount or entry.month<config['start']:
                raise TaskConflict("Verifique o pagamento inicial, mês e valor contratado.")
            check_reference(db,entry.reference)
            if db.execute("SELECT 1 FROM project_entries WHERE lead_key=? AND kind='monthly' AND month=?",(key,entry.month)).fetchone():
                raise TaskConflict("Mensalidade já registrada neste mês.")
        db.execute("INSERT INTO project_entries(lead_key,kind,amount,reference,month,created_at) VALUES(?,?,?,?,?,?)",
                   (key,entry.kind,entry.amount,entry.reference,entry.month,stamp(tasks.clock())))
        return {'saved':True}


def summary(db, row, today):
    key = row['lead_key']
    data = memory(db,key)
    paid = row['payment_state']=='paid'
    initial = json.loads(row['proposal_json'])['amount_minor'] if paid else 0
    receipts = db.execute("SELECT month,amount FROM project_entries WHERE lead_key=? AND kind='monthly'",(key,)).fetchall()
    received = initial + sum(r[1] for r in receipts)
    cost = db.execute("SELECT coalesce(sum(amount),0) FROM project_entries WHERE lead_key=? AND kind='expense'",(key,)).fetchone()[0]
    outstanding = []
    if paid and data['monthly'] and data['start']:
        year,month = map(int,data['start'].split('-'))
        months = {r[0] for r in receipts}
        for i in range(year*12+month-1,today.year*12+today.month):
            due = date(i//12,i%12+1,data['due'])
            if due < today and due.isoformat()[:7] not in months:
                outstanding.append(due.isoformat()[:7])
    return dict(key=key,name=row['name'],contact=row['contact_state'],payment=row['payment_state'],
                received=received,cost=cost,initial=initial,overdue=outstanding,notice=row['notice'],
                deployed=bool(row['deployed']))


def overview(tasks):
    db = tasks.conn
    rows = db.execute("""SELECT o.*,l.name,t.notice,EXISTS(SELECT 1 FROM commercial_deployments d WHERE d.lead_key=o.lead_key) deployed
        FROM commercial_orders o JOIN leads l USING(lead_key) LEFT JOIN whatsapp_threads t USING(lead_key)
        WHERE (o.contact_state NOT IN ('declined','opted_out') AND l.lifecycle_status NOT IN ('hidden','ignored','lost'))
        OR o.payment_state!='none' OR EXISTS(SELECT 1 FROM project_entries e WHERE e.lead_key=o.lead_key) ORDER BY o.updated_at DESC""")
    today = tasks.clock().astimezone().date()
    offer = catalog(db)
    text = db.execute('SELECT offer FROM whatsapp_preferences').fetchone()[0]
    return {'clients':[summary(db,row,today) for row in rows], 'catalog':offer,
            'active':bool(offer and public_offer(offer)==text), 'channel':text, 'month':today.isoformat()[:7],
            'versions':[dict(r) for r in db.execute("SELECT id,created_at,json_extract(body,'$.title') title FROM agency_offers ORDER BY id DESC")]}


PATTERNS = {
    'goal':r'\b(?:quero|queremos|preciso|objetivo|gostaria)\b.{0,60}\b(?:pedidos|vendas|agendamentos|vender|divulgar|atrair|orçamentos|reservas|clientes)\b',
    'audience':r'\b(?:público|clientes são|atendemos|meu foco)\b',
    'services':r'\b(?:vendo|vendemos|ofereço|oferecemos|trabalho com|fazemos|serviços são)\b',
    'objections':r'\b(?:caro|cara|desconto|orçamento limitado|já tenho domínio|sem dinheiro)\b',
}


def evidence(db,key):
    found = {}
    for row in db.execute("SELECT id,created_at,payload_json FROM commercial_order_events WHERE lead_key=? AND kind='reply' ORDER BY id DESC LIMIT 80",(key,)):
        if json.loads(row[2]).get('historical'):
            continue
        text = json.loads(row[2]).get('text','')
        for name,pattern in PATTERNS.items():
            if name not in found and re.search(pattern,text,re.I):
                found[name] = {'source':row[0],'date':row[1],'value':text[:400]}
    return found


def detail(tasks,key):
    db = tasks.conn
    op = OperationsStore(tasks)
    if not op.row(key):
        raise TaskMissing("Pedido inexistente.")
    data = memory(db,key)
    lead = op._lead(key)
    version = catalog(db,data['offer'] or None)
    result = op.view(key)
    site = db.execute("SELECT id,revision,state FROM production_requests WHERE lead_key=? AND kind='site' AND mode='real'",(key,)).fetchone()
    pages = [] if not site else [dict(r) for r in db.execute("""SELECT a.version,a.decision,a.sha256,p.fields FROM project_pages p
        JOIN production_artifacts a ON a.request_id=p.job AND a.version=p.version
        WHERE p.job=? ORDER BY a.version DESC""",(site['id'],))]
    for item in pages:
        item['fields'] = json.loads(item['fields'])
    return dict(pages=pages,job=dict(site) if site else None,lead=lead, brief=data, hints=evidence(db,key), offer=version,
                proposal=result['proposal'], events=result['events'], deployments=result['deployments'],site=result['site'],
                history=[{'body':json.loads(r[0]),'at':r[1]} for r in db.execute(
                    "SELECT body,created_at FROM project_briefs WHERE lead_key=? ORDER BY revision DESC",(key,))],
                entries=[dict(r) for r in db.execute("SELECT * FROM project_entries WHERE lead_key=? ORDER BY id DESC",(key,))],
                used=maintenance_count(db,key,stamp(tasks.clock())))


def maintenance_count(db,key,now):
    return db.execute("""SELECT count(*) FROM commercial_order_events WHERE lead_key=? AND kind='maintenance'
        AND strftime('%Y-%m',created_at,'localtime')=strftime('%Y-%m',?,'localtime')""",(key,now)).fetchone()[0]


def next_question(db, key):
    saved = memory(db,key)
    known = evidence(db,key)
    asked = [json.loads(row[0]).get('note','') for row in db.execute(
        "SELECT payload_json FROM commercial_order_events WHERE lead_key=? AND kind='outgoing' ORDER BY id DESC LIMIT 30",(key,))]
    questions = {
        'goal':'Qual é o principal resultado que você espera do site?',
        'services':'Quais produtos ou serviços você quer destacar na página?',
        'audience':'Quem costuma comprar de você?',
    }
    for field,question in questions.items():
        if not saved[field] and field not in known and not any(question in text for text in asked):
            return question
    return None


def handoff(db,key,notice):
    db.execute("UPDATE whatsapp_threads SET paused=1,notice=? WHERE lead_key=?",(notice,key))


def current_terms(db,key,offer):
    version = catalog(db)
    if not version or public_offer(version)!=offer:
        return None
    return version
