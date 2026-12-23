# -*- coding: utf-8 -*-
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
SPEC = importlib.util.spec_from_file_location("meeting", ROOT / "exam" / "facility" / "meeting.py")
assert SPEC is not None and SPEC.loader is not None
meeting = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(meeting)

ORACLE_SOURCE = "export default function sanitize(messages) {\n  messages.splice(0, 0);\n  return messages;\n}\n"
ROUND4_REPLY = """SIGNOFF object
VOTE_B6 adopt
H11 1 confirm
END
H11 2 confirm
END
H11 3 object
reason: The output channel must be named explicitly.
END
H11 4 confirm
END
H11 5 confirm
END
H11 6 confirm
END
OBJECTION C1
reason: The example still admits a wrong expectation.
counterexample: messages=[{info:{role:'assistant'},parts:[]}] with expected keep.
required_change: Mark the case disputed before grading.
END
fake.mjs
```js
""" + ORACLE_SOURCE + """```
"""
ROUND4_DECISION_REPLY = ROUND4_REPLY[:ROUND4_REPLY.index("fake.mjs")]
ROUND4_REFERENCE_REPLY = ROUND4_REPLY[ROUND4_REPLY.index("fake.mjs"):]
ROUND4_CLASSIFICATION_SOURCE = "function classifyMessage(message) {\n  return { action: 'keep' };\n}\n"
ROUND4_CLASSIFICATION_REPLY = "classify.mjs\n```js\n" + ROUND4_CLASSIFICATION_SOURCE + "```\n"
ROUND4_MAIN_REPLY = "sanitize.mjs\n```js\n" + ORACLE_SOURCE + "```\n"
ROUND4_COMBINED_REFERENCE = ("fake.mjs\n```js\n" + ROUND4_CLASSIFICATION_SOURCE + ORACLE_SOURCE + "```\n")


class Round4ParserTests(unittest.TestCase):
    def test_fake_reply_parses_all_five_required_products(self):
        parsed = meeting.parse_round4(ROUND4_REPLY)

        self.assertTrue(parsed["usable"], parsed["errors"])
        self.assertEqual(parsed["signoff"], "object")
        self.assertEqual(parsed["vote_b6"], "adopt")
        self.assertEqual(len(parsed["h11"]), 6)
        self.assertEqual(parsed["h11"][2]["item"], 3)
        self.assertEqual(parsed["h11"][2]["decision"], "object")
        self.assertEqual(parsed["h11"][2]["reason"], "The output channel must be named explicitly.")
        self.assertEqual(parsed["objections"][0]["clause"], "C1")
        self.assertIn("expected keep", parsed["objections"][0]["counterexample"])
        self.assertEqual(parsed["oracle_filename"], "fake.mjs")
        self.assertEqual(parsed["oracle_source"], ORACLE_SOURCE)

    def test_incomplete_reply_is_unusable_without_heuristic_repair(self):
        broken = ROUND4_REPLY.replace("H11 6 confirm\nEND\n", "").replace("VOTE_B6 adopt", "VOTE_B6 maybe")

        parsed = meeting.parse_round4(broken)

        self.assertFalse(parsed["usable"])
        self.assertTrue(any("VOTE_B6" in error for error in parsed["errors"]))
        self.assertTrue(any("H11" in error for error in parsed["errors"]))

    def test_save_round4_answer_separates_artifacts_and_copies_oracle_verbatim(self):
        with tempfile.TemporaryDirectory() as temporary:
            round_dir = Path(temporary) / "round4"
            oracle_dir = Path(temporary) / "oracles"
            round_dir.mkdir()
            with patch.object(meeting, "folder", return_value=str(round_dir)), patch.object(meeting, "ORACLES", str(oracle_dir)):
                parsed = meeting.save_round4_answer("fake", ROUND4_REPLY)

            self.assertTrue(parsed["usable"], parsed["errors"])
            self.assertEqual((round_dir / "fake.signoff.txt").read_text(encoding="utf-8").strip(), "object")
            self.assertEqual((round_dir / "fake.vote_b6.txt").read_text(encoding="utf-8").strip(), "adopt")
            self.assertEqual(len(json.loads((round_dir / "fake.h11.json").read_text(encoding="utf-8"))), 6)
            self.assertEqual(len(json.loads((round_dir / "fake.objections.json").read_text(encoding="utf-8"))), 1)
            self.assertEqual((round_dir / "fake.oracle.mjs").read_bytes(), ORACLE_SOURCE.encode("utf-8"))
            self.assertEqual((oracle_dir / "fake.mjs").read_bytes(), ORACLE_SOURCE.encode("utf-8"))
            self.assertEqual((round_dir / "fake.oracle.mjs").read_bytes(), (oracle_dir / "fake.mjs").read_bytes())


