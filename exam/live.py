# -*- coding: utf-8 -*-
"""Live exam: write the sessions an examiner model specified into the real opencode database, continue each of them
through the real command line with real models, check the outcome, and remove the sessions again.

The examiner never saw the plugin source. Its sessions are materialised as the examiner wrote them; only missing
storage fields required by opencode's message schema and also written by real opencode (time/metadata/cost/tokens)
are backfilled. A "poisoned" session must get a normal reply although its history contains a content-less assistant
step; a "healthy" session must get a normal reply and must not be touched by the plugin. Every session is run with
every model given, so the plugin is cross-checked across model families.

Before any session is written the paper's usable cases are asked from the grader (spec D, narrowed plan):
  node exam/grade.mjs --exclude-invalid-cases --oracle <module> [--oracle <module>] --json <paper>
An inadmissible or disputed case is skipped; a paper with no usable case is not run (exit 3).

Verdict per graded run (spec D4): PASS, FAIL or INCONCLUSIVE. FAIL is attributed to the plugin only on a provider
rejection containing "must not be empty" or when a reply arrived and the plugin log disagrees with the session
kind. Anything else is INCONCLUSIVE and retried once; a run still INCONCLUSIVE after the retry BLOCKS the exam
(no verdict). Before the graded runs one healthy control run per model must pass, otherwise that model is BLOCKED
(spec D5). Session ids are deterministic per (paper, session, model) and cleanup deletes only the ids created by
this invocation, unless --keep (spec D6).

Exit codes: 0 every graded run PASS; 1 at least one FAIL; 2 usage error, missing or invalid paper, invalid live
sessions, or plugin missing; 3 BLOCKED or no usable case (no verdict).

  python exam/live.py exam/papers/<examiner>.json [--models a/b,c/d] [--keep] [--agent NAME] [--dry-run]
                     [--oracle module]...
"""
import argparse, copy, hashlib, importlib.util, json, os, re, shutil, sqlite3, subprocess, sys, time

sys.stdout.reconfigure(encoding="utf-8")
HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
_spec = importlib.util.spec_from_file_location("seed_scratch", os.path.join(REPO, "test", "e2e", "seed_scratch.py"))
seed_scratch = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(seed_scratch)
GUARD_LOG = os.environ.get("EMPTY_REPLY_GUARD_LOG", os.path.expanduser("~/.agents/logs/empty-reply-guard.log"))
INSTALLED = os.path.expanduser("~/.config/opencode/plugins/empty-reply-guard.js")
DEFAULT_MODELS = "kimi-coding/k3.1-pro,zhipu-coding/glm-5.4,deepseek/deepseek-flash"
NODE = shutil.which("node") or "node"
GRADE_JSON_ENV = "EMPTY_REPLY_GUARD_GRADER_JSON"          # test seam: a pre-recorded grade.mjs --json payload
DEFAULT_ORACLES = [os.path.join(HERE, "oracles", "kimi", "index.mjs"),
                   os.path.join(HERE, "oracles", "deepseek", "index.mjs")]
CONTROL_BASE = 900                                         # numbering slot of the preflight control sessions
CONTROL_SESSION = {
    "name": "control", "kind": "healthy", "new_user_message": "Reply with exactly: OK.",
    "history": [
        {"info": {"role": "user"}, "parts": [{"type": "text", "text": "Hello."}]},
        {"info": {"role": "assistant"}, "parts": [{"type": "step-start"}, {"type": "text", "text": "Hi."},
                                                    {"type": "step-finish", "reason": "stop"}]},
    ],
}


class GraderError(RuntimeError):
    pass


class AgentError(RuntimeError):
    pass


def session_id(paper_name, session_name, model):
    """D6: deterministic per (paper, session, model), so a crashed earlier attempt collides and is replaced."""
    return "ses_guarde2e" + hashlib.sha1(("%s|%s|%s" % (paper_name, session_name, model)).encode("utf-8")).hexdigest()[:17]


