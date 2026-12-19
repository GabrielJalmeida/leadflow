"""Durable local handoff alerts. Acknowledgement never changes delivery state."""
from .sales_brief import purchase_intent

def record(db,number,kind,source,reason,summary=""):
    db.execute("""INSERT OR IGNORE INTO local_attention(number,kind,source,reason,summary,created)
        VALUES(?,?,?,?,?,unixepoch())""",(number,kind,str(source),reason[:240],summary[:600]))

def recoveries(db, owner=None):
    """Only known-unsent directory failures, never an uncertain delivery or sale."""
    return [dict(r) for r in db.execute("""SELECT a.id,a.number,a.reason,a.created,c.owner,l.name,m.kind AS message_kind
        FROM local_attention a JOIN local_chats c USING(number) JOIN leads l USING(lead_key)
        JOIN local_messages m ON m.id=CAST(a.source AS INTEGER) AND m.number=c.number
        JOIN commercial_orders o USING(lead_key)
        LEFT JOIN local_sales s USING(number)
        WHERE (? IS NULL OR c.owner=?) AND c.state IN ('human','lookup_hold') AND m.state='cancelled'
          AND (a.kind='lookup' OR (a.kind='delivery' AND a.reason LIKE 'O conector não conseguiu localizar o destinatário.%'))
          AND o.contact_state IN ('approved','contacted','interested') AND o.payment_state='none'
          AND coalesce(s.phase,'') NOT IN ('closed','assumed')
          AND NOT EXISTS(SELECT 1 FROM local_messages x WHERE x.number=c.number AND x.state IN ('sending','uncertain'))
          AND NOT EXISTS(SELECT 1 FROM local_attention b WHERE b.number=c.number AND b.id>a.id
              AND b.kind IN ('lookup','delivery','human','purchase'))
        ORDER BY a.id DESC LIMIT 100""",(owner,owner))]

def pending(db):
    # Recover old interrupted deliveries without replaying any old message.
    for row in db.execute("""SELECT m.id,m.number,m.body FROM local_messages m
          JOIN local_chats c USING(number) WHERE m.state='uncertain' AND c.state='human'
          AND NOT EXISTS (SELECT 1 FROM local_attention a WHERE a.number=m.number AND a.kind='delivery' AND a.source=CAST(m.id AS TEXT))""").fetchall():
        record(db,row["number"],"delivery",row["id"],"Entrega incerta. Confira no WhatsApp; nenhum reenvio automático.",row["body"])
        incoming=db.execute("""SELECT m.provider_id,m.body,v.state FROM local_messages m
            LEFT JOIN local_voice v USING(provider_id) WHERE m.number=? AND m.id<? AND m.kind='in'
            ORDER BY m.id DESC LIMIT 1""",(row["number"],row["id"])).fetchone()
        if incoming and incoming["state"]=="transcribed" and purchase_intent(incoming["body"]):
            record(db,row["number"],"purchase",incoming["provider_id"],"Possível fechamento reconhecido na transcrição anterior. Confira o áudio original.",incoming["body"])
    recoverable={r["id"]:r["message_kind"] for r in recoveries(db)}
    return [{**dict(row),"recoverable":row["id"] in recoverable,"recoverable_kind":recoverable.get(row["id"])} for row in db.execute("""SELECT a.id,a.number,a.kind,a.reason,a.summary,a.created,c.owner,
        c.lead_key IS NULL AS test,coalesce(l.name,'Laboratório') AS name
        FROM local_attention a JOIN local_chats c USING(number) LEFT JOIN leads l USING(lead_key)
        WHERE a.acknowledged IS NULL ORDER BY (a.kind='purchase') DESC,a.id DESC LIMIT 100""")]