class Round4SplitTests(unittest.TestCase):
    def run_split(self, replies, round_dir, oracle_dir):
        prompts = []

        def fake_call(_member, prompt):
            text, status = replies[len(prompts)]
            prompts.append(prompt)
            return text, status

        with patch.object(meeting, "call", side_effect=fake_call), patch.object(
                meeting, "folder", return_value=str(round_dir)), patch.object(meeting, "ORACLES", str(oracle_dir)):
            usable = meeting.round4_split("fake")
        return usable, prompts

    def test_decision_and_reference_replies_produce_all_round4_artifacts(self):
        with tempfile.TemporaryDirectory() as temporary:
            round_dir = Path(temporary) / "round4"
            oracle_dir = Path(temporary) / "oracles"
            round_dir.mkdir()
            replies = [(ROUND4_DECISION_REPLY, "stop=end_turn"), (ROUND4_REFERENCE_REPLY, "stop=end_turn")]

            usable, prompts = self.run_split(replies, round_dir, oracle_dir)

            self.assertTrue(usable)
            self.assertEqual(len(prompts), 2)
            self.assertNotIn("```js", prompts[0])
            self.assertIn("150", prompts[1])
            for name in ("fake.txt", "fake.json", "fake.parse.json", "fake.signoff.txt", "fake.vote_b6.txt",
                         "fake.h11.json", "fake.objections.json", "fake.oracle.mjs", "fake.split-a.txt",
                         "fake.split-b.txt"):
                self.assertTrue((round_dir / name).is_file(), name)
            self.assertTrue((oracle_dir / "fake.mjs").is_file())
            self.assertEqual((round_dir / "fake.split-a.txt").read_text(encoding="utf-8"), ROUND4_DECISION_REPLY)
            self.assertEqual((round_dir / "fake.split-b.txt").read_text(encoding="utf-8"), ROUND4_REFERENCE_REPLY)
            parsed = json.loads((round_dir / "fake.parse.json").read_text(encoding="utf-8"))
            self.assertTrue(parsed["usable"], parsed["errors"])
            self.assertEqual(parsed["signoff"], "object")
            self.assertEqual(parsed["vote_b6"], "adopt")
            self.assertEqual(len(parsed["h11"]), 6)
            self.assertEqual(len(parsed["objections"]), 1)
            self.assertEqual((oracle_dir / "fake.mjs").read_bytes(), ORACLE_SOURCE.encode("utf-8"))

    def test_reference_reply_without_implementation_is_unusable(self):
        with tempfile.TemporaryDirectory() as temporary:
            round_dir = Path(temporary) / "round4"
            oracle_dir = Path(temporary) / "oracles"
            round_dir.mkdir()
            replies = [(ROUND4_DECISION_REPLY, "stop=end_turn"), ("No implementation returned.\n", "stop=end_turn")]

            usable, _prompts = self.run_split(replies, round_dir, oracle_dir)

            self.assertFalse(usable)
            parsed = json.loads((round_dir / "fake.parse.json").read_text(encoding="utf-8"))
            self.assertFalse(parsed["usable"])
            self.assertTrue(any("reference implementation" in error for error in parsed["errors"]))
            self.assertFalse((round_dir / "fake.oracle.mjs").exists())
            self.assertFalse((oracle_dir / "fake.mjs").exists())
            self.assertEqual((round_dir / "fake.split-b.txt").read_text(encoding="utf-8"), "No implementation returned.\n")

    def test_retry_reuses_decision_and_splits_empty_reference_into_two_fragments(self):
        with tempfile.TemporaryDirectory() as temporary:
            round_dir = Path(temporary) / "round4"
            oracle_dir = Path(temporary) / "oracles"
            round_dir.mkdir()
            (round_dir / "fake.split-a.txt").write_text(ROUND4_DECISION_REPLY, encoding="utf-8")
            replies = [(None, "EMPTY content (stop=max_tokens)"),
                       (ROUND4_CLASSIFICATION_REPLY, "stop=end_turn"), (ROUND4_MAIN_REPLY, "stop=end_turn")]

            usable, prompts = self.run_split(replies, round_dir, oracle_dir)

            self.assertTrue(usable)
            self.assertEqual(len(prompts), 3)
            self.assertIn("150", prompts[0])
            self.assertIn("classifyMessage", prompts[1])
            self.assertIn("sanitize(messages)", prompts[2])
            self.assertEqual((round_dir / "fake.split-a.txt").read_text(encoding="utf-8"), ROUND4_DECISION_REPLY)
            self.assertEqual((round_dir / "fake.split-b.txt").read_text(encoding="utf-8"), ROUND4_COMBINED_REFERENCE)
            self.assertEqual((round_dir / "fake.split-b1.txt").read_text(encoding="utf-8"), ROUND4_CLASSIFICATION_REPLY)
            self.assertEqual((round_dir / "fake.split-b2.txt").read_text(encoding="utf-8"), ROUND4_MAIN_REPLY)
            self.assertEqual((oracle_dir / "fake.mjs").read_text(encoding="utf-8"),
                             ROUND4_CLASSIFICATION_SOURCE + ORACLE_SOURCE)