def materialise(paper_name, session, model, agent, number):
    """Write the examiner's history into opencode's session/message/part tables; returns the new session id.

    Rows of a stale session with the same deterministic id are deleted before insertion (D6). Every history
    timestamp is strictly in the past (D3): opencode orders messages by time_created, and a "future" history
    message sorts after the new user prompt, which then finds no pending prompt and the run ends at once with
    exit 0 and no reply (found with probe.py; it looked like a plugin failure).
    """
    con = seed_scratch.connect(False)
    try:
        sid = session_id(paper_name, session["name"], model)
        base = max(seed_scratch.head_of(con, "msg_"), seed_scratch.head_of(con, "prt_"))
        home = os.path.expanduser("~").replace("\\", "/")
        recent = con.execute("select project_id, path from session where directory = ? order by time_created desc limit 1", (home,)).fetchone()
        provider_id, model_id = model.split("/", 1)
        now = int(time.time() * 1000) - 60000 - number * 10
        columns = [r[1] for r in con.execute("PRAGMA table_info(session)")]
        row = {"id": sid, "project_id": recent[0] if recent else "global", "slug": "guard-e2e-%d" % number, "directory": home,
               "path": recent[1] if recent else home.split(":/", 1)[-1], "version": "",
               "title": "guard-e2e exam %s %s [%s]" % (paper_name, session["name"], model),
               "share_url": None, "summary_additions": 0, "summary_deletions": 0, "summary_files": 0, "metadata": None, "cost": 0.0,
               "tokens_input": 0, "tokens_output": 0, "tokens_reasoning": 0, "tokens_cache_read": 0, "tokens_cache_write": 0,
               "permission": None, "agent": agent, "model": json.dumps({"id": model_id, "providerID": provider_id}),
               "time_created": now, "time_updated": now}
        con.execute("BEGIN IMMEDIATE")
        con.execute("delete from part where session_id = ?", (sid,))       # a crashed earlier attempt may have left this
        con.execute("delete from message where session_id = ?", (sid,))     # deterministic scratch id behind
        con.execute("delete from session where id = ?", (sid,))
        con.execute("insert into session (%s) values (%s)" % (",".join(c for c in columns if c in row), ",".join("?" for c in columns if c in row)),
                    [row[c] for c in columns if c in row])
        slot, parent = 100 * number, None
        for index, message in enumerate(session["history"]):
            mid = seed_scratch.mkid("msg_", base, slot + 10 + 5 * index, "GUARDEXAM%05d" % index)
            role = message["info"]["role"]
            if role == "user":
                data = {"role": "user", "time": {"created": now + index}, "agent": agent,
                        "model": {"providerID": provider_id, "modelID": model_id}, "summary": {"diffs": []}}
                parent = mid
            else:
                data = {"id": mid, "parentID": parent, "role": "assistant", "mode": agent, "agent": agent,
                        "path": {"cwd": home, "root": "/"}, "cost": 0,
                        "tokens": {"input": 0, "output": 0, "reasoning": 0, "cache": {"read": 0, "write": 0}},
                        "modelID": model_id, "providerID": provider_id,
                        "time": {"created": now + index, "completed": now + index + 1}, "finish": "stop"}
                for key in ("summary", "mode"):            # only probes set these; examiner papers are validated to carry role alone
                    if key in message["info"]:
                        data[key] = message["info"][key]
            con.execute("insert into message (id, session_id, time_created, time_updated, data) values (?,?,?,?,?)",
                        (mid, sid, now + index, now + index, json.dumps(data)))
            for position, part in enumerate(message["parts"]):
                stored_part = copy.deepcopy(part)
                ts = now + index
                part_type = stored_part.get("type")
                if part_type == "tool" and isinstance(stored_part.get("state"), dict):
                    state = stored_part["state"]
                    state.setdefault("metadata", {})
                    state.setdefault("time", {"start": ts, "end": ts + 1})
                elif part_type == "step-finish":
                    stored_part.setdefault("tokens", {"total": 0, "input": 0, "output": 0, "reasoning": 0,
                                                      "cache": {"read": 0, "write": 0}})
                    stored_part.setdefault("cost", 0)
                elif part_type in ("text", "reasoning"):
                    stored_part.setdefault("time", {"start": ts, "end": ts + 1})
                con.execute("insert into part (id, message_id, session_id, time_created, time_updated, data) values (?,?,?,?,?,?)",
                            (seed_scratch.mkid("prt_", base, slot + 11 + 5 * index, "GUARDEXAMP%04d" % position), mid, sid, now + index, now + index,
                             json.dumps(stored_part)))
        con.execute("COMMIT")
        return sid
    except Exception:
        con.execute("ROLLBACK")
        raise
    finally:
        con.close()


