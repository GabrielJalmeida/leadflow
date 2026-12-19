"""Desktop click-to-chat drafts. Opening a URL never dispatches a message."""

import hashlib
import time
import webbrowser
from urllib.parse import urlencode
from ..contact import (
    resolve_contact_route,
    render_contact_template,
    DEFAULT_CONTACT_TEMPLATE,
)
from .operations import OperationsStore
from .whatsapp import WhatsAppConfig, WhatsAppStore
from .store import TaskConflict, stamp


def url(row):
    return "https://web.whatsapp.com/send?" + urlencode(
        {"phone": row["number"], "text": row["body"]}
    )


def pending(db):
    return db.execute(
        """SELECT w.*, l.name FROM web_greetings w JOIN leads l USING(lead_key)
      WHERE w.state IN ('review','open')"""
    ).fetchone()


def target(db, owner):
    row = pending(db)
    if (
        not row
        or row["state"] != "open"
        or not owner
        or row["owner"] != owner
        or row["created"] < time.time() - 86400
    ):
        return None
    return dict(
        number=row["number"], digest=hashlib.sha256(row["body"].encode()).hexdigest()
    )


def greeting(q, key, lead):
    template = (
        q.tasks.leads.get_app_settings().get("contact_message_template")
        or DEFAULT_CONTACT_TEMPLATE
    )
    return (
        q.tasks.leads.queue_item(key)["message"]
        or render_contact_template(lead, template)
    ).strip()


def tick(q, command="tick", key=None):
    db = q.db
    launch = False
    with q.tasks.transaction():
        if command in ("enable", "disable"):
            db.execute(
                "UPDATE web_preferences SET enabled=?", (int(command == "enable"),)
            )
        enabled = bool(db.execute("SELECT enabled FROM web_preferences").fetchone()[0])
        db.execute(
            """UPDATE web_greetings SET state='finished' WHERE state IN ('review','open') AND
          (NOT EXISTS(SELECT 1 FROM contact_queue c WHERE c.lead_key=web_greetings.lead_key AND c.status='queued')
          OR EXISTS(SELECT 1 FROM commercial_orders o WHERE o.lead_key=web_greetings.lead_key AND (o.contact_state!='approved' OR EXISTS(SELECT 1 FROM local_messages m WHERE m.number=web_greetings.number AND m.kind='initial'))))"""
        )
        row = pending(db)
        if (
            row
            and q.owner
            and row["owner"] != q.owner
            and (not row["owner"] or row["state"] == "review")
        ):
            db.execute(
                "UPDATE web_greetings SET owner=? WHERE lead_key=?",
                (q.owner, row["lead_key"]),
            )
            row = pending(db)
        if row and row["state"] == "review" and not any(
            c["key"] == row["lead_key"] and c["number"] == row["number"] for c in q.candidates()
        ):
            # An unsent draft for a paused/ended mission must not block all active candidates.
            db.execute("DELETE FROM web_greetings WHERE lead_key=? AND state='review'", (row["lead_key"],))
            row = None
        if row and row["state"] == "review":
            lead = q.tasks.leads.get_lead(row["lead_key"])
            current = greeting(q, row["lead_key"], lead)
            if current != row["body"]:
                db.execute(
                    "UPDATE web_greetings SET body=? WHERE lead_key=?",
                    (current, row["lead_key"]),
                )
                row = pending(db)
        if command == "skip" and row and row["lead_key"] == key:
            db.execute(
                "UPDATE web_greetings SET state='skipped' WHERE lead_key=?", (key,)
            )
            row = None
        usage = q.usage()
        active = (
            enabled
            and not q.tasks.agency_paused()
            and usage["sent"] + usage["reserved"] < usage["limit"]
        )
        if active and not row and command in ("tick", "enable", "skip"):
            for c in q.candidates():
                if db.execute(
                    "SELECT 1 FROM web_greetings WHERE lead_key=? OR number=?",
                    (c["key"], c["number"]),
                ).fetchone():
                    continue
                if db.execute(
                    "SELECT 1 FROM local_permissions WHERE (owner=? OR ?='') AND number=? AND expires>unixepoch()",
                    (q.owner, q.owner, c["number"]),
                ).fetchone():
                    continue
                lead = q.tasks.leads.get_lead(c["key"])
                if lead["website"]["url"] or lead["website"]["status"] != "not_found":
                    continue
                body = greeting(q, c["key"], lead)
                if not body or len(body) > 4000 or not c["number"].isdigit():
                    continue
                db.execute(
                    "INSERT INTO web_greetings VALUES(?,?,?,?,unixepoch(),'review')",
                    (c["key"], c["number"], q.owner, body),
                )
                row = pending(db)
                break
        if row and command == "retry" and key == row["lead_key"] and active:
            if not any(
                c["key"] == key and c["number"] == row["number"] for c in q.candidates()
            ):
                raise TaskConflict("A fila mudou. Confira o contato antes de reabrir.")
            db.execute("UPDATE web_greetings SET state='open' WHERE lead_key=?", (key,))
            row = pending(db)
            launch = True
    failed = False
    if launch and not q.tasks.agency_paused():
        try:
            failed = not webbrowser.open_new_tab(url(row))
        except (OSError, webbrowser.Error):
            failed = True
    return dict(
        enabled=enabled, failed=failed, active=active, item=dict(row) if row else None
    )


