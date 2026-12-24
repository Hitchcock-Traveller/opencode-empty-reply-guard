# -*- coding: utf-8 -*-
"""Ask examiner models (other model families, blind: they get exam_brief.md only, never the plugin source) to write
an exam paper, save it, and check that it is well-formed enough to be graded. Well-formedness only: whether the
expected outputs are RIGHT is exactly what the exam is about and is not judged here.

  python exam/ask_examiners.py detach             # one detached process per cloud examiner (Kimi, DeepSeek, MiniMax)
  python exam/ask_examiners.py status             # show their logs / results
  python exam/ask_examiners.py one <name>         # one cloud examiner in the foreground
  python exam/ask_examiners.py local              # local Ollama models, one after another
  python exam/ask_examiners.py validate <name>    # re-run the format check on a saved paper

API keys are read from the environment and never printed or saved.
"""
import io, json, os, re, subprocess, sys, time, urllib.error, urllib.request

sys.stdout.reconfigure(encoding="utf-8")
HERE = os.path.dirname(os.path.abspath(__file__))
BRIEF = os.path.join(HERE, "exam_brief.md")
PAPERS = os.path.join(HERE, "papers")
CLOUD = {  # name: (kind, url, model, key env var, temperature)
    "kimi-k3.1-pro": ("openai", "https://api.kimi.com/coding/v1/chat/completions", "k3.1-pro", "KIMI_CODING_API_KEY", 1.0),
    "deepseek-v4-pro": ("openai", "https://api.deepseek.com/chat/completions", "deepseek-v4-pro", "DEEPSEEK_API_KEY", 0.3),
    "minimax-m4": ("anthropic", "https://api.minimax.cn/anthropic/v1/messages", "MiniMax-M4", "MINIMAX_API_KEY", 0.3),
    "minimax-m4-chunked": ("anthropic", "https://api.minimax.cn/anthropic/v1/messages", "MiniMax-M4", "MINIMAX_API_KEY", 0.3),
    # Kimi's gateway cuts a request off after 300 s; twelve cases of parts 2 and 3 took longer, so it gets the small
    # chunks as well (the first attempt under "kimi-k3.1-pro" keeps its finished part 1 as a record).
    "kimi-k3.1-pro-chunked": ("openai", "https://api.kimi.com/coding/v1/chat/completions", "k3.1-pro", "KIMI_CODING_API_KEY", 1.0),
    # the fast variant of the same Kimi model, for review requests that must answer within the 300 s gateway limit
    "kimi-k3.1-pro-highspeed": ("openai", "https://api.kimi.com/coding/v1/chat/completions", "k3.1-pro-highspeed", "KIMI_CODING_API_KEY", 1.0),
}
LOCAL = ["qwen3.5:9b", "gemma4:12b", "gpt-oss:20b"]
# One response is not enough for a whole paper (a first attempt was cut off at 30k tokens), so every examiner
# answers in three requests; the parts are merged into one paper.
PARTS = [
    'THIS REQUEST IS PART 1 OF 3. Deliver only `cases` number 1 to 12 of your paper, covering coverage items 1 to 5 '
    '(several messages per case, realistic shapes). Use compact JSON (no indentation). Output one JSON object shaped '
    '{"cases": [...]} and nothing else.',
    'THIS REQUEST IS PART 2 OF 3. Deliver only `cases` number 13 to 24 of your paper, covering coverage items 6 to 10. '
    'Case names must not start with "case-1" (part 1 used those). Use compact JSON (no indentation). Output one JSON '
    'object shaped {"cases": [...]} and nothing else.',
    'THIS REQUEST IS PART 3 OF 3. Deliver `cases` number 25 to 30 or more, covering coverage items 11 and 12, PLUS the '
    'complete `live_sessions` (exactly three) and the final `examiner_note`. Case names must start with "c3-". Use compact '
    'JSON (no indentation). Output one JSON object shaped {"examiner_note": "...", "cases": [...], "live_sessions": [...]} '
    'and nothing else.',
]
# MiniMax-M4 writes far more per case (it fills in every optional field) and ran out of its output budget at case 10,
# so it gets the same exam in six smaller requests.
MINIMAX_PLAN = [("cases 1 to 5", "coverage items 1 and 2"), ("cases 6 to 10", "coverage items 3 and 4"),
                ("cases 11 to 15", "coverage items 5 and 6"), ("cases 16 to 20", "coverage items 7 and 8"),
                ("cases 21 to 25", "coverage items 9 and 10")]