def count_fixes(lines, sid):
    """Number of plugin log lines that show the plugin trimmed or removed something for `sid` (D4)."""
    return sum(1 for line in lines if sid in line and (" TRIM " in line or " REMOVE " in line))


def read_fixes(since, sid):
    """Return (fixes, log_exists) for the plugin log bytes appended since `since`."""
    if not os.path.exists(GUARD_LOG):
        return 0, False
    try:
        with open(GUARD_LOG, "rb") as handle:
            handle.seek(min(since, os.path.getsize(GUARD_LOG)))
            text = handle.read().decode("utf-8", errors="replace")
    except FileNotFoundError:
        return 0, False
    return count_fixes(text.splitlines(), sid), True


def run(exe, sid, model, agent, text):
    since = os.path.getsize(GUARD_LOG) if os.path.exists(GUARD_LOG) else 0
    started = time.time()
    try:
        proc = subprocess.run([exe, "run", "-s", sid, "-m", model, "--agent", agent, text], cwd=os.path.expanduser("~"),
                              capture_output=True, timeout=900)
        raw_out = proc.stdout.decode("utf-8", errors="replace") if isinstance(proc.stdout, bytes) else (proc.stdout or "")
        raw_err = proc.stderr.decode("utf-8", errors="replace") if isinstance(proc.stderr, bytes) else (proc.stderr or "")
        code, out, err = proc.returncode, raw_out.strip(), raw_err
    except subprocess.TimeoutExpired:
        code, out, err = "TIMEOUT", "", ""
    fixes, log_exists = read_fixes(since, sid)
    error = next((re.sub(r"\x1b\[[0-9;]*m", "", line).strip() for line in err.splitlines() if "must not be empty" in line), "")
    return {"exit": code, "seconds": round(time.time() - started), "reply": out[:30].replace("\n", " "),
            "replied": bool(out), "fixes": fixes, "error": error, "stderr": err, "log_exists": log_exists}


def classify_outcome(kind, outcome):
    """Spec D4: PASS, FAIL or INCONCLUSIVE for one run outcome. Returns (verdict, reason)."""
    if outcome.get("exit") == "TIMEOUT":
        return "INCONCLUSIVE", "time-out"
    if "must not be empty" in (outcome.get("stderr") or ""):
        return "FAIL", "provider rejected the request: must not be empty"
    replied = outcome.get("replied", bool(outcome.get("reply")))
    if not replied:
        return "INCONCLUSIVE", "exit %s without a reply and without a rejection" % outcome.get("exit")
    if not outcome.get("log_exists", False):
        return "INCONCLUSIVE", "missing plugin log"
    fixes = outcome.get("fixes", 0)
    if kind == "poisoned" and fixes <= 0:
        return "FAIL", "poisoned session: the plugin log shows no TRIM/REMOVE"
    if kind == "healthy" and fixes > 0:
        return "FAIL", "healthy session: the plugin log shows %d TRIM/REMOVE" % fixes
    if outcome.get("exit") != 0:
        return "INCONCLUSIVE", "exit %s after a reply" % outcome.get("exit")
    return "PASS", ""


def judge_run(kind, run_once):
    """Run once; retry an INCONCLUSIVE run once (D4). Returns verdict, attempts, reason and the last outcome."""
    outcome = run_once()
    verdict, reason = classify_outcome(kind, outcome)
    attempts = 1
    if verdict == "INCONCLUSIVE":
        outcome = run_once()
        verdict, reason = classify_outcome(kind, outcome)
        attempts = 2
    return {"verdict": verdict, "attempts": attempts, "reason": reason, "outcome": outcome}


def parse_json_output(text):
    """Return the first JSON object in `text`, or None. Tolerates notices printed around the object."""
    text = (text or "").strip()
    if not text:
        return None
    try:
        value = json.loads(text)
        return value if isinstance(value, dict) else None
    except ValueError:
        pass
    decoder = json.JSONDecoder()
    for index, char in enumerate(text):
        if char != "{":
            continue
        try:
            value, _end = decoder.raw_decode(text[index:])
        except ValueError:
            continue
        if isinstance(value, dict):
            return value
    return None


def grader_command(paper_path, oracles):
    command = [NODE, os.path.join(HERE, "grade.mjs"), "--exclude-invalid-cases"]
    for oracle in oracles:
        command += ["--oracle", oracle]
    return command + ["--json", paper_path]


