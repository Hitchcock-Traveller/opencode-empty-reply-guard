# -*- coding: utf-8 -*-
"""Unit tests for exam/live.py (spec section D). No network, no real opencode session, no real database."""
import contextlib
import copy
import importlib.util
import io
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import tempfile
import time
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("live", ROOT / "exam" / "live.py")
assert SPEC is not None and SPEC.loader is not None
live = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(live)

KIMI_PAPER = str(ROOT / "exam" / "papers" / "kimi-k3.1-pro-chunked.json")
FIXTURE = str(ROOT / "test" / "fixtures" / "live-grader-kimi.json")

MINIMAL_SESSION = {
    "name": "s1",
    "kind": "poisoned",
    "new_user_message": "Reply with exactly: OK.",
    "history": [
        {"info": {"role": "user"}, "parts": [{"type": "text", "text": "Hello."}]},
        {"info": {"role": "assistant"}, "parts": [{"type": "step-start"}, {"type": "reasoning", "text": ""}]},
    ],
}

HEALTHY_TOOL_SESSION = {
    "name": "healthy-tool",
    "kind": "healthy",
    "new_user_message": "Reply with exactly: OK.",
    "history": [
        {"info": {"role": "user"}, "parts": [{"type": "text", "text": "Read a file."}]},
        {"info": {"role": "assistant"}, "parts": [
            {"type": "step-start"},
            {"type": "tool", "tool": "read", "callID": "call-1", "state": {
                "status": "completed", "input": {"filePath": "a.txt"}, "output": "contents", "title": "read"}},
            {"type": "step-finish", "reason": "stop"},
            {"type": "text", "text": "Done."},
            {"type": "reasoning", "text": "Checked."},
        ]},
    ],
}

# Lines copied from the real plugin log on this machine (C:\Users\rog\.agents\logs\empty-reply-guard.log).
REAL_LOG_LINES = [
    "2026-11-30T03:50:36.480Z REMOVE session=ses_constructed message=a_constructed_empty reason=empty_parts",
    "2026-11-30T04:29:36.567Z REMOVE session=ses_step_reasoning message=a_step_reasoning_empty reason=no_effective_content",
    "2026-12-22T03:50:00.216Z REMOVE session=ses_guarde2e20261222s1 message=msg_29bc25f95001PA1SaaGRAsZCtH empty_parts",
    "2026-12-22T03:50:00.217Z TRIM session=ses_guarde2e20261222s1 message=msg_29bc1358f079GUARD0POISON01 undefined steps=1 parts=2",
    "2026-12-22T03:50:00.217Z CALL session=- message=- first_transform messages=5",
    "2026-12-22T03:50:43.082Z LOADED session=- message=empty-reply-guard enabled v2 opencode-hook=experimental.chat.messages.transform",
    "2026-12-22T03:50:47.812Z REMOVE session=ses_guarde2e20261222s2 message=msg_29bc1358f0ddGUARD0POISON01 no_effective_content",
]


def make_db(path, extra_rows=()):
    con = sqlite3.connect(path)
    con.execute("create table session (id text primary key, project_id text, slug text, directory text, path text, "
                "version text, title text, agent text, model text, time_created integer, time_updated integer)")
    con.execute("create table message (id text primary key, session_id text, time_created integer, "
                "time_updated integer, data text)")
    con.execute("create table part (id text primary key, message_id text, session_id text, time_created integer, "
                "time_updated integer, data text)")
    home = os.path.expanduser("~").replace("\\", "/")
    con.execute("insert into session values (?,?,?,?,?,?,?,?,?,?,?)",
                ("ses_seed", "proj", "seed", home, "Users/rog", "", "seed", "build", "{}", 1, 1))
    con.execute("insert into message values (?,?,?,?,?)",
                ("msg_000000000abc" + "A" * 14, "ses_seed", 1, 1, "{}"))
    con.execute("insert into part values (?,?,?,?,?,?)",
                ("prt_000000000abc" + "A" * 14, "msg_000000000abc" + "A" * 14, "ses_seed", 1, 1, "{}"))
    for row in extra_rows:
        con.execute("insert into session values (?,?,?,?,?,?,?,?,?,?,?)", row)
    con.commit()
    con.close()