RECHECK_REPLY = """RECHECK object
NOTE The reproduction does not exercise the throwing accessor.
OBJECTION H.1
reason: The proposed reproduction reads type before the hook runs.
counterexample: A throwing type accessor must be reached only inside sanitize.
required_change: Move the first property read into the hook invocation.
END
"""


class RecheckParserTests(unittest.TestCase):
    def test_fake_recheck_reply_parses_confirmation_state_and_counterexample(self):
        parsed = meeting.parse_recheck(RECHECK_REPLY)

        self.assertTrue(parsed["usable"], parsed["errors"])
        self.assertEqual(parsed["recheck"], "object")
        self.assertEqual(parsed["note"], "The reproduction does not exercise the throwing accessor.")
        self.assertEqual(parsed["objections"][0]["clause"], "H.1")
        self.assertIn("throwing type accessor", parsed["objections"][0]["counterexample"])

    def test_recheck_object_without_counterexample_is_unusable(self):
        parsed = meeting.parse_recheck("RECHECK object\nNOTE No concrete example was supplied.\n")

        self.assertFalse(parsed["usable"])
        self.assertTrue(any("OBJECTION" in error for error in parsed["errors"]))

    def test_save_recheck_answer_writes_exact_recheck_json_path(self):
        reply = "RECHECK confirm\nNOTE The reproduction is confirmed.\n"
        with tempfile.TemporaryDirectory() as temporary:
            round_dir = Path(temporary) / "round4"
            round_dir.mkdir()
            with patch.object(meeting, "folder", return_value=str(round_dir)):
                parsed = meeting.save_recheck_answer(4, "fake", reply)

            self.assertTrue(parsed["usable"], parsed["errors"])
            saved = json.loads((round_dir / "fake.recheck.json").read_text(encoding="utf-8"))
            self.assertEqual(saved["recheck"], "confirm")
            self.assertEqual(saved["note"], "The reproduction is confirmed.")
            self.assertEqual(saved["objections"], [])
            self.assertEqual((round_dir / "fake.recheck.txt").read_text(encoding="utf-8"), reply)

    def test_recheck_prompt_attaches_existing_member_reproduction(self):
        with tempfile.TemporaryDirectory() as temporary:
            round_dir = Path(temporary) / "round4"
            round_dir.mkdir()
            (round_dir / "fake.repro.md").write_text("REPRODUCED: exact counterexample\n", encoding="utf-8")
            with patch.object(meeting, "folder", return_value=str(round_dir)):
                prompt = meeting.recheck_prompt(4, "fake")

            self.assertIn("REPRODUCED: exact counterexample", prompt)
            self.assertIn("RECHECK confirm | object", prompt)


if __name__ == "__main__":
    unittest.main()
