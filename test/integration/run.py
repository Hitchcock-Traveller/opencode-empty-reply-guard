# -*- coding: utf-8 -*-
"""Integration test: does the plugin cooperate with opencode's real plugin loader and start-up flow?

A fresh `opencode run` process is started against a throwaway config / data / state / cache dir and an empty
project dir (XDG_* + OPENCODE_CONFIG_DIR), with every *API_KEY*/*TOKEN*/*SECRET* env var stripped, the live
model-index fetch disabled, and a dummy provider that points at a closed port. Nothing of the user's real config,
plugins, sessions or logs is read for config or written to.

What is compared (same procedure, three plugin variants):
  none   : no plugin                              -> control
  fixed  : this repo's empty-reply-guard.js       -> must behave exactly like the control (reaches the prompt
                                                     loop, no "failed to load plugin"), and must log LOADED
  broken : the plugin plus one extra named function export -> negative control: opencode 1.19.5 calls every
            exported function as a plugin entry, so this variant must die before the prompt loop
The hook itself is only invoked once a model call is about to happen, which this key-less environment never
reaches; that part is covered by the end-to-end test (test/e2e/run.py).

usage: python test/integration/run.py [--variants none,fixed,broken] [--skip-cleanup]
exit code: 0 when every expectation holds
"""
import argparse, glob, json, os, re, shutil, sqlite3, subprocess, sys, tempfile, time

sys.stdout.reconfigure(encoding="utf-8")
REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
PLUGIN = os.path.join(REPO, "empty-reply-guard.js")
SCRATCH_PARENT = os.path.join(tempfile.gettempdir(), "opencode-empty-reply-guard")
REAL_DB = os.environ.get("OPENCODE_DB", os.path.expanduser("~/.local/share/opencode/opencode.db"))
BROKEN_SUFFIX = "\n// negative control: an extra named function export; opencode 1.19.5 calls it as a plugin entry\nexport const __helper = (x) => { for (const part of x.parts) void part; return {}; };\n"


def opencode_exe():
    exe = os.environ.get("OPENCODE_EXE")
    if exe and os.path.exists(exe):
        return exe
    shim = shutil.which("opencode")
    if shim:
        cand = os.path.join(os.path.dirname(shim), "node_modules", "opencode-ai", "node_modules", "opencode-windows-x64", "bin", "opencode.exe")
        if os.path.exists(cand):
            return cand
        return shim
    raise SystemExit("opencode executable not found; set OPENCODE_EXE")


def rm_tree(path):
    """Long-path aware removal (the throwaway cache holds an npm tree that exceeds MAX_PATH)."""
    try:
        shutil.rmtree("\\\\?\\" + os.path.abspath(path))
        return True
    except OSError as error:
        print("  could not remove %s: %s" % (path, error))
        return False


TEST_SESSION_ID_PREFIX = "ses_guardtest"


def real_sessions():
    """Count only sessions this test itself could have left in the real DB: directory inside SCRATCH_PARENT
    (where run_variant puts every variant's project dir), or an id carrying TEST_SESSION_ID_PREFIX.
    Sessions created by other open opencode windows are ignored so concurrent activity cannot cause false alarms,
    while a leaked session of this test still changes the count and fails real_sessions_unchanged."""
    con = sqlite3.connect("file:" + REAL_DB.replace("\\", "/") + "?mode=ro", uri=True, timeout=30)
    try:
        rows = con.execute("select id, directory from session").fetchall()
    finally:
        con.close()
    scratch_prefix = os.path.normcase(os.path.normpath(SCRATCH_PARENT)) + os.sep
    count = 0
    for sid, directory in rows:
        norm_dir = os.path.normcase(os.path.normpath(directory)) if directory else ""
        if (norm_dir and norm_dir.startswith(scratch_prefix)) or (isinstance(sid, str) and sid.startswith(TEST_SESSION_ID_PREFIX)):
            count += 1
    return count


