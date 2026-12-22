# -*- coding: utf-8 -*-
"""Throwaway sessions for the end-to-end test: a greeting plus one poisoned assistant message that copies the
STRUCTURE of the real incidents (content is placeholder text, no task context):

  s1  [step-start, reasoning(""), step-start, reasoning("..."), tool, step-finish]   "aborted attempt + retry"
  s2  [step-start, reasoning("")]                                                   whole message empty

Nothing else is written. Ids follow opencode's own scheme (prefix + 12 hex time head + 14 chars) and are derived
from the newest real id, so they sort before anything opencode creates afterwards.

usage: python test/e2e/seed_scratch.py seed|show|cleanup [--model kimi-coding/k3.1-pro] [--agent NAME]
"""
import argparse, json, os, re, sqlite3, sys, time

sys.stdout.reconfigure(encoding="utf-8")
PREFIX = "ses_guarde2e"
TITLE_PREFIX = "guard-e2e"
HEX = set("0123456789abcdef")


def db_path():
    return os.environ.get("OPENCODE_DB", os.path.expanduser("~/.local/share/opencode/opencode.db"))


def connect(readonly):
    return sqlite3.connect("file:" + db_path().replace("\\", "/") + ("?mode=ro" if readonly else "?mode=rw"), uri=True, timeout=60)


def head_of(con, prefix):
    """Newest real id head (first 12 hex chars after the prefix); real ids are time-ascending."""
    pattern = re.compile(r"^" + re.escape(prefix) + r"[0-9a-f]{12}[0-9A-Za-z]{14}$")
    table = "message" if prefix == "msg_" else "part"
    for (rid,) in con.execute("select id from %s order by time_created desc limit 3000" % table):
        if pattern.match(rid):
            return int(rid[len(prefix):len(prefix) + 12], 16)
    raise SystemExit("no standard %s id found in %s" % (prefix, db_path()))


def mkid(prefix, base, offset, salt):
    return "%s%03x%s" % (prefix, base + offset, salt)


def scratch_ids(con):
    return [r[0] for r in con.execute("select id from session where id like ? or title like ?", (PREFIX + "%", TITLE_PREFIX + "%"))]


def messages(con, sid):
    rows = list(con.execute("select id, time_created, data from message where session_id = ? order by time_created, rowid", (sid,)))
    counts = dict(con.execute("select message_id, count(*) from part where session_id = ? group by message_id", (sid,)))
    out = []
    for mid, created, raw in rows:
        data = json.loads(raw)
        error = data.get("error") if isinstance(data.get("error"), dict) else None
        text = "".join(json.loads(r[0]).get("text") or "" for r in con.execute("select data from part where message_id = ?", (mid,)))
        out.append((data.get("role"), counts.get(mid, 0), ((error.get("data") or {}).get("message") or "") if error else "", text.strip()[:30]))
    return out


