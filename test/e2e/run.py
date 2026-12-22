# -*- coding: utf-8 -*-
"""End-to-end test: a user types a message into a session that carries a dead assistant step, with the real
opencode command line, the real config and plugins, and a real model that rejects empty assistant messages.

Cases (all through `opencode run`, exactly what a user's session does):
  s1    session holding an "aborted attempt + retry" message   -> before the plugin: HTTP 400 "must not be empty"
  s2    session holding a whole-empty message                  -> before the plugin: HTTP 400 "must not be empty"
  fresh a brand-new healthy session                            -> control: normal use must be unaffected
Pass criteria per case: exit code 0, a non-empty reply, and the plugin log agrees (TRIM/REMOVE lines for s1/s2,
no TRIM/REMOVE line for the fresh session).

Prerequisites: the plugin installed (python install.py) and a model that rejects empty assistant messages
(default kimi-coding/k3.1-pro). Scratch sessions are created by seed_scratch.py and removed afterwards; only rows
with the scratch id/title prefix are ever deleted.

usage: python test/e2e/run.py [all|poisoned <s1|s2>|fresh] [--model provider/model] [--agent NAME] [--keep]
"""
import argparse, importlib.util, json, os, re, sqlite3, subprocess, sys, time

sys.stdout.reconfigure(encoding="utf-8")
HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location("seed_scratch", os.path.join(HERE, "seed_scratch.py"))
seed_scratch = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(seed_scratch)
GUARD_LOG = os.environ.get("EMPTY_REPLY_GUARD_LOG", os.path.expanduser("~/.agents/logs/empty-reply-guard.log"))
INSTALLED = os.path.expanduser("~/.config/opencode/plugins/empty-reply-guard.js")
PROMPT = "Reply with exactly: OK. Do not call any tools."
HEALTHY_TITLE = seed_scratch.TITLE_PREFIX + "-healthy"


def opencode_exe():
    exe = os.environ.get("OPENCODE_EXE")
    if exe and os.path.exists(exe):
        return exe
    import shutil
    shim = shutil.which("opencode")
    if shim:
        candidate = os.path.join(os.path.dirname(shim), "node_modules", "opencode-ai", "node_modules", "opencode-windows-x64", "bin", "opencode.exe")
        return candidate if os.path.exists(candidate) else shim
    raise SystemExit("opencode executable not found; set OPENCODE_EXE")


def guard_tail(since):
    if not os.path.exists(GUARD_LOG):
        return []
    with open(GUARD_LOG, "rb") as handle:
        handle.seek(min(since, os.path.getsize(GUARD_LOG)))
        return handle.read().decode("utf-8", errors="replace").splitlines()


def session_agent(sid):
    con = seed_scratch.connect(True)
    try:
        row = con.execute("select agent from session where id = ?", (sid,)).fetchone()
        return row[0] if row else None
    finally:
        con.close()


def run_case(exe, case, model, agent):
    fresh = case == "fresh"
    sid = None if fresh else seed_scratch.PREFIX + case
    cmd = [exe, "run", "-m", model]
    if fresh:
        cmd += ["--title", HEALTHY_TITLE]
        if agent:
            cmd += ["--agent", agent]
    else:
        cmd += ["-s", sid, "--agent", agent or session_agent(sid) or "build"]
    cmd.append(PROMPT)
    since = os.path.getsize(GUARD_LOG) if os.path.exists(GUARD_LOG) else 0
    started = time.time()
    proc = subprocess.run(cmd, cwd=os.path.expanduser("~"), capture_output=True, timeout=900)
    reply = proc.stdout.decode("utf-8", errors="replace").strip()
    error = next((re.sub(r"\x1b\[[0-9;]*m", "", line) for line in proc.stderr.decode("utf-8", errors="replace").splitlines()
                  if "must not be empty" in line or "Error" in line), "")
    if fresh:
        con = seed_scratch.connect(True)
        row = con.execute("select id from session where title = ? order by time_created desc limit 1", (HEALTHY_TITLE,)).fetchone()
        con.close()
        sid = row[0] if row else ""
    tail = guard_tail(since)
    lines = [line for line in tail if sid and sid in line]
    fixes = [line for line in lines if " TRIM " in line or " REMOVE " in line]
    hook_ran = bool(lines) or any(" CALL " in line for line in tail)
    passed = proc.returncode == 0 and bool(reply) and (len(fixes) == 0 if fresh else len(fixes) > 0)
    return {"case": case, "session": sid, "exit": proc.returncode, "seconds": round(time.time() - started),
            "reply": reply[:40].replace("\n", " "), "error": error[:90], "fixes": len(fixes), "hook_ran": hook_ran, "passed": passed}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("command", nargs="?", default="all", choices=["all", "poisoned", "fresh"])
    parser.add_argument("tag", nargs="?", default="s1", choices=["s1", "s2"])
    parser.add_argument("--model", default="kimi-coding/k3.1-pro")
    parser.add_argument("--agent", default=None)
    parser.add_argument("--keep", action="store_true", help="keep the scratch sessions for inspection")
    args = parser.parse_args()
    if not os.path.exists(INSTALLED):
        print("plugin is not installed at %s (python install.py)" % INSTALLED)
        return 2
    exe = opencode_exe()
    if args.command == "all":
        seed_scratch.seed(args.model, args.agent)
        cases = ["s1", "s2", "fresh"]
    else:
        cases = ["fresh"] if args.command == "fresh" else [args.tag]
    results = []
    for case in cases:
        try:
            result = run_case(exe, case, args.model, args.agent)
        except subprocess.TimeoutExpired:
            result = {"case": case, "session": "-", "exit": "TIMEOUT", "seconds": "-", "reply": "", "error": "", "fixes": 0, "hook_ran": False, "passed": False}
        results.append(result)
        print("%(case)-5s exit=%(exit)s %(seconds)ss reply=%(reply)r fixes_in_plugin_log=%(fixes)d hook_ran=%(hook_ran)s %(error)s -> %(passed)s" % result)
    if args.command == "all" and not args.keep:
        seed_scratch.cleanup()
    ok = all(item["passed"] for item in results)
    print("END-TO-END:", "PASS" if ok else "FAIL")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