class SessionIdTests(unittest.TestCase):
    def test_session_id_is_deterministic_per_paper_session_and_model(self):
        first = live.session_id("paperA", "leading", "kimi-coding/k3.1-pro")
        second = live.session_id("paperA", "leading", "kimi-coding/k3.1-pro")

        self.assertEqual(first, second)
        self.assertTrue(first.startswith("ses_guarde2e"))
        self.assertEqual(len(first), len("ses_guarde2e") + 17)
        self.assertNotEqual(first, live.session_id("paperB", "leading", "kimi-coding/k3.1-pro"))
        self.assertNotEqual(first, live.session_id("paperA", "trailing", "kimi-coding/k3.1-pro"))
        self.assertNotEqual(first, live.session_id("paperA", "leading", "deepseek/deepseek-flash"))

    def test_materialise_reuses_the_deterministic_id_and_replaces_stale_rows(self):
        with tempfile.TemporaryDirectory() as temporary:
            db = os.path.join(temporary, "opencode.db")
            make_db(db)
            with patch.dict(os.environ, {"OPENCODE_DB": db}):
                first = live.materialise("paperA", MINIMAL_SESSION, "kimi-coding/k3.1-pro", "build", 1)
                second = live.materialise("paperA", MINIMAL_SESSION, "kimi-coding/k3.1-pro", "build", 1)

                self.assertEqual(first, live.session_id("paperA", "s1", "kimi-coding/k3.1-pro"))
                self.assertEqual(first, second)
                con = sqlite3.connect(db)
                try:
                    sessions = con.execute("select count(*) from session where id = ?", (first,)).fetchone()[0]
                    messages = con.execute("select count(*) from message where session_id = ?", (first,)).fetchone()[0]
                    parts = con.execute("select count(*) from part where session_id = ?", (first,)).fetchone()[0]
                    newest = max(row[0] for row in con.execute(
                        "select time_created from message where session_id = ?", (first,)))
                finally:
                    con.close()
            self.assertEqual(sessions, 1)
            self.assertEqual(messages, 2)
            self.assertEqual(parts, 3)
            self.assertLess(newest, int(time.time() * 1000))

    def test_materialise_backfills_tool_storage_fields_without_mutating_exam_input(self):
        session = copy.deepcopy(HEALTHY_TOOL_SESSION)
        original = copy.deepcopy(session)
        with tempfile.TemporaryDirectory() as temporary:
            db = os.path.join(temporary, "opencode.db")
            make_db(db)
            with patch.dict(os.environ, {"OPENCODE_DB": db}):
                sid = live.materialise("paperA", session, "kimi-coding/k3.1-pro", "build", 1)
                con = sqlite3.connect(db)
                try:
                    rows = con.execute("select data, time_created from part where session_id = ?", (sid,)).fetchall()
                finally:
                    con.close()

        self.assertEqual(session, original)
        stored = [(json.loads(row[0]), row[1]) for row in rows]
        tool, created = next((part, stamp) for part, stamp in stored if part["type"] == "tool")
        state = tool["state"]
        self.assertIn("time", state)
        self.assertIsInstance(state["time"]["start"], int)
        self.assertIsInstance(state["time"]["end"], int)
        self.assertEqual(state["time"], {"start": created, "end": created + 1})
        self.assertIn("metadata", state)
        self.assertEqual(state["metadata"], {})
        self.assertEqual(state["status"], "completed")
        self.assertEqual(state["input"], {"filePath": "a.txt"})
        self.assertEqual(state["output"], "contents")
        self.assertEqual(state["title"], "read")

    def test_materialise_backfills_step_finish_text_and_reasoning_storage_fields(self):
        with tempfile.TemporaryDirectory() as temporary:
            db = os.path.join(temporary, "opencode.db")
            make_db(db)
            with patch.dict(os.environ, {"OPENCODE_DB": db}):
                sid = live.materialise("paperA", HEALTHY_TOOL_SESSION, "kimi-coding/k3.1-pro", "build", 1)
                con = sqlite3.connect(db)
                try:
                    rows = con.execute("select data, time_created from part where session_id = ?", (sid,)).fetchall()
                finally:
                    con.close()

        stored = [(json.loads(row[0]), row[1]) for row in rows]
        finish, _created = next((part, stamp) for part, stamp in stored if part["type"] == "step-finish")
        self.assertEqual(finish["tokens"], {
            "total": 0, "input": 0, "output": 0, "reasoning": 0, "cache": {"read": 0, "write": 0}})
        self.assertEqual(finish["cost"], 0)
        self.assertEqual(finish["reason"], "stop")
        for kind in ("text", "reasoning"):
            matches = [(part, stamp) for part, stamp in stored if part["type"] == kind]
            self.assertTrue(matches)
            for part, created in matches:
                self.assertIn("time", part)
                self.assertIsInstance(part["time"]["start"], int)
                self.assertIsInstance(part["time"]["end"], int)
                self.assertEqual(part["time"], {"start": created, "end": created + 1})
        step_start, _created = next((part, stamp) for part, stamp in stored if part["type"] == "step-start")
        self.assertEqual(step_start, {"type": "step-start"})

    def test_cleanup_deletes_only_the_ids_of_this_invocation(self):
        with tempfile.TemporaryDirectory() as temporary:
            db = os.path.join(temporary, "opencode.db")
            make_db(db, extra_rows=[("ses_other", "proj", "o", "C:/Users/rog", "Users/rog", "", "other", "build", "{}", 1, 1)])
            con = sqlite3.connect(db)
            con.execute("insert into message values (?,?,?,?,?)", ("msg_other", "ses_other", 1, 1, "{}"))
            con.execute("insert into part values (?,?,?,?,?,?)", ("prt_other", "msg_other", "ses_other", 1, 1, "{}"))
            con.commit()
            con.close()
            with patch.dict(os.environ, {"OPENCODE_DB": db}):
                created = live.materialise("paperA", MINIMAL_SESSION, "kimi-coding/k3.1-pro", "build", 1)
                live.cleanup_sessions([created])
                con = sqlite3.connect(db)
                try:
                    self.assertEqual(con.execute("select count(*) from session where id = ?", (created,)).fetchone()[0], 0)
                    self.assertEqual(con.execute("select count(*) from message where session_id = ?", (created,)).fetchone()[0], 0)
                    self.assertEqual(con.execute("select count(*) from part where session_id = ?", (created,)).fetchone()[0], 0)
                    self.assertEqual(con.execute("select count(*) from session where id = 'ses_other'").fetchone()[0], 1)
                    self.assertEqual(con.execute("select count(*) from message where session_id = 'ses_other'").fetchone()[0], 1)
                finally:
                    con.close()


