"""Read-only operations overview. Never return message bodies, credentials or phone numbers."""
import json
from datetime import datetime

from .calendar_service import schedule_info
from .wa_connection import WhatsAppConfig
from .wa_agent import preferences, usage
from .store import stamp


def snapshot(tasks, director, settings):
    db = tasks.conn
    config = WhatsAppConfig.load()
    with db:
        db.execute("BEGIN")
        rows = db.execute("""
            WITH last AS (SELECT mission_id,max(id) AS last_id FROM agency_cycles GROUP BY mission_id),
            totals AS (
              SELECT c.mission_id, count(*) AS found,
                sum(CASE WHEN l.lifecycle_status IN ('new','queued','accepted') AND
                    l.last_contacted_at IS NULL AND o.lead_key IS NULL
                    AND (l.lifecycle_status='queued' OR NOT EXISTS (SELECT 1 FROM agency_missions z WHERE z.id=c.mission_id AND json_extract(z.spec,'$.auto_queue')=1)) AND NOT EXISTS (SELECT 1 FROM commercial_deployments d WHERE d.lead_key=a.lead_key) THEN 1 ELSE 0 END) AS fresh,
                sum(CASE WHEN p.state='in_review' AND l.lifecycle_status NOT IN ('hidden','ignored','won','lost')
                    AND coalesce(o.contact_state,'') NOT IN ('declined','opted_out')
                    AND NOT EXISTS (SELECT 1 FROM commercial_deployments d WHERE d.lead_key=a.lead_key)
                    THEN 1 ELSE 0 END) AS previews,
                sum(CASE WHEN (coalesce(w.notice,'')<>'' OR coalesce(a.preview_error,'')<>''
                    OR p.state='in_review' OR o.payment_state='awaiting_payment' OR (o.contact_state='approved' AND NOT EXISTS (SELECT 1 FROM local_chats lc WHERE lc.lead_key=a.lead_key AND lc.state='active')))
                    AND l.lifecycle_status NOT IN ('hidden','ignored','won','lost')
                    AND coalesce(o.contact_state,'') NOT IN ('declined','opted_out')
                    AND NOT EXISTS (SELECT 1 FROM commercial_deployments d WHERE d.lead_key=a.lead_key)
                    THEN 1 ELSE 0 END) AS pending
              FROM agency_candidates a JOIN agency_cycles c ON c.id=a.cycle_id
              JOIN leads l ON l.lead_key=a.lead_key
              LEFT JOIN commercial_orders o ON o.lead_key=a.lead_key
              LEFT JOIN whatsapp_threads w ON w.lead_key=a.lead_key
              LEFT JOIN production_requests p ON p.lead_key=a.lead_key AND p.mode='real' AND p.kind='site'
              GROUP BY c.mission_id)
            SELECT m.id,m.state,m.spec,m.created_at,c.id AS cycle,c.slot,c.started_at,c.state AS stage,c.note,
              r.run_status,coalesce(t.found,0) AS found,coalesce(t.fresh,0) AS fresh,
              coalesce(t.previews,0) AS previews,coalesce(t.pending,0) AS pending
            FROM agency_missions m LEFT JOIN last ON last.mission_id=m.id
            LEFT JOIN agency_cycles c ON c.id=last.last_id LEFT JOIN totals t ON t.mission_id=m.id
            LEFT JOIN research_runs r ON r.id=c.run_id ORDER BY m.created_at DESC
        """).fetchall()
        now = datetime.now()
        missions = []
        for row in rows:
            data = dict(row)
            spec = json.loads(data.pop("spec"))
            data.update(spec=spec, progress=director.progress.get(data["cycle"]))
            data["due"] = data["state"] == "active" and schedule_info(db,spec,now)["due"]
            missions.append(data)
        wa = db.execute("SELECT enabled,offer FROM whatsapp_preferences WHERE id=1").fetchone()
        attention = db.execute("""SELECT count(*) FROM whatsapp_threads t
            JOIN commercial_orders o USING(lead_key) JOIN leads l USING(lead_key)
            WHERE t.phone_id=? AND t.paused=1 AND t.notice IS NOT NULL
            AND o.contact_state NOT IN ('declined','opted_out')
            AND l.lifecycle_status NOT IN ('hidden','ignored','lost','won')""", (config.phone_id,)).fetchone()[0]
        queue = dict(db.execute("""SELECT q.state, count(*) FROM whatsapp_outbox q
            JOIN whatsapp_threads t USING(lead_key) WHERE t.phone_id=? AND q.kind='reply'
            AND (q.state='sending' OR (q.state='queued' AND q.expires>? AND t.paused=0))
            GROUP BY q.state""", (config.phone_id, int(tasks.clock().timestamp()))).fetchall())
        agent = preferences(db)
        channel = dict(configured=config.configured, enabled=bool(wa["enabled"]), offer=bool(wa["offer"].strip()),
                       attention=attention, queued=queue.get("queued", 0), sending=queue.get("sending", 0),
                       ai=agent["ai"], limit=agent["limit"], calls=usage(tasks)["calls"])
        feed = [dict(item) for item in db.execute("""
            SELECT * FROM (
                SELECT created_at AS at_time, 'director' AS role, 'Missão criada' AS label,
                       json_extract(spec,'$.segment') || ' · ' || json_extract(spec,'$.city') AS subject
                FROM agency_missions
                UNION ALL SELECT c.started_at,'search','Pesquisa iniciada',
                    json_extract(m.spec,'$.segment') || ' · ' || json_extract(m.spec,'$.city')
                    FROM agency_cycles c JOIN agency_missions m ON m.id=c.mission_id
                UNION ALL SELECT max(b.created_at),'analysis','Avaliação comercial registrada',
                    r.segment || ' · ' || r.city FROM commercial_assessments b
                    JOIN research_runs r ON r.id=b.run_id JOIN agency_cycles c ON c.run_id=r.id GROUP BY r.id
                UNION ALL SELECT e.created_at,'sales',CASE e.kind
                    WHEN 'reply' THEN 'Resposta recebida' WHEN 'interest' THEN 'Interesse registrado'
                    WHEN 'sent' THEN 'Contato confirmado' ELSE 'Saída registrada' END,l.name
                    FROM commercial_order_events e JOIN leads l USING(lead_key)
                    WHERE e.kind IN ('reply','interest','sent','outgoing')
                UNION ALL SELECT p.updated_at,'studio',CASE p.state WHEN 'approved' THEN 'Material aprovado'
                    WHEN 'in_review' THEN 'Material em revisão' WHEN 'waiting_human' THEN 'Produção aberta'
                    ELSE 'Alteração solicitada' END,l.name FROM production_requests p JOIN leads l USING(lead_key)
                    WHERE p.mode='real'
            ) ORDER BY julianday(at_time) DESC LIMIT 8""")]
    return dict(missions=missions, channel=channel, feed=feed, observed=stamp(tasks.clock()),
                ready=bool(director.thread and director.thread.is_alive() and not director.stop.is_set()),
                warning=director.warning, working=director.working,
                providers=[p for p in ('tavily','brave','gemini') if getattr(settings, p+'_api_key')])