def confirm(tasks, key, *, owner="", number="", digest="", at=0, mid=""):
    db = tasks.conn
    row = pending(db)
    if not row or row["state"] != "open" or (key and row["lead_key"] != key):
        return False
    if mid:
        match = target(db, owner)
        if (
            not match
            or match != dict(number=number, digest=digest)
            or not row["created"] <= at <= time.time() + 60
        ):
            return False
    key = row["lead_key"]
    ops = OperationsStore(tasks)

    def register(lead):
        if (
            not db.execute(
                "SELECT 1 FROM web_greetings WHERE lead_key=? AND state='open'", (key,)
            ).fetchone()
            or resolve_contact_route(lead).whatsapp_number != row["number"]
        ):
            raise TaskConflict("O contato mudou.")
        now = stamp(tasks.clock())
        payload = ops._sent(lead, ops.row(key), {"message": row["body"]}, now)
        config = WhatsAppConfig.load()
        if row["owner"]:
            config = WhatsAppConfig(phone_id="local:" + row["owner"])
            db.execute(
                "INSERT INTO local_chats VALUES(?,?,?,'active',0,?)",
                (row["number"], row["owner"], key, row["created"]),
            )
        if row["owner"] or config.configured:
            WhatsAppStore(tasks, config).bind(lead, "web")
        if mid:
            payload["provider_id"] = mid
        ops.record_event(key, "sent", payload, now)
        db.execute(
            "UPDATE commercial_orders SET revision=revision+1,updated_at=? WHERE lead_key=?",
            (now, key),
        )
        db.execute("UPDATE web_greetings SET state='sent' WHERE lead_key=?", (key,))

    ops.start_whatsapp(key, register)
    return True


def approve(q, approval):
    """Claim exactly the preview shown, in the same transaction as queue insertion."""
    db = q.db
    with q.tasks.transaction():
        row = pending(db)
        if (
            not row
            or row["state"] != "review"
            or not q.owner
            or any(
                row[k] != getattr(approval, k)
                for k in ("lead_key", "owner", "number", "body", "name")
            )
        ):
            raise TaskConflict("A empresa, conta ou mensagem mudou. Confira a fila.")
        usage = q.usage()
        if (
            q.tasks.agency_paused()
            or not db.execute("SELECT enabled FROM web_preferences").fetchone()[0]
            or usage["sent"] + usage["reserved"] >= usage["limit"]
        ):
            raise TaskConflict("Confira a pausa dos agentes e o limite diário.")
        key = row["lead_key"]
        lead = q.tasks.leads.get_lead(key)
        match = next((c for c in q.candidates() if c["key"] == key), None)
        if (
            not match
            or match["number"] != row["number"]
            or lead["website"]["url"]
            or lead["website"]["status"] != "not_found"
        ):
            raise TaskConflict("Este contato saiu da triagem. Pule para o próximo.")
        q.authorize(
            key,
            row["number"],
            match["body"],
            "Autorização prévia confirmada pelo operador no escritório",
            approved_text=row["body"],
        )
        db.execute("UPDATE web_greetings SET state='approved' WHERE lead_key=?", (key,))
    # Open the conversation without a second prefilled copy. The connector owns dispatch.
    try:
        return bool(
            webbrowser.open_new_tab(
                "https://web.whatsapp.com/send?" + urlencode({"phone": row["number"]})
            )
        )
    except (webbrowser.Error, OSError):
        return False