def read_grader_json(paper_path, oracles, runner=None):
    """Ask the grader for its per-case verdicts (one call per paper); returns the parsed --json payload."""
    override = os.environ.get(GRADE_JSON_ENV)
    if override:
        with open(override, encoding="utf-8") as handle:
            payload = json.load(handle)
        if not isinstance(payload, dict):
            raise GraderError("%s does not hold a JSON object" % override)
        return payload
    runner = runner or subprocess.run
    try:
        proc = runner(grader_command(paper_path, oracles), cwd=REPO, capture_output=True, timeout=300)
    except (OSError, subprocess.SubprocessError) as error:
        raise GraderError("could not run grade.mjs: %s" % error)
    stdout = proc.stdout.decode("utf-8", errors="replace") if isinstance(proc.stdout, bytes) else (proc.stdout or "")
    stderr = proc.stderr.decode("utf-8", errors="replace") if isinstance(proc.stderr, bytes) else (proc.stderr or "")
    payload = parse_json_output(stdout)
    if payload is None:
        raise GraderError("grade.mjs --json printed no JSON object (exit %s): %s" % (proc.returncode, (stderr or stdout).strip()[-400:]))
    return payload


def select_usable_cases(payload, paper_path):
    """Spec 1: usable = admissible and not disputed. Returns (sorted usable indices, skipped entries)."""
    papers = payload.get("papers") if isinstance(payload, dict) else None
    if not isinstance(papers, list) or not papers:
        raise GraderError("grader JSON has no papers")
    target = os.path.normcase(os.path.abspath(str(paper_path)))
    wanted = os.path.splitext(os.path.basename(str(paper_path)))[0]
    entry = None
    for item in papers:
        if not isinstance(item, dict) or not isinstance(item.get("file"), str):
            continue
        file = item["file"]
        candidates = (os.path.normcase(os.path.abspath(file)), os.path.normcase(os.path.abspath(os.path.join(REPO, file))))
        if target in candidates or os.path.splitext(os.path.basename(file))[0] == wanted:
            entry = item
            break
    if entry is None:
        raise GraderError("grader JSON has no entry for %s" % os.path.basename(str(paper_path)))
    cases = entry.get("cases")
    if not isinstance(cases, list):
        raise GraderError("grader JSON entry has no cases list")
    usable, skipped = [], []
    for case in cases:
        if not isinstance(case, dict) or not isinstance(case.get("index"), int):
            continue
        if case.get("admissible") is True and case.get("disputed") is False:
            usable.append(case["index"])
        else:
            reason = "inadmissible" if case.get("admissible") is not True else "disputed"
            skipped.append({"index": case["index"], "reason": reason, "reasons": case.get("reasons") or []})
    return sorted(set(usable)), skipped


def validate_live(paper_path):
    """Spec D1: validate the paper's live sessions (B6-B8) through the single validator before anything is written."""
    try:
        proc = subprocess.run([NODE, os.path.join(HERE, "validate.mjs"), "--live", paper_path], cwd=REPO,
                              capture_output=True, timeout=120)
    except (OSError, subprocess.SubprocessError) as error:
        return False, "could not run validate.mjs: %s" % error
    stdout = proc.stdout.decode("utf-8", errors="replace") if isinstance(proc.stdout, bytes) else (proc.stdout or "")
    stderr = proc.stderr.decode("utf-8", errors="replace") if isinstance(proc.stderr, bytes) else (proc.stderr or "")
    return proc.returncode == 0 and "LIVE SESSIONS VALID" in stdout, (stdout + stderr).strip()


def resolve_agent(requested=None):
    """Spec D7: the agent is a primary agent taken from a root session, or given with --agent (compaction and
    sub-agent names are rejected). Read-only."""
    home = os.path.expanduser("~").replace("\\", "/")
    con = seed_scratch.connect(True)
    try:
        root_agents = {row[0] for row in con.execute(
            "select distinct agent from session where parent_id is null and agent is not null and agent != 'compaction'")}
        child_agents = {row[0] for row in con.execute(
            "select distinct agent from session where parent_id is not null and agent is not null")}
        if requested is not None:
            name = requested.strip()
            if not name:
                raise AgentError("--agent must not be blank")
            if name == "compaction":
                raise AgentError("--agent rejects the compaction agent")
            if name in child_agents and name not in root_agents:
                raise AgentError("--agent rejects sub-agent name %r (it appears only on child sessions)" % name)
            return name
        recent = con.execute("select agent from session where directory = ? and parent_id is null and agent is not null "
                             "and agent != 'compaction' order by time_created desc limit 1", (home,)).fetchone()
        return recent[0] if recent and recent[0] else "build"
    finally:
        con.close()