class CaseFilterTests(unittest.TestCase):
    def payload(self, cases, file=KIMI_PAPER):
        return {"papers": [{"file": file, "cases": cases, "passed": 0, "failed": 0, "excluded": 0, "disputed": 0}]}

    def test_only_admissible_and_undisputed_cases_are_usable(self):
        payload = self.payload([
            {"index": 0, "admissible": True, "disputed": False, "reasons": []},
            {"index": 1, "admissible": False, "disputed": False, "reasons": ["A3"]},
            {"index": 2, "admissible": True, "disputed": True, "reasons": ["oracle kimi disagrees"]},
            {"index": 3, "admissible": False, "disputed": True, "reasons": ["both"]},
            {"index": 4, "admissible": True, "disputed": False, "reasons": []},
        ])

        usable, skipped = live.select_usable_cases(payload, KIMI_PAPER)

        self.assertEqual(usable, [0, 4])
        self.assertEqual([item["index"] for item in skipped], [1, 2, 3])
        self.assertEqual(skipped[0]["reason"], "inadmissible")
        self.assertEqual(skipped[1]["reason"], "disputed")
        self.assertEqual(skipped[2]["reason"], "inadmissible")

    def test_paper_entry_is_matched_by_file_name_or_path(self):
        cases = [{"index": 0, "admissible": True, "disputed": False, "reasons": []}]
        basename = self.payload(cases, file="kimi-k3.1-pro-chunked.json")
        absolute = self.payload(cases, file=KIMI_PAPER)
        wrong = self.payload(cases, file="deepseek-v4-pro.json")

        self.assertEqual(live.select_usable_cases(basename, KIMI_PAPER)[0], [0])
        self.assertEqual(live.select_usable_cases(absolute, KIMI_PAPER)[0], [0])
        with self.assertRaises(live.GraderError):
            live.select_usable_cases(wrong, KIMI_PAPER)

    def test_a_paper_with_no_usable_case_returns_an_empty_list(self):
        payload = self.payload([
            {"index": 0, "admissible": False, "disputed": False, "reasons": ["A3"]},
            {"index": 1, "admissible": True, "disputed": True, "reasons": ["oracle"]},
        ])

        usable, skipped = live.select_usable_cases(payload, KIMI_PAPER)

        self.assertEqual(usable, [])
        self.assertEqual(len(skipped), 2)

    def test_parse_json_output_survives_lines_around_the_json_object(self):
        payload = self.payload([{"index": 0, "admissible": True, "disputed": False, "reasons": []}])
        text = "note from the grader\n" + json.dumps(payload) + "\n"

        self.assertEqual(live.parse_json_output(text), payload)
        self.assertEqual(live.parse_json_output(json.dumps(payload)), payload)
        self.assertIsNone(live.parse_json_output("no json here"))
        self.assertIsNone(live.parse_json_output(""))

    def test_read_grader_json_uses_the_fixture_override_from_the_environment(self):
        with patch.dict(os.environ, {live.GRADE_JSON_ENV: FIXTURE}):
            payload = live.read_grader_json(KIMI_PAPER, live.DEFAULT_ORACLES)

        self.assertEqual(list(payload), ["papers"])
        self.assertEqual(len(payload["papers"][0]["cases"]), 30)

    def test_grader_command_asks_for_the_documented_interface(self):
        command = live.grader_command(KIMI_PAPER, ["oracles/kimi/index.mjs", "oracles/deepseek/index.mjs"])

        self.assertEqual(command[0], live.NODE)
        self.assertTrue(command[1].endswith("grade.mjs"))
        self.assertIn("--exclude-invalid-cases", command)
        self.assertIn("--json", command)
        self.assertEqual(command[command.index("--json") + 1], KIMI_PAPER)
        self.assertEqual(command.count("--oracle"), 2)
        self.assertEqual(command[command.index("--oracle") + 1], "oracles/kimi/index.mjs")


