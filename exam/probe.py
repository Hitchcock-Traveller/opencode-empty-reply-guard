# -*- coding: utf-8 -*-
"""Factual probes for contract questions: what does opencode 1.19.5 itself send to the model for message shapes
the exam brief has to classify? Each probe is one throwaway session (title prefix guard-e2e) continued once through
the real CLI with a real model, with the plugin installed and watching its log.

  P1 empty-summary   assistant with summary:true and no parts      (R3 exempts it: is that safe?)
  P2 text-summary    assistant with summary:true and a text part   (control)
  P3 file-only-step  assistant step whose only non-marker part is a file part
  P4 empty-type      assistant step whose only non-marker part has type ''  (the plugin keeps it: is that safe?)

usage: python exam/probe.py [P1 P2 ...] [--models a/b,c/d]
"""
import argparse, importlib.util, json, os, sys

sys.stdout.reconfigure(encoding="utf-8")
HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location("live", os.path.join(HERE, "live.py"))
live = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(live)

PROBES = {
    "P1": {"name": "empty-summary", "history": [
        {"info": {"role": "user"}, "parts": [{"type": "text", "text": "Hello."}]},
        {"info": {"role": "assistant", "summary": True}, "parts": []}]},
    "P2": {"name": "text-summary", "history": [
        {"info": {"role": "user"}, "parts": [{"type": "text", "text": "Hello."}]},
        {"info": {"role": "assistant", "summary": True}, "parts": [{"type": "text", "text": "A summary of the talk."}]}]},
    "P3": {"name": "file-only-step", "history": [
        {"info": {"role": "user"}, "parts": [{"type": "text", "text": "Hello."}]},
        {"info": {"role": "assistant"}, "parts": [{"type": "step-start"}, {"type": "file", "mime": "text/plain", "url": "data:text/plain,hi"}, {"type": "step-finish", "reason": "stop"}]}]},
    "P4": {"name": "empty-type-step", "history": [
        {"info": {"role": "user"}, "parts": [{"type": "text", "text": "Hello."}]},
        {"info": {"role": "assistant"}, "parts": [{"type": "step-start"}, {"type": "", "text": ""}, {"type": "step-finish", "reason": "stop"}]}]},
}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("probes", nargs="*", default=list(PROBES))
    parser.add_argument("--models", default="kimi-coding/k3.1-pro")
    parser.add_argument("--keep", action="store_true")
    args = parser.parse_args()
    import importlib.util as _u
    _s = _u.spec_from_file_location("e2e_run", os.path.join(HERE, "..", "test", "e2e", "run.py"))
    e2e = _u.module_from_spec(_s)
    _s.loader.exec_module(e2e)
    exe = e2e.opencode_exe()
    con = live.seed_scratch.connect(True)
    recent = con.execute("select agent from session where directory = ? and parent_id is null and agent is not null "
                         "order by time_created desc limit 1", (os.path.expanduser("~").replace("\\", "/"),)).fetchone()
    con.close()
    agent = recent[0] if recent and recent[0] else "build"
    print("exe=%s | agent=%r | models=%s" % (exe, agent, args.models))
    number, results = 0, []
    try:
        for key in args.probes:
            for model in [item.strip() for item in args.models.split(",") if item.strip()]:
                number += 1
                sid = live.materialise("probe", PROBES[key], model, agent, number)
                outcome = live.run(exe, sid, model, agent, "Reply with exactly: OK.")
                outcome.update(probe="%s %s" % (key, PROBES[key]["name"]))
                results.append(outcome)
                print("%(probe)-22s exit=%(exit)s %(seconds)3ss reply=%(reply)r fixes_logged=%(fixes)d %(error)s" % outcome)
    finally:
        if not args.keep:                                # the throwaway sessions go even when a probe crashes
            live.seed_scratch.cleanup()
    os.makedirs(os.path.join(HERE, "results"), exist_ok=True)
    with open(os.path.join(HERE, "results", "probe.json"), "w", encoding="utf-8") as handle:
        json.dump(results, handle, ensure_ascii=False, indent=1)
    return 0


if __name__ == "__main__":
    sys.exit(main())