def run_variant(exe, variant):
    root = os.path.join(SCRATCH_PARENT, "iso-%s-%d" % (variant, int(time.time())))
    for sub in ("config/plugins", "data", "state", "cache", "xdg-config", "project"):
        os.makedirs(os.path.join(root, sub))
    if variant != "none":
        source = open(PLUGIN, encoding="utf-8").read() + (BROKEN_SUFFIX if variant == "broken" else "")
        with open(os.path.join(root, "config", "plugins", "empty-reply-guard.js"), "w", encoding="utf-8") as handle:
            handle.write(source)
    with open(os.path.join(root, "config", "opencode.json"), "w", encoding="utf-8") as handle:
        json.dump({"provider": {"openai": {"options": {"baseURL": "http://127.0.0.1:9/v1", "apiKey": "not-a-key"},
                                             "models": {"gpt-4o": {"name": "gpt-4o"}}}},
                   "model": "openai/gpt-4o", "autoupdate": False}, handle)
    env = {k: v for k, v in os.environ.items() if not re.search(r"API_KEY|TOKEN|SECRET|PASSWORD", k, re.I)}
    env.update({"OPENCODE_CONFIG_DIR": os.path.join(root, "config"), "XDG_DATA_HOME": os.path.join(root, "data"),
                "XDG_STATE_HOME": os.path.join(root, "state"), "XDG_CACHE_HOME": os.path.join(root, "cache"),
                # the global config folder too, so the user's real config and real plugins/ folder are not loaded
                "XDG_CONFIG_HOME": os.path.join(root, "xdg-config"),
                "OPENCODE_DISABLE_PROJECT_CONFIG": "1", "OPENCODE_DISABLE_DEFAULT_PLUGINS": "1",
                "OPENCODE_DISABLE_AUTOUPDATE": "1",
                # use opencode's bundled model list: the live models.dev index changes over time (gpt-4o vanished
                # from it) and costs a minute of network waiting in every throwaway cache
                "OPENCODE_DISABLE_MODELS_FETCH": "1", "EMPTY_REPLY_GUARD_LOG": os.path.join(root, "guard.log"),
                "NO_COLOR": "1"})
    sessions_before = real_sessions()
    started = time.time()
    timed_out = False
    cmd = [exe, "run", "hi", "--model", "openai/gpt-4o"]
    if os.environ.get("GUARD_TEST_DEBUG"):
        cmd += ["--print-logs", "--log-level", "DEBUG"]
    try:
        proc = subprocess.run(cmd, cwd=os.path.join(root, "project"),
                              env=env, capture_output=True, timeout=400)
        exit_code = proc.returncode
    except subprocess.TimeoutExpired:
        exit_code, timed_out = "TIMEOUT", True
    iso_log = os.path.join(root, "data", "opencode", "log", "opencode.log")
    log_lines = open(iso_log, encoding="utf-8", errors="replace").read().splitlines() if os.path.exists(iso_log) else []
    guard_log_path = os.path.join(root, "guard.log")
    guard_log = open(guard_log_path, encoding="utf-8").read() if os.path.exists(guard_log_path) else ""
    result = {
        "variant": variant,
        "root": root,
        "stderr": [re.sub(r"\x1b\[[0-9;]*m", "", line) for line in proc.stderr.decode("utf-8", errors="replace").splitlines() if line.strip()] if not timed_out else [],
        "exit": exit_code,
        "seconds": round(time.time() - started),
        "timed_out": timed_out,
        "log_lines": len(log_lines),
        "log_tail": log_lines[-8:],
        "reached_prompt_loop": any("message=loop" in line for line in log_lines),
        "failed_to_load": any("failed to load plugin" in line for line in log_lines),
        "guard_loaded": " LOADED " in guard_log,
        "real_sessions_unchanged": real_sessions() == sessions_before,
        "isolated_db": os.path.exists(os.path.join(root, "data", "opencode", "opencode.db")),
    }
    return result, root


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--variants", default="none,fixed,broken")
    parser.add_argument("--skip-cleanup", action="store_true", help="keep the throwaway dirs for inspection")
    parser.add_argument("--verbose", action="store_true", help="also print stderr and the tail of the isolated log for passing runs")
    args = parser.parse_args()
    exe = opencode_exe()
    print("plugin under test:", PLUGIN)
    print("opencode:", exe, "|", subprocess.run([exe, "--version"], capture_output=True, text=True).stdout.strip())
    if not args.skip_cleanup:
        for old in glob.glob(os.path.join(SCRATCH_PARENT, "iso-*")):
            rm_tree(old)
    results, ok = [], True
    for variant in args.variants.split(","):
        result, root = run_variant(exe, variant.strip())
        results.append(result)
        if variant == "none":
            expect = result["reached_prompt_loop"] and not result["timed_out"] and not result["guard_loaded"]
        elif variant == "fixed":
            expect = (result["reached_prompt_loop"] and not result["failed_to_load"] and result["guard_loaded"]
                      and not result["timed_out"])
        else:
            expect = (not result["reached_prompt_loop"]) or result["failed_to_load"]
        result["expectation_met"] = bool(expect)
        result["real_sessions_unchanged"] = result["real_sessions_unchanged"] and result["isolated_db"]
        ok = ok and expect and result["real_sessions_unchanged"]
        print("%(variant)-7s exit=%(exit)s %(seconds)ss log_lines=%(log_lines)d reached_prompt_loop=%(reached_prompt_loop)s "
              "failed_to_load=%(failed_to_load)s guard_loaded=%(guard_loaded)s real_data_untouched=%(real_sessions_unchanged)s "
              "-> %(expectation_met)s" % result)
        if not expect or args.verbose:
            print("   --- stderr ---")
            shown = 0
            for line in result["stderr"]:
                if shown >= 14 and not re.search(r"error|Error|fail|plugin|empty-reply", line):
                    continue
                if re.search(r"evaluated permission|touching file|resolved path", line):
                    continue
                shown += 1
                if shown <= 60:
                    print("   " + line[:300])
            print("   --- last isolated log lines ---")
            for line in result["log_tail"]:
                print("   " + line[:220])
        if not args.skip_cleanup:
            rm_tree(root)
    print("INTEGRATION:", "PASS" if ok else "FAIL")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