def parts_for(name):
    if "chunked" not in name:
        return PARTS
    out = []
    for index, (which, cover) in enumerate(MINIMAX_PLAN, 1):
        out.append('THIS REQUEST IS PART %d OF 7. Deliver only %s of your paper (%s). Keep every case small: at most 4 '
                   'messages and at most 8 parts per message, and omit optional fields such as sessionID, messageID, time, '
                   'cost and tokens. Case names must start with "p%d-". Use compact JSON (no indentation). Output one JSON '
                   'object shaped {"cases": [...]} and nothing else.' % (index, which, cover, index))
    out.append('THIS REQUEST IS PART 6 OF 7. Deliver cases 26 to 30 or more (coverage items 11 and 12), kept small as '
               'before and named with prefix "p6-". Use compact JSON (no indentation). Output one JSON object shaped '
               '{"cases": [...]} and nothing else.')
    out.append('THIS REQUEST IS PART 7 OF 7. Deliver ONLY the complete `live_sessions` (exactly three: two poisoned, one '
               'healthy, kept small) and the `examiner_note`. Use compact JSON (no indentation). Output one JSON object '
               'shaped {"examiner_note": "...", "cases": [], "live_sessions": [...]} and nothing else.')
    return out


def call_cloud_once(name, prompt, timeout):
    kind, url, model, env, temperature = CLOUD[name]
    key = os.environ.get(env, "")
    if not key:
        return None, "key env %s not set" % env
    try:
        if kind == "openai":
            body = {"model": model, "messages": [{"role": "user", "content": prompt}], "temperature": temperature, "max_tokens": 32000}
            headers = {"Content-Type": "application/json", "Authorization": "Bearer " + key}
        else:
            body = {"model": model, "max_tokens": 32000, "temperature": temperature, "messages": [{"role": "user", "content": prompt}]}
            headers = {"Content-Type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01"}
        request = urllib.request.Request(url, data=json.dumps(body).encode("utf-8"), method="POST", headers=headers)
        with urllib.request.urlopen(request, timeout=timeout) as response:
            data = json.loads(response.read().decode("utf-8", errors="replace"))
        if kind == "openai":
            choice = data["choices"][0]
            text, meta = (choice["message"].get("content") or "").strip(), "finish=%s" % choice.get("finish_reason")
        else:
            text = "".join(block.get("text") or "" for block in data.get("content", []) if block.get("type") == "text").strip()
            meta = "stop=%s" % data.get("stop_reason")
        return (text or None), meta if text else "EMPTY content (%s)" % meta
    except urllib.error.HTTPError as error:
        return None, "HTTP %s %s" % (error.code, error.read().decode("utf-8", errors="replace")[:200])
    except Exception as error:  # network / format problems are reported, never fatal for the other examiners
        return None, "%s: %s" % (type(error).__name__, error)


TRANSIENT = ("HTTP 5", "HTTP 429", "timed out", "Timeout", "RemoteDisconnected", "URLError", "ConnectionReset", "IncompleteRead")


def call_cloud(name, prompt, timeout):
    """call_cloud_once with up to 3 attempts on transient failures (gateway time-outs, rate limits, dropped connections)."""
    text, status = None, ""
    for attempt in range(1, 4):
        text, status = call_cloud_once(name, prompt, timeout)
        if text or not any(mark in status for mark in TRANSIENT):
            break
        print("%-16s attempt %d failed (%s); retrying" % (name, attempt, status.replace("\n", " ")[:80]), flush=True)
        time.sleep(15 * attempt)
    return text, status