def seed(model, agent):
    con = connect(False)
    existing = set(scratch_ids(con))
    todo = [(PREFIX + "s1", "s1"), (PREFIX + "s2", "s2")]
    todo = [item for item in todo if item[0] not in existing]
    if not todo:
        print("scratch sessions already present")
        return
    home = os.path.expanduser("~").replace("\\", "/")
    recent = con.execute("select project_id, path, agent from session where directory = ? order by time_created desc limit 1", (home,)).fetchone()
    project_id = recent[0] if recent else "global"
    path = recent[1] if recent else home.split(":/", 1)[-1]
    agent = agent or (recent[2] if recent and recent[2] else "build")
    base = max(head_of(con, "msg_"), head_of(con, "prt_"))
    now = int(time.time() * 1000)
    provider_id, model_id = model.split("/", 1)
    stamp = lambda t: {"start": t, "end": t}
    zero_tokens = {"input": 0, "output": 0, "reasoning": 0, "cache": {"read": 0, "write": 0}}
    shapes = {
        "s1": [{"type": "step-start"},
               {"type": "reasoning", "text": "", "time": stamp(now)},
               {"type": "step-start"},
               {"type": "reasoning", "text": "(test placeholder) answer the greeting.", "time": stamp(now)},
               {"type": "tool", "callID": "call_guarde2e_echo", "tool": "bash",
                "state": {"status": "completed", "input": {"command": "echo hi"}, "output": "hi", "title": "bash", "metadata": {}, "time": stamp(now)}},
               {"type": "step-finish", "reason": "tool-calls", "tokens": zero_tokens, "cost": 0}],
        "s2": [{"type": "step-start"},
               {"type": "reasoning", "text": "", "time": stamp(now)}],
    }
    columns = [r[1] for r in con.execute("PRAGMA table_info(session)")]
    try:
        con.execute("BEGIN IMMEDIATE")
        for index, (sid, tag) in enumerate(todo, 1):
            slot = 100 * index
            session = {"id": sid, "project_id": project_id, "slug": "guard-e2e-" + tag, "directory": home, "path": path,
                       "title": TITLE_PREFIX + " empty-reply-guard " + tag, "version": "", "share_url": None,
                       "summary_additions": 0, "summary_deletions": 0, "summary_files": 0, "summary_diffs": None, "metadata": None,
                       "cost": 0.0, "tokens_input": 0, "tokens_output": 0, "tokens_reasoning": 0, "tokens_cache_read": 0,
                       "tokens_cache_write": 0, "revert": None, "permission": None, "agent": agent,
                       "model": json.dumps({"id": model_id, "providerID": provider_id}),
                       "time_created": now, "time_updated": now}
            con.execute("insert into session (%s) values (%s)" % (",".join(c for c in columns if c in session),
                                                                 ",".join("?" for c in columns if c in session)),
                        [session[c] for c in columns if c in session])
            uid = mkid("msg_", base, slot + 10, "GUARD0USER0001")
            con.execute("insert into message (id, session_id, time_created, time_updated, data) values (?,?,?,?,?)",
                        (uid, sid, now, now, json.dumps({"role": "user", "time": {"created": now}, "agent": agent,
                                                          "model": {"providerID": provider_id, "modelID": model_id},
                                                          "summary": {"diffs": []}})))
            con.execute("insert into part (id, message_id, session_id, time_created, time_updated, data) values (?,?,?,?,?,?)",
                        (mkid("prt_", base, slot + 11, "GUARD0USER0001"), uid, sid, now, now,
                         json.dumps({"type": "text", "text": "Hello, this is a test greeting.", "time": stamp(now)})))
            pid = mkid("msg_", base, slot + 20, "GUARD0POISON01")
            con.execute("insert into message (id, session_id, time_created, time_updated, data) values (?,?,?,?,?)",
                        (pid, sid, now + 1, now + 2, json.dumps({"id": pid, "parentID": uid, "role": "assistant", "mode": agent,
                                                                  "agent": agent, "path": {"cwd": home, "root": "/"}, "cost": 0,
                                                                  "tokens": zero_tokens, "modelID": model_id, "providerID": provider_id,
                                                                  "time": {"created": now + 1, "completed": now + 2},
                                                                  "finish": "tool-calls" if tag == "s1" else "stop"})))
            for number, part in enumerate(shapes[tag]):
                con.execute("insert into part (id, message_id, session_id, time_created, time_updated, data) values (?,?,?,?,?,?)",
                            (mkid("prt_", base, slot + 21 + number, "GUARD0POIS%05d" % number), pid, sid, now + 1, now + 2,
                             json.dumps(part)))
            print("seeded %s (%d poisoned parts)" % (sid, len(shapes[tag])))
        con.execute("COMMIT")
    except Exception:
        con.execute("ROLLBACK")
        raise
    finally:
        con.close()


def show():
    con = connect(True)
    for sid in scratch_ids(con):
        print(sid)
        for number, (role, parts, error, text) in enumerate(messages(con, sid)):
            print("   [%d] %-9s parts=%-2d %s %s" % (number, role, parts, error[:70], text))
    con.close()


def cleanup():
    """Deletes ONLY the scratch sessions (id prefix or title prefix made by this script)."""
    con = connect(False)
    ids = scratch_ids(con)
    deleted = {}
    con.execute("BEGIN IMMEDIATE")
    tables = [name for (name,) in con.execute("select name from sqlite_master where type='table'")
              if any(r[1] == "session_id" for r in con.execute('PRAGMA table_info("%s")' % name))]
    for table in tables:
        deleted[table] = con.execute("delete from %s where session_id in (%s)" % (table, ",".join("?" * len(ids))), ids).rowcount if ids else 0
    if ids:
        deleted["session"] = con.execute("delete from session where id in (%s)" % ",".join("?" * len(ids)), ids).rowcount
    con.execute("COMMIT")
    print("scratch sessions removed:", ids, deleted)
    con.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("command", choices=["seed", "show", "cleanup"])
    parser.add_argument("--model", default="kimi-coding/k3.1-pro")
    parser.add_argument("--agent", default=None)
    args = parser.parse_args()
    {"seed": lambda: seed(args.model, args.agent), "show": show, "cleanup": cleanup}[args.command]()
