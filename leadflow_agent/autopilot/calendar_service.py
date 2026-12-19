"""Calendar windows are keyed by civil date, including explicitly advanced runs."""
import json
from pydantic import BaseModel, Field, ConfigDict
from datetime import datetime, timedelta, timezone
from .store import stamp, TaskConflict


def wall(spec, now):
    offset = spec.get('offset')
    if offset is None:
        return now.replace(tzinfo=None)
    return now.astimezone(timezone(timedelta(hours=offset))).replace(tzinfo=None)


def schedule_info(db, spec, now):
    current = wall(spec, now)
    key, hour = spec['id'], spec['hour']
    slots = {r[0] for r in db.execute("SELECT slot FROM agency_cycles WHERE mission_id=? ORDER BY id DESC LIMIT 9", (key,))}
    if hour is None:
        return {'due': not slots, 'slot':'once', 'next':'Agora' if not slots else '', 'missed':0}
    slot = current.date().isoformat()
    days = spec.get('days', list(range(7)))
    forced = db.execute("SELECT 1 FROM agency_slots WHERE mission_id=? AND slot=?", (key, slot)).fetchone()
    due = slot not in slots and (bool(forced) or current.weekday() in days and current.hour == hour)
    starts = db.execute("SELECT created_at FROM agency_missions WHERE id=?", (key,)).fetchone()
    start = wall(spec, datetime.fromisoformat(starts[0]).astimezone())
    missed, upcoming = 0, ''
    for i in range(-6, 8):
        dt = current.replace(hour=hour,minute=0,second=0,microsecond=0)+timedelta(days=i)
        if dt.weekday() not in days or dt.date().isoformat() in slots:
            continue
        end = dt + timedelta(hours=1)
        if start < end <= current:
            missed += 1
        if dt > current and not upcoming:
            upcoming = dt.strftime('%d/%m às %Hh')
    return {'due':due, 'slot':slot, 'next':'Na fila' if due else upcoming, 'missed':missed}


def advance_today(tasks, key):
    with tasks.transaction():
        db = tasks.conn
        row = db.execute("SELECT spec FROM agency_missions WHERE state='active' AND id=?", (key,)).fetchone()
        if not row:
            raise TaskConflict("Ative a missão antes de executar.")
        spec = json.loads(row[0])
        info = schedule_info(db, spec, datetime.now())
        slot = info['slot']
        if spec['hour'] is None or db.execute("SELECT 1 FROM agency_cycles WHERE mission_id=? AND slot=?", (key, slot)).fetchone():
            raise TaskConflict("Já existe um ciclo para esta data ou a busca é única.")
        db.execute("INSERT OR IGNORE INTO agency_slots VALUES(?,?,?)",(key,slot,stamp(tasks.clock())))



class Policy(BaseModel):
    model_config = ConfigDict(extra="forbid")
    tavily: int | None = Field(default=None,ge=0,le=100000)
    brave: int | None = Field(default=None,ge=0,le=100000)
    gemini: int | None = Field(default=None,ge=0,le=100000)
    tavily_rate: int = Field(default=0,ge=0,le=100000)
    brave_rate: int = Field(default=0,ge=0,le=100000)
    gemini_rate: int = Field(default=0,ge=0,le=100000)


def budget(tasks):
    db = tasks.conn
    day = stamp(tasks.clock())[:10]
    row = db.execute("SELECT body FROM mission_policy WHERE id=1").fetchone()
    policy = json.loads(row[0]) if row else Policy().model_dump()
    used = {'brave':0,'tavily':0,'gemini':0}
    for p,calls,ai in db.execute("SELECT provider,sum(calls),sum(ai) FROM mission_reservations WHERE day=? GROUP BY provider",(day,)):
        used[p] = calls
        used['gemini'] += ai
    return {'policy':policy,'used':used,'day':day}


def reserve(tasks, mission, cycle):
    status = budget(tasks)
    policy, used = status['policy'],status['used']
    llm = mission.llm_budget() if mission.ai else 0
    for name,n in ((mission.provider,mission.calls),('gemini',llm)):
        if n and policy[name] is not None and used[name]+n>policy[name]:
            return name
    tasks.conn.execute("INSERT INTO mission_reservations VALUES(?,?,?,?,?,?)",
                       (cycle,status['day'],mission.provider,mission.calls,llm,json.dumps(policy)))
    return None