def call_local(model, prompt, timeout):
    body = {"model": model, "messages": [{"role": "user", "content": prompt}], "stream": False, "format": "json",
            "options": {"temperature": 0.3, "num_ctx": 32768, "num_predict": 16000}}
    request = urllib.request.Request("http://127.0.0.1:11434/api/chat", data=json.dumps(body).encode("utf-8"),
                                     method="POST", headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            data = json.loads(response.read().decode("utf-8", errors="replace"))
        text = ((data.get("message") or {}).get("content") or "").strip()
        return (text or None), "done=%s" % data.get("done_reason") if text else "EMPTY content"
    except Exception as error:
        return None, "%s: %s" % (type(error).__name__, error)


def extract_json(text):
    """Strict: the first balanced JSON object that parses, trying the longest candidates first. Near-JSON from a
    model is NOT repaired by guessing — a guess can silently corrupt a valid document — it is reported as unusable."""
    start = text.find("{")
    if start < 0:
        return None
    for end in range(len(text), start, -1):
        if text[end - 1] == "}":
            try:
                return json.loads(text[start:end])
            except ValueError:
                continue
    return None


# ---------- well-formedness (format only) ----------

def is_content(part):
    if not isinstance(part, dict):
        return False
    kind = part.get("type")
    if kind == "text":
        return isinstance(part.get("text"), str) and bool(part["text"].strip())
    if kind == "tool":
        return True
    if kind in ("reasoning", "step-reasoning"):
        signed = ((part.get("metadata") or {}).get("anthropic") or {}).get("signature") is not None if isinstance(part.get("metadata"), dict) else False
        return (isinstance(part.get("text"), str) and bool(part["text"].strip())) or signed or part.get("signature") is not None
    return kind not in ("step-start", "step-finish", "snapshot", "patch") and isinstance(kind, str)


def validate_paper(paper):
    errors = []
    if not isinstance(paper, dict):
        return ["paper is not a JSON object"]
    cases = paper.get("cases")
    if not isinstance(cases, list) or not cases:
        return ["cases missing or empty"]
    names = set()
    for number, case in enumerate(cases):
        tag = "case #%d" % number
        if not isinstance(case, dict) or not isinstance(case.get("messages"), list) or not case["messages"]:
            errors.append("%s: messages missing" % tag)
            continue
        name = str(case.get("name", tag))
        tag = "case '%s'" % name
        if name in names:
            errors.append("%s: duplicate name" % tag)
        names.add(name)
        expected = case.get("expected")
        if not isinstance(expected, list) or len(expected) != len(case["messages"]):
            errors.append("%s: expected must have one entry per message" % tag)
            continue
        part_ids = set()
        for index, message in enumerate(case["messages"]):
            well_formed = isinstance(message, dict) and isinstance(message.get("info"), dict) and isinstance(message["info"].get("id"), str)
            entry = expected[index]
            if not isinstance(entry, dict):
                errors.append("%s: expected[%d] is not an object" % (tag, index))
                continue
            if not well_formed:
                if entry.get("id") is not None:
                    errors.append("%s: malformed message %d must be expected with id null" % (tag, index))
                continue
            if entry.get("id") != message["info"]["id"]:
                errors.append("%s: expected[%d].id does not match the message order" % (tag, index))
            parts = message.get("parts")
            if isinstance(parts, list):
                ids = []
                for part in parts:
                    if isinstance(part, dict) and part.get("type") is not None and "id" not in part:
                        errors.append("%s: message %d has a part without id" % (tag, index))
                    if isinstance(part, dict) and isinstance(part.get("id"), str):
                        if part["id"] in part_ids:
                            errors.append("%s: duplicate part id %s" % (tag, part["id"]))
                        part_ids.add(part["id"])
                        ids.append(part["id"])
                action, sent = entry.get("action"), entry.get("sent_parts")
                if action == "keep" and sent != ids:
                    errors.append("%s: message %d 'keep' must list every part id in order" % (tag, index))
                if action == "trim":
                    position, ordered = -1, True
                    for item in (sent if isinstance(sent, list) else []):
                        if item not in ids or ids.index(item) <= position:
                            ordered = False
                            break
                        position = ids.index(item)
                    if not isinstance(sent, list) or not sent or len(sent) >= len(ids) or not ordered:
                        errors.append("%s: message %d 'trim' must keep fewer parts than before, in original order" % (tag, index))
                if action == "remove" and "sent_parts" in entry:
                    errors.append("%s: message %d 'remove' must not have sent_parts" % (tag, index))
                if action not in ("keep", "trim", "remove"):
                    errors.append("%s: message %d unknown action %r" % (tag, index, action))
    errors.extend(validate_live(paper.get("live_sessions")))
    return errors


def validate_live(sessions):
    errors = []
    if not isinstance(sessions, list) or len(sessions) != 3:
        return ["live_sessions must contain exactly 3 sessions"]
    kinds = [session.get("kind") for session in sessions if isinstance(session, dict)]
    if sorted(kinds) != ["healthy", "poisoned", "poisoned"]:
        errors.append("live_sessions must be 2 poisoned + 1 healthy, got %s" % kinds)
    for session in sessions:
        name = str(session.get("name", "?"))
        history = session.get("history")
        if not isinstance(history, list) or not 2 <= len(history) <= 8:
            errors.append("live '%s': history must have 2..8 messages" % name)
            continue
        roles = [message.get("info", {}).get("role") for message in history if isinstance(message, dict)]
        if roles != ["user", "assistant"] * (len(history) // 2) or len(roles) != len(history):
            errors.append("live '%s': roles must alternate user/assistant starting with user" % name)
            continue
        for index, message in enumerate(history):
            parts = message.get("parts")
            if not isinstance(parts, list) or not parts:
                errors.append("live '%s' message %d: parts missing" % (name, index))
                continue
            if roles[index] == "user":
                if any(not isinstance(part, dict) or part.get("type") != "text" or not isinstance(part.get("text"), str) for part in parts):
                    errors.append("live '%s' message %d: user parts must be text only" % (name, index))
                continue
            open_step = False
            for part in parts:
                kind = part.get("type") if isinstance(part, dict) else None
                if kind == "step-start":
                    open_step = True
                elif not open_step:
                    errors.append("live '%s' message %d: part %s outside a step" % (name, index, kind))
                elif kind == "step-finish":
                    open_step = False
                elif kind in ("reasoning", "text"):
                    if not isinstance(part.get("text"), str):
                        errors.append("live '%s' message %d: %s without text" % (name, index, kind))
                elif kind == "tool":
                    state = part.get("state") or {}
                    if part.get("tool") not in ("bash", "read") or not str(part.get("callID", "")).startswith("call_") \
                            or not isinstance(state.get("input"), dict) or not isinstance(state.get("output"), str) or state.get("status") != "completed":
                        errors.append("live '%s' message %d: tool part is not executable" % (name, index))
                else:
                    errors.append("live '%s' message %d: part type %r not allowed" % (name, index, kind))
        if not isinstance(session.get("new_user_message"), str) or not session["new_user_message"].strip():
            errors.append("live '%s': new_user_message missing" % name)
        poisoned = any(roles[i] == "assistant" and (not history[i]["parts"] or not any(is_content(part) for part in history[i]["parts"]) or _has_empty_step(history[i]["parts"]))
                       for i in range(len(history)) if isinstance(history[i].get("parts"), list))
        if session.get("kind") == "poisoned" and not poisoned:
            errors.append("live '%s': marked poisoned but has no content-less assistant step" % name)
        if session.get("kind") == "healthy" and poisoned:
            errors.append("live '%s': marked healthy but contains a content-less assistant step" % name)
    return errors


def _has_empty_step(parts):
    step, empty_steps = [], []
    for part in parts:
        if isinstance(part, dict) and part.get("type") == "step-start":
            empty_steps.append(step)
            step = []
        else:
            step.append(part)
    empty_steps.append(step)
    return any(step and not any(is_content(part) for part in step) for step in empty_steps)


def save(name, text):
    os.makedirs(os.path.join(PAPERS, "raw"), exist_ok=True)
    io.open(os.path.join(PAPERS, "raw", name + ".txt"), "w", encoding="utf-8").write(text)
    paper = extract_json(text)
    if paper is None:
        print("%-16s UNUSABLE  no JSON document found (%d chars)" % (name, len(text)))
        return False
    io.open(os.path.join(PAPERS, name + ".json"), "w", encoding="utf-8").write(json.dumps(paper, ensure_ascii=False, indent=1))
    errors = validate_paper(paper)
    print("%-16s %s  cases=%s  format_errors=%d" % (name, "saved" if not errors else "NEEDS FIX", len(paper.get("cases", [])), len(errors)))
    for error in errors[:25]:
        print("     - " + error)
    return not errors


def collect(name, caller):
    """Run the three parts of one exam, merge them into one paper and check its format."""
    brief = io.open(BRIEF, encoding="utf-8").read()
    pieces, ok = [], True
    for number, instruction in enumerate(parts_for(name), 1):
        raw_path = os.path.join(PAPERS, "raw", "%s.part%d.txt" % (name, number))
        if os.path.exists(raw_path):                    # a part that already answered with JSON is reused
            cached = extract_json(io.open(raw_path, encoding="utf-8").read())
            if isinstance(cached, dict):
                pieces.append(cached)
                print("%-16s part %d reused" % (name, number), flush=True)
                continue
        started = time.time()
        text, status = caller(brief + "\n\n---\n\n" + instruction)
        print("%-16s part %d %s %4.0fs %s" % (name, number, "ok" if text else "FAILED", time.time() - started, status.replace("\n", " ")[:60]), flush=True)
        if not text:
            ok = False
            continue
        os.makedirs(os.path.join(PAPERS, "raw"), exist_ok=True)
        io.open(raw_path, "w", encoding="utf-8").write(text)
        piece = extract_json(text)
        if not isinstance(piece, dict):
            print("%-16s part %d contains no JSON object" % (name, number), flush=True)
            ok = False
            continue
        pieces.append(piece)
    if not ok:
        return False
    paper = {"examiner_note": (pieces[-1].get("examiner_note") if pieces else "") or "",
             "cases": [case for piece in pieces for case in piece.get("cases", [])],
             "live_sessions": (pieces[-1].get("live_sessions") if pieces else [])}
    return save(name, json.dumps(paper, ensure_ascii=False))


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else "cloud"
    if mode == "validate":
        name = sys.argv[2]
        paper = json.load(io.open(os.path.join(PAPERS, name + ".json"), encoding="utf-8"))
        errors = validate_paper(paper)
        print("%s: cases=%d format_errors=%d" % (name, len(paper.get("cases", [])), len(errors)))
        for error in errors[:40]:
            print("   - " + error)
        return 0 if not errors else 1
    if mode == "one":                                   # foreground, one cloud examiner
        name = sys.argv[2]
        return 0 if collect(name, lambda prompt: call_cloud(name, prompt, timeout=float(os.environ.get("EXAM_TIMEOUT", "900")))) else 1
    if mode == "detach":                                # one detached process per cloud examiner; see `status`
        os.makedirs(PAPERS, exist_ok=True)
        flags = 0x00000008 | 0x00000200                 # DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP (Windows)
        wanted = sys.argv[2:] or list(CLOUD)            # `detach <name> ...` limits it to the given examiners
        for name in wanted:
            if name not in CLOUD:
                print("%-16s unknown examiner" % name)
                continue
            if not os.environ.get(CLOUD[name][3]):
                print("%-16s skipped: key env %s not set" % (name, CLOUD[name][3]))
                continue
            log = open(os.path.join(PAPERS, name + ".log"), "w", encoding="utf-8")
            subprocess.Popen([sys.executable, os.path.abspath(__file__), "one", name], stdout=log, stderr=subprocess.STDOUT,
                             cwd=HERE, creationflags=flags, close_fds=True)
            print("%-16s started (log: exam/papers/%s.log)" % (name, name))
        return 0
    if mode == "status":
        for name in list(CLOUD) + ["local"]:
            path = os.path.join(PAPERS, name + ".log")
            if not os.path.exists(path):
                continue
            print("--- %s ---" % name)
            print(io.open(path, encoding="utf-8", errors="replace").read().strip()[-1800:])
        return 0
    if mode == "detach-local":                         # the local Ollama examiners, detached; see `status`
        os.makedirs(PAPERS, exist_ok=True)
        log = open(os.path.join(PAPERS, "local.log"), "w", encoding="utf-8")
        subprocess.Popen([sys.executable, os.path.abspath(__file__), "local"], stdout=log, stderr=subprocess.STDOUT,
                         cwd=HERE, creationflags=0x00000008 | 0x00000200, close_fds=True)
        print("local examiners started (log: exam/papers/local.log)")
        return 0
    if mode == "local":
        ok = True
        for model in LOCAL:
            ok = collect(model.replace(":", "-"), lambda prompt, m=model: call_local(m, prompt, timeout=1500)) and ok
        return 0 if ok else 1
    return 2


if __name__ == "__main__":
    sys.exit(main())