class RunClassificationTests(unittest.TestCase):
    def outcome(self, **values):
        base = {"exit": 0, "reply": "OK", "replied": True, "stderr": "", "fixes": 0, "log_exists": True}
        base.update(values)
        return base

    def test_count_fixes_counts_only_trim_and_remove_lines_for_the_session(self):
        self.assertEqual(live.count_fixes(REAL_LOG_LINES, "ses_guarde2e20261222s1"), 2)
        self.assertEqual(live.count_fixes(REAL_LOG_LINES, "ses_guarde2e20261222s2"), 1)
        self.assertEqual(live.count_fixes(REAL_LOG_LINES, "ses_constructed"), 1)
        self.assertEqual(live.count_fixes(REAL_LOG_LINES, "ses_unknown"), 0)

    def test_provider_rejection_is_a_fail(self):
        verdict, reason = live.classify_outcome("poisoned", self.outcome(
            exit=1, reply="", replied=False, fixes=0,
            stderr='Error: ProviderError: HTTP 400 {"error":{"message":"messages: text content blocks must not be empty"}}'))

        self.assertEqual(verdict, "FAIL")
        self.assertIn("must not be empty", reason)

    def test_poisoned_session_with_a_reply_and_a_trim_or_remove_passes(self):
        verdict, reason = live.classify_outcome("poisoned", self.outcome(fixes=1))

        self.assertEqual((verdict, reason), ("PASS", ""))

    def test_healthy_session_with_a_reply_and_no_fix_passes(self):
        verdict, reason = live.classify_outcome("healthy", self.outcome(fixes=0))

        self.assertEqual((verdict, reason), ("PASS", ""))

    def test_reply_with_a_plugin_log_that_disagrees_with_the_kind_is_a_fail(self):
        poisoned = live.classify_outcome("poisoned", self.outcome(fixes=0))
        healthy = live.classify_outcome("healthy", self.outcome(fixes=2))

        self.assertEqual(poisoned[0], "FAIL")
        self.assertEqual(healthy[0], "FAIL")

    def test_empty_reply_without_a_rejection_is_inconclusive(self):
        verdict, _reason = live.classify_outcome("poisoned", self.outcome(exit=0, reply="", replied=False, fixes=0))

        self.assertEqual(verdict, "INCONCLUSIVE")

    def test_timeout_is_inconclusive(self):
        verdict, _reason = live.classify_outcome("poisoned", self.outcome(exit="TIMEOUT", reply="", replied=False))

        self.assertEqual(verdict, "INCONCLUSIVE")

    def test_model_and_authentication_errors_are_inconclusive(self):
        for error in ("Error: auth login failed (401)", "Error: model not found", "Error: gateway timeout"):
            with self.subTest(error=error):
                verdict, _reason = live.classify_outcome("healthy", self.outcome(
                    exit=1, reply="", replied=False, stderr=error, fixes=0))
                self.assertEqual(verdict, "INCONCLUSIVE")

    def test_missing_plugin_log_is_inconclusive(self):
        verdict, _reason = live.classify_outcome("poisoned", self.outcome(fixes=1, log_exists=False))

        self.assertEqual(verdict, "INCONCLUSIVE")

    def test_judge_run_retries_an_inconclusive_run_once_and_passes(self):
        outcomes = [self.outcome(exit=0, reply="", replied=False, fixes=0), self.outcome(fixes=1)]
        calls = []

        def run_once():
            calls.append(len(calls) + 1)
            return outcomes[len(calls) - 1]

        judged = live.judge_run("poisoned", run_once)

        self.assertEqual(judged["verdict"], "PASS")
        self.assertEqual(judged["attempts"], 2)
        self.assertEqual(len(calls), 2)

    def test_judge_run_blocks_after_two_inconclusive_runs(self):
        outcomes = [self.outcome(exit=0, reply="", replied=False, fixes=0)] * 2
        state = {"calls": 0}

        def run_once():
            state["calls"] += 1
            return outcomes[state["calls"] - 1]

        judged = live.judge_run("healthy", run_once)

        self.assertEqual(judged["verdict"], "INCONCLUSIVE")
        self.assertEqual(judged["attempts"], 2)
        self.assertEqual(state["calls"], 2)

    def test_judge_run_does_not_retry_a_fail(self):
        state = {"calls": 0}

        def run_once():
            state["calls"] += 1
            return self.outcome(fixes=0)

        judged = live.judge_run("poisoned", run_once)

        self.assertEqual(judged["verdict"], "FAIL")
        self.assertEqual(judged["attempts"], 1)
        self.assertEqual(state["calls"], 1)

    def test_run_counts_only_log_lines_appended_during_the_run(self):
        with tempfile.TemporaryDirectory() as temporary:
            log = os.path.join(temporary, "empty-reply-guard.log")
            with open(log, "wb") as handle:
                handle.write((REAL_LOG_LINES[2] + "\n").encode("utf-8"))       # stale REMOVE for the same session
            def fake_run(args, **kwargs):
                with open(log, "ab") as handle:
                    handle.write(("\n".join(REAL_LOG_LINES[2:]) + "\n").encode("utf-8"))
                return subprocess.CompletedProcess(args, 0, b"OK, here is the answer.", b"")

            with patch.object(live, "GUARD_LOG", log), patch.object(live.subprocess, "run", side_effect=fake_run):
                outcome = live.run("opencode.exe", "ses_guarde2e20261222s1", "kimi-coding/k3.1-pro", "build", "Reply OK.")

        self.assertEqual(outcome["exit"], 0)
        self.assertTrue(outcome["replied"])
        self.assertEqual(outcome["fixes"], 2)
        self.assertTrue(outcome["log_exists"])
        self.assertEqual(live.classify_outcome("poisoned", outcome)[0], "PASS")

    def test_run_with_no_plugin_log_and_no_reply_is_inconclusive(self):
        missing = os.path.join(tempfile.gettempdir(), "guard-log-that-does-not-exist-z1.log")
        if os.path.exists(missing):
            os.remove(missing)
        with patch.object(live, "GUARD_LOG", missing), patch.object(
                live.subprocess, "run", return_value=subprocess.CompletedProcess(["opencode"], 0, b"", b"")):
            outcome = live.run("opencode.exe", "ses_x", "kimi-coding/k3.1-pro", "build", "Reply OK.")

        self.assertFalse(outcome["log_exists"])
        self.assertEqual(live.classify_outcome("healthy", outcome)[0], "INCONCLUSIVE")

    def test_run_timeout_is_inconclusive(self):
        with patch.object(live, "GUARD_LOG", os.path.join(tempfile.gettempdir(), "guard-log-absent-z1.log")), patch.object(
                live.subprocess, "run", side_effect=subprocess.TimeoutExpired(["opencode"], 900)):
            outcome = live.run("opencode.exe", "ses_x", "kimi-coding/k3.1-pro", "build", "Reply OK.")

        self.assertEqual(outcome["exit"], "TIMEOUT")
        self.assertEqual(live.classify_outcome("poisoned", outcome)[0], "INCONCLUSIVE")


