# -*- coding: utf-8 -*-
"""Throwaway helper: turn saved raw exam parts into standalone paper files so they can be graded before the whole
paper is complete.  python exam_partial.py <examiner> <part> [...]"""
import importlib.util, io, json, os, sys
sys.stdout.reconfigure(encoding="utf-8")
EXAM = r"C:\Users\rog\tools\opencode-empty-reply-guard\exam"
spec = importlib.util.spec_from_file_location("ask", os.path.join(EXAM, "ask_examiners.py"))
ask = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ask)
name = sys.argv[1]
for part in sys.argv[2:]:
    raw = os.path.join(EXAM, "papers", "raw", "%s.part%s.txt" % (name, part))
    paper = ask.extract_json(io.open(raw, encoding="utf-8").read())
    if not isinstance(paper, dict):
        print(name, "part", part, ": no complete JSON")
        continue
    paper.setdefault("live_sessions", [])
    out = os.path.join(EXAM, "papers", "%s.part%s.json" % (name, part))
    io.open(out, "w", encoding="utf-8").write(json.dumps(paper, ensure_ascii=False))
    errors = [e for e in ask.validate_paper({**paper, "live_sessions": []}) if not e.startswith("live_sessions must")]
    print("%s part %s: cases=%d format_errors=%d -> %s" % (name, part, len(paper.get("cases", [])), len(errors), out))
    for error in errors[:12]:
        print("   - " + error)