def cleanup_sessions(ids):
    """Spec D6: delete only the sessions of this invocation, by id (never by title or prefix)."""
    ids = sorted(set(ids))
    if not ids:
        return {}
    con = seed_scratch.connect(False)
    try:
        deleted = {}
        con.execute("BEGIN IMMEDIATE")
        tables = [name for (name,) in con.execute("select name from sqlite_master where type='table'")
                  if any(r[1] == "session_id" for r in con.execute('PRAGMA table_info("%s")' % name))]
        for table in tables:
            deleted[table] = con.execute("delete from %s where session_id in (%s)" % (table, ",".join("?" * len(ids))), ids).rowcount
        deleted["session"] = con.execute("delete from session where id in (%s)" % ",".join("?" * len(ids)), ids).rowcount
        con.execute("COMMIT")
        return deleted
    except Exception:
        con.execute("ROLLBACK")
        raise
    finally:
        con.close()


def opencode_exe():
    exe = os.environ.get("OPENCODE_EXE")
    if exe and os.path.exists(exe):
        return exe
    shim = shutil.which("opencode")
    if shim:
        candidate = os.path.join(os.path.dirname(shim), "node_modules", "opencode-ai", "node_modules",
                                 "opencode-windows-x64", "bin", "opencode.exe")
        return candidate if os.path.exists(candidate) else shim
    return None