class AgentTests(unittest.TestCase):
    def test_primary_agent_is_taken_from_a_root_session(self):
        with tempfile.TemporaryDirectory() as temporary:
            db = os.path.join(temporary, "opencode.db")
            home = os.path.expanduser("~").replace("\\", "/")
            con = sqlite3.connect(db)
            con.execute("create table session (id text, parent_id text, agent text, directory text, time_created integer)")
            con.execute("insert into session values ('r1', null, 'build', ?, 10)", (home,))
            con.execute("insert into session values ('r2', null, 'plan', ?, 20)", (home,))
            con.execute("insert into session values ('c1', 'r1', 'oracle', ?, 30)", (home,))
            con.execute("insert into session values ('c2', 'r1', 'build', ?, 40)", (home,))
            con.commit()
            con.close()
            with patch.dict(os.environ, {"OPENCODE_DB": db}):
                self.assertEqual(live.resolve_agent(None), "plan")
                self.assertEqual(live.resolve_agent("build"), "build")
                self.assertEqual(live.resolve_agent("plan"), "plan")
                with self.assertRaises(live.AgentError):
                    live.resolve_agent("oracle")
                with self.assertRaises(live.AgentError):
                    live.resolve_agent("compaction")
                with self.assertRaises(live.AgentError):
                    live.resolve_agent("")


class MainTestBase(unittest.TestCase):
    def setUp(self):
        self.stdout = io.StringIO()
        self.patcher = contextlib.ExitStack()
        self.patcher.enter_context(patch("sys.stdout", self.stdout))
        self.fake_installed = tempfile.NamedTemporaryFile(delete=False)
        self.fake_installed.close()
        self.patcher.enter_context(patch.object(live, "INSTALLED", self.fake_installed.name))

    def tearDown(self):
        self.patcher.close()
        if os.path.exists(self.fake_installed.name):
            os.remove(self.fake_installed.name)


class MainNegativeAndDryRunTests(MainTestBase):

    def test_empty_model_list_exits_2_without_touching_the_database(self):
        with patch.object(live.seed_scratch, "connect", side_effect=AssertionError("database must not be touched")):
            result = live.main([KIMI_PAPER, "--models", ""])

        self.assertEqual(result, 2)

    def test_missing_paper_file_exits_2_without_touching_the_database(self):
        missing = os.path.join(tempfile.gettempdir(), "z1-paper-that-does-not-exist.json")
        if os.path.exists(missing):
            os.remove(missing)
        with patch.object(live.seed_scratch, "connect", side_effect=AssertionError("database must not be touched")):
            result = live.main([missing, "--models", "a,b,c"])

        self.assertEqual(result, 2)

    def test_invalid_paper_json_exits_2_without_touching_the_database(self):
        with tempfile.TemporaryDirectory() as temporary:
            bad = os.path.join(temporary, "bad.json")
            with open(bad, "w", encoding="utf-8") as handle:
                handle.write("{not valid json")
            with patch.object(live.seed_scratch, "connect", side_effect=AssertionError("database must not be touched")):
                result = live.main([bad, "--models", "a,b,c"])

        self.assertEqual(result, 2)

    def test_invalid_live_sessions_exit_2_before_any_database_work(self):
        with tempfile.TemporaryDirectory() as temporary:
            with open(KIMI_PAPER, encoding="utf-8") as handle:
                paper = json.load(handle)
            paper["live_sessions"] = []
            broken = os.path.join(temporary, "broken-live.json")
            with open(broken, "w", encoding="utf-8") as handle:
                json.dump(paper, handle)
            with patch.object(live.seed_scratch, "connect", side_effect=AssertionError("database must not be touched")):
                result = live.main([broken, "--models", "a,b,c"])

        self.assertEqual(result, 2)

    def test_zero_usable_cases_exits_3_and_runs_nothing(self):
        with tempfile.TemporaryDirectory() as temporary:
            with open(KIMI_PAPER, encoding="utf-8") as handle:
                paper = json.load(handle)
            payload = {"papers": [{"file": KIMI_PAPER, "cases": [
                {"index": index, "admissible": False, "disputed": False, "reasons": ["A3"]}
                for index in range(len(paper["cases"]))]}]}
            fixture = os.path.join(temporary, "no-usable.json")
            with open(fixture, "w", encoding="utf-8") as handle:
                json.dump(payload, handle)
            with patch.dict(os.environ, {live.GRADE_JSON_ENV: fixture}), patch.object(
                    live.seed_scratch, "connect", side_effect=AssertionError("database must not be touched")), patch.object(
                    live, "materialise", side_effect=AssertionError("nothing may be materialised")):
                result = live.main([KIMI_PAPER, "--models", "a,b,c"])

        self.assertEqual(result, 3)

    def test_dry_run_prints_the_plan_and_writes_nothing(self):
        with patch.dict(os.environ, {live.GRADE_JSON_ENV: FIXTURE}), patch.object(
                live, "resolve_agent", return_value="build"), patch.object(
                live, "validate_live", return_value=(True, "LIVE SESSIONS VALID")), patch.object(
                live, "materialise", side_effect=AssertionError("dry run must not write")), patch.object(
                live.seed_scratch, "connect", side_effect=AssertionError("dry run must not touch the database")), patch.object(
                live.subprocess, "run", side_effect=AssertionError("dry run must not send a request")):
            result = live.main([KIMI_PAPER, "--dry-run", "--models", "a,b,c"])

        output = self.stdout.getvalue()
        self.assertEqual(result, 0)
        self.assertIn("DRY RUN", output)
        self.assertIn("p6-live-leading-aborted-step", output)
        self.assertIn("p6-live-healthy-tool-conversation", output)
        self.assertIn("model=a", output)
        self.assertIn("model=b", output)
        self.assertIn("model=c", output)
        self.assertIn("29/30", output)
        self.assertIn("1 skipped", output)