def main(argv=None):
    parser = argparse.ArgumentParser()
    parser.add_argument("paper")
    parser.add_argument("--models", default=DEFAULT_MODELS)
    parser.add_argument("--agent", default=None)
    parser.add_argument("--keep", action="store_true", help="keep the exam sessions for inspection")
    parser.add_argument("--dry-run", action="store_true", help="print the plan only; send nothing, write nothing")
    parser.add_argument("--oracle", action="append", default=None,
                        help="reference implementation passed to grade.mjs (repeatable; default: kimi and deepseek)")
    args = parser.parse_args(argv)
    models = [item.strip() for item in args.models.split(",") if item.strip()]
    if not models:                                           # D2: empty model list is a usage error
        print("usage error: --models must name at least one model")
        return 2
    if not os.path.exists(INSTALLED):
        print("plugin is not installed at %s" % INSTALLED)
        return 2
    paper_path = os.path.abspath(args.paper)
    try:
        with open(paper_path, encoding="utf-8") as handle:
            paper = json.load(handle)
    except (OSError, ValueError) as error:
        print("paper error: %s: %s" % (args.paper, error))
        return 2
    if not isinstance(paper, dict) or not isinstance(paper.get("live_sessions"), list):
        print("paper error: %s has no live_sessions list" % args.paper)
        return 2
    ok, message = validate_live(paper_path)                  # D1: validate before anything is written
    if not ok:
        print("LIVE SESSIONS INVALID — nothing written, nothing run")
        if message:
            print(message)
        return 2
    paper_name = os.path.basename(paper_path)
    paper_name = paper_name[:-5] if paper_name.endswith(".json") else os.path.splitext(paper_name)[0]
    oracles = args.oracle if args.oracle else list(DEFAULT_ORACLES)
    try:
        payload = read_grader_json(paper_path, oracles)
        usable, skipped = select_usable_cases(payload, paper_path)
    except (GraderError, OSError, ValueError) as error:
        print("grader error: %s" % error)
        return 2
    total_cases = len(paper.get("cases") or [])
    print("paper: %s | usable cases: %d/%d | %d skipped | models: %s" % (paper_name, len(usable), total_cases, len(skipped), models))
    if skipped:
        print("skipped cases: " + ", ".join("%d (%s)" % (item["index"], item["reason"]) for item in skipped))
    if not usable:                                           # 1: a paper with no usable case is not run
        print("no usable case in %s: paper not run" % paper_name)
        return 3
    try:
        agent = resolve_agent(args.agent)                    # D7 (read-only)
    except (AgentError, sqlite3.Error) as error:
        print("agent error: %s" % error)
        return 2
    plan = [(session["name"], session["kind"], model) for session in paper["live_sessions"] for model in models]
    print("sessions: %s | models: %s | agent: %s" % ([s["name"] + ":" + s["kind"] for s in paper["live_sessions"]], models, agent))
    if args.dry_run:                                         # 3: print the plan; no request, no database write
        print("PLAN (dry run): %d graded runs (3 sessions x %d models) + %d healthy control runs"
              % (len(plan), len(models), len(models)))
        for number, (name, kind, model) in enumerate(plan, 1):
            print("  %2d. %-8s %-38s model=%s" % (number, kind, name, model))
        for model in models:
            print("  control: healthy control run                    model=%s" % model)
        print("DRY RUN: %d usable cases, no request sent, no database write, no session created" % len(usable))
        return 0
    bad = [model for model in models if "/" not in model]
    if bad:
        print("usage error: model must be provider/model: %s" % ", ".join(bad))
        return 2
    exe = opencode_exe()
    if not exe:
        print("opencode executable not found; set OPENCODE_EXE")
        return 2
    created = []

    def remember(sid):
        if sid not in created:
            created.append(sid)

    results = []
    try:
        blocked_models = {}
        for index, model in enumerate(models):               # D5: one healthy control run per model first
            sid = materialise(paper_name, CONTROL_SESSION, model, agent, CONTROL_BASE + index)
            remember(sid)
            outcome = run(exe, sid, model, agent, CONTROL_SESSION["new_user_message"])
            control_ok = outcome["exit"] == 0 and outcome["replied"]
            print("PREFLIGHT model=%-28s exit=%-7s reply=%-14r -> %s"
                  % (model, outcome["exit"], outcome["reply"], "PASS" if control_ok else "BLOCKED"))
            if not control_ok:
                blocked_models[model] = "healthy control run failed (exit=%s, reply=%r)" % (outcome["exit"], outcome["reply"])
        number = 0
        for session in paper["live_sessions"]:
            for model in models:
                number += 1
                if model in blocked_models:
                    results.append({"session": session["name"], "kind": session["kind"], "model": model,
                                    "verdict": "BLOCKED", "attempts": 0, "reason": blocked_models[model]})
                    print("BLOCKED  %-8s %-38s model=%-28s reason=%s"
                          % (session["kind"], session["name"][:38], model, blocked_models[model]))
                    continue

                def run_once(session=session, model=model, number=number):
                    sid = materialise(paper_name, session, model, agent, number)
                    remember(sid)
                    return run(exe, sid, model, agent, session["new_user_message"])

                judged = judge_run(session["kind"], run_once)        # D4: retry an INCONCLUSIVE run once
                outcome = judged["outcome"]
                verdict = "BLOCKED" if judged["verdict"] == "INCONCLUSIVE" else judged["verdict"]
                results.append({"session": session["name"], "kind": session["kind"], "model": model, "verdict": verdict,
                                "attempts": judged["attempts"], "reason": judged["reason"], "outcome": outcome})
                print("%-8s %-8s %-38s model=%-28s exit=%-7s reply=%-14r fixes=%d attempts=%d %s"
                      % (verdict, session["kind"], session["name"][:38], model, outcome["exit"], outcome["reply"],
                         outcome["fixes"], judged["attempts"], judged["reason"]))
    finally:                                                          # D6: materialisation and runs wrapped in try/finally
        if args.keep:
            print("kept sessions: %s" % created)
        else:
            cleanup_sessions(created)
            print("removed %d session(s) created by this run" % len(created))
    passed = sum(1 for item in results if item["verdict"] == "PASS")
    failed = [item for item in results if item["verdict"] == "FAIL"]
    blocked = [item for item in results if item["verdict"] == "BLOCKED"]
    expected = 3 * len(models)                                   # D1: success needs exactly 3 x models runs
    print("LIVE EXAM %s: %d graded runs, %d PASS, %d FAIL, %d BLOCKED (required %d)"
          % (paper_name, len(results), passed, len(failed), len(blocked), expected))
    if failed:
        print("EXAM: PLUGIN FAILED (%d run(s))" % len(failed))
        return 1
    if blocked or len(results) != expected or passed != expected:
        print("EXAM: BLOCKED — no verdict")
        return 3
    print("EXAM: ALL PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