class MainRunFlowTests(MainTestBase):
    """D4/D5/D6 flow with materialise, run and cleanup replaced by in-memory fakes (no network, no database)."""

    def load_paper(self):
        with open(KIMI_PAPER, encoding="utf-8") as handle:
            return json.load(handle)

    def outcome(self, kind, reply="OK", exit_code=0, **extra):
        value = {"exit": exit_code, "seconds": 0, "reply": reply, "replied": bool(reply),
                 "fixes": 1 if kind == "poisoned" else 0, "error": "", "stderr": "", "log_exists": True}
        value.update(extra)
        return value

    def kind_of(self, paper, paper_name, model, sid):
        if sid == live.session_id(paper_name, "control", model):
            return "control"
        for session in paper["live_sessions"]:
            if sid == live.session_id(paper_name, session["name"], model):
                return session["kind"]
        return None

    def run_main(self, models, make_run, keep=False):
        paper = self.load_paper()
        paper_name = "kimi-k3.1-pro-chunked"
        materialised, cleaned = [], []
        output = io.StringIO()

        def fake_materialise(name, session, model, agent, number):
            sid = live.session_id(name, session["name"], model)
            materialised.append((sid, session["name"], model))
            return sid

        def fake_cleanup(ids):
            cleaned.append(sorted(ids))
            return {}

        argv = [KIMI_PAPER, "--models", ",".join(models)] + (["--keep"] if keep else [])
        self.patcher.enter_context(patch("sys.stdout", output))
        with patch.dict(os.environ, {live.GRADE_JSON_ENV: FIXTURE}), patch.object(
                live, "validate_live", return_value=(True, "LIVE SESSIONS VALID")), patch.object(
                live, "resolve_agent", return_value="build"), patch.object(
                live, "opencode_exe", return_value="opencode.exe"), patch.object(
                live, "materialise", side_effect=fake_materialise), patch.object(
                live, "cleanup_sessions", side_effect=fake_cleanup), patch.object(
                live, "run", side_effect=make_run(paper, paper_name)):
            result = live.main(argv)
        return result, output.getvalue(), paper, paper_name, materialised, cleaned

    def test_all_pass_runs_three_sessions_and_exits_0(self):
        def make_run(paper, paper_name):
            def fake_run(exe, sid, model, agent, text):
                kind = self.kind_of(paper, paper_name, model, sid)
                return self.outcome("healthy" if kind == "control" else kind)
            return fake_run

        result, output, paper, paper_name, materialised, cleaned = self.run_main(["good/m1"], make_run)

        self.assertEqual(result, 0)
        self.assertIn("EXAM: ALL PASS", output)
        self.assertIn("3 graded runs, 3 PASS, 0 FAIL, 0 BLOCKED", output)
        self.assertEqual(len(materialised), 4)                       # one control + three graded sessions
        self.assertEqual(len(cleaned), 1)
        self.assertEqual(cleaned[0], sorted(sid for sid, _name, _model in materialised))

    def test_a_blocked_model_and_an_inconclusive_run_that_passes_on_retry(self):
        calls = {}

        def make_run(paper, paper_name):
            def fake_run(exe, sid, model, agent, text):
                key = (sid, model)
                calls[key] = calls.get(key, 0) + 1
                kind = self.kind_of(paper, paper_name, model, sid)
                if kind == "control" and model == "bad/m2":
                    return self.outcome("healthy", exit_code=1, reply="", log_exists=False)
                if kind == "poisoned" and model == "good/m1" and calls[key] == 1:
                    return self.outcome(kind, reply="", exit_code=0)
                return self.outcome("healthy" if kind == "control" else kind)
            return fake_run

        result, output, paper, paper_name, materialised, cleaned = self.run_main(["good/m1", "bad/m2"], make_run)

        self.assertEqual(result, 3)
        self.assertIn("BLOCKED", output)
        self.assertIn("6 graded runs, 3 PASS, 0 FAIL, 3 BLOCKED", output)
        self.assertIn("EXAM: BLOCKED", output)
        first = live.session_id(paper_name, paper["live_sessions"][0]["name"], "good/m1")
        self.assertEqual(calls[(first, "good/m1")], 2)                # INCONCLUSIVE retried once
        expected_ids = {live.session_id(paper_name, "control", "good/m1"), live.session_id(paper_name, "control", "bad/m2")}
        expected_ids |= {live.session_id(paper_name, session["name"], "good/m1") for session in paper["live_sessions"]}
        self.assertEqual(cleaned[-1], sorted(expected_ids))

    def test_a_fail_is_not_retried_and_exits_1(self):
        calls = {}

        def make_run(paper, paper_name):
            def fake_run(exe, sid, model, agent, text):
                calls[sid] = calls.get(sid, 0) + 1
                kind = self.kind_of(paper, paper_name, model, sid)
                if kind == "poisoned" and sid == live.session_id(paper_name, paper["live_sessions"][0]["name"], model):
                    return self.outcome("poisoned", fixes=0)        # reply present, log disagrees -> FAIL
                return self.outcome("healthy" if kind == "control" else kind)
            return fake_run

        result, output, paper, paper_name, materialised, cleaned = self.run_main(["good/m1"], make_run)

        self.assertEqual(result, 1)
        self.assertIn("EXAM: PLUGIN FAILED", output)
        self.assertIn("3 graded runs, 2 PASS, 1 FAIL, 0 BLOCKED", output)
        first = live.session_id(paper_name, paper["live_sessions"][0]["name"], "good/m1")
        self.assertEqual(calls[first], 1)                             # FAIL is definitive: no retry
        self.assertEqual(len(cleaned), 1)

    def test_keep_leaves_the_sessions_in_place(self):
        def make_run(paper, paper_name):
            def fake_run(exe, sid, model, agent, text):
                kind = self.kind_of(paper, paper_name, model, sid)
                return self.outcome("healthy" if kind == "control" else kind)
            return fake_run

        result, output, paper, paper_name, materialised, cleaned = self.run_main(["good/m1"], make_run, keep=True)

        self.assertEqual(result, 0)
        self.assertIn("kept sessions:", output)
        self.assertEqual(cleaned, [])


if __name__ == "__main__":
    unittest.main()
