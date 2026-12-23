# -*- coding: utf-8 -*-
import importlib.util
import io
import json
import os
from pathlib import Path
import re
import subprocess
import sys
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

ROUND5_DECISION_REPLY = """SIGNOFF object
I6 1 confirm
END
I6 2 object
reason: The invalid-paper channel needs an explicit example.
END
I6 3 confirm
END
I6 4 confirm
END
OBJECTION I.2
reason: The reporting channel needs a reproducible boundary case.
counterexample: An ordinary array changes index two before splice throws.
required_change: Retain the invalid-paper result and name that array.
END
"""
ROUND5_B1_SOURCE = """function classifyBlank(value) {
  for (let index = 0; index < value.length; index += 1) {
    if (value[index] !== ' ') return false;
  }
  return true;
}
export function classifyMessage(message) {
  return { action: 'keep', blank: classifyBlank('') };
}
"""
ROUND5_B2_SOURCE = """export const nonAtomicFailures = [];
export function sanitizeApplyDecision(messages, index, decision) {
  if (decision.action === 'remove') {
    messages.splice(index, 1);
    return true;
  }
  return false;
}
"""
ROUND5_B3_SOURCE = """import { classifyMessage } from './classify.mjs';
import { nonAtomicFailures, sanitizeApplyDecision } from './rewrite.mjs';

export default function sanitize(messages) {
  nonAtomicFailures.length = 0;
  for (let index = 0; index < messages.length;) {
    const decision = classifyMessage(messages[index]);
    if (decision && sanitizeApplyDecision(messages, index, decision)) continue;
    index += 1;
  }
  return messages;
}
"""
ROUND5_B1_REPLY = "classify.mjs\n```js\n" + ROUND5_B1_SOURCE + "```\n"
ROUND5_B2_REPLY = "rewrite.mjs\n```js\n" + ROUND5_B2_SOURCE + "```\n"
ROUND5_B3_REPLY = "sanitize.mjs\n```js\n" + ROUND5_B3_SOURCE + "```\n"
ROUND5_INDEX_SOURCE = ("export { default } from './sanitize.mjs';\n"
                       "export { nonAtomicFailures } from './rewrite.mjs';\n")
ROUND5_COMBINED_REPLY = ROUND5_DECISION_REPLY + "index.mjs\n```js\n" + ROUND5_INDEX_SOURCE + "```\n"

ROUND6_SPEC = """## A. Contract (normative)
contract marker
## H. Amendments after round 3 (v2)
### H.1 A6 — an exception while classifying
A6 marker
### H.3 C2 and C4 — no copy; value signatures
value signature marker
### H.5 C1 — contract reference implementation
unrelated interface marker
### H.6 Section F — additional self-checks
1. Earlier facility item.
## I. Amendments after round 4 (v3)
### I.1 A1 and A3 case (v) — blankness
blankness marker
### I.2 A6 and B9 — a mutation that fails
later A6 marker
### I.3 C2 — the result of a case
result marker
### I.4 H.3 — value signature and trim comparison
later value signature marker
### I.6 Points the secretariat decided
1. Earlier item.
## J. Amendments after round 5 (v4)
### J.1 A6 — blankness
amendment marker
### J.2 Record of round 5
record marker
### J.3 Value signature — audit
signature audit marker
### J.4 H.3 — value signature (v4)
signature rules marker
### J.5 C7 — supported values (v4)
supported values marker
### J.6 Points the secretariat decided
1. First new item.
2. Second new item.
3. Third new item.
### J.7 C1 — a reference implementation of several modules
module rules marker
## K. Later unrelated amendment
later unrelated marker
"""
ROUND6_DECISION_REPLY = """SIGNOFF approve
J6 1 confirm
END
J6 2 confirm
END
J6 3 confirm
END
"""

ROUND6_CHUNK_BALLOT = """### J.6 Points the secretariat decided

Chunked ballot introduction.
1. J.1: Alpha ballot text.
2. J.1: Beta ballot text.
3. J.2: Gamma ballot text.
4. J.2: Delta ballot text.
5. J.3: Epsilon ballot text.
6. J.4: Zeta ballot text.
7. J.4, J.5: Eta ballot text.
8. J.5: Theta ballot text.
9. J.3: Iota ballot text.
10. J.4: Kappa ballot text.
11. J.7: Lambda ballot text.

"""
ROUND6_CHUNK_SPEC = (ROUND6_SPEC[:ROUND6_SPEC.index("### J.6")] + ROUND6_CHUNK_BALLOT
                     + ROUND6_SPEC[ROUND6_SPEC.index("### J.7"):])


def signing_chunk_reply(letter, first, last, object_reasons=None):
    reasons = object_reasons or {}
    lines = []
    for item in range(first, last + 1):
        decision = "object" if item in reasons else "confirm"
        lines.append("%s6 %d %s" % (letter, item, decision))
        if item in reasons:
            lines.append("reason: " + reasons[item])
        lines.append("END")
    return "\n".join(lines) + "\n"


def round6_chunk_reply(first, last):
    return signing_chunk_reply("J", first, last)


def round7_ballot_items(letter, count):
    references = {"I": ("I.1", "I.2", "I.3"),
                  "J": ("J.1", "J.2", "J.3", "J.4", "J.5", "J.7"),
                  "K": ("K.1", "K.2")}
    selectors = references[letter]
    return "\n".join("%d. %s: %s ballot item %d." % (item, selectors[(item - 1) % len(selectors)], letter, item)
                     for item in range(1, count + 1))


ROUND7_EARLIER_SPEC = ROUND6_SPEC.replace(
    "### I.6 Points the secretariat decided\n1. Earlier item.",
    "### I.6 Points the secretariat decided\n" + round7_ballot_items("I", 4)).replace(
    "### J.6 Points the secretariat decided\n1. First new item.\n2. Second new item.\n3. Third new item.",
    "### J.6 Points the secretariat decided\n" + round7_ballot_items("J", 15)).replace(
    "## K. Later unrelated amendment\nlater unrelated marker",
    "## K. Amendments after round 6 (v5)\n"
    "### K.1 First K reference\nfirst K marker\n"
    "### K.2 Second K reference\nsecond K marker\n"
    "### K.6 Points the secretariat decided\n" + round7_ballot_items("K", 11))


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
            instruction = prompts[0].split("The only attached material", 1)[0]
            self.assertTrue(instruction.strip())
            self.assertNotIn("```js", instruction)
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


class Round5FlowTests(unittest.TestCase):
    def run_round5(self, replies, round_dir, oracle_dir):
        prompts = []

        def fake_call(_member, prompt, **_kwargs):
            text, status = replies[len(prompts)]
            prompts.append(prompt)
            return text, status

        with patch.object(meeting, "call", side_effect=fake_call), patch.object(
                meeting, "folder", return_value=str(round_dir)), patch.object(meeting, "ORACLES", str(oracle_dir)):
            usable = meeting.round5("fake")
        return usable, prompts

    def test_decision_and_three_fragments_produce_complete_module_and_artifacts(self):
        with tempfile.TemporaryDirectory() as temporary:
            round_dir = Path(temporary) / "round5"
            oracle_dir = Path(temporary) / "oracles"
            round_dir.mkdir()
            oracle_dir.mkdir()
            old_oracle = b"// round four oracle\n"
            (oracle_dir / "fake.mjs").write_bytes(old_oracle)
            replies = [(ROUND5_DECISION_REPLY, "stop=end_turn"), (ROUND5_B1_REPLY, "stop=end_turn"),
                       (ROUND5_B2_REPLY, "stop=end_turn"), (ROUND5_B3_REPLY, "stop=end_turn")]

            usable, prompts = self.run_round5(replies, round_dir, oracle_dir)

            self.assertTrue(usable)
            self.assertEqual(len(prompts), 4)
            self.assertIn("SIGNOFF approve | object", prompts[0])
            self.assertIn("I6 4 confirm | object", prompts[0])
            self.assertIn("Do not write a reference implementation", prompts[0])
            self.assertIn("60 lines", prompts[1])
            self.assertIn(ROUND5_B1_REPLY, prompts[2])
            self.assertIn(ROUND5_B1_REPLY, prompts[3])
            self.assertIn(ROUND5_B2_REPLY, prompts[3])
            for prompt in prompts:
                self.assertIn("### I.6 Points the secretariat decided", prompt)
            for name in ("fake.txt", "fake.json", "fake.parse.json", "fake.signoff.txt", "fake.i6.json",
                         "fake.objections.json", "fake.index.mjs", "fake.assemble.log", "fake.assemble.json",
                         "fake.split-a.txt", "fake.split-a.json", "fake.split-b1.txt", "fake.split-b1.json",
                         "fake.split-b2.txt", "fake.split-b2.json", "fake.split-b3.txt", "fake.split-b3.json"):
                self.assertTrue((round_dir / name).is_file(), name)
            parsed = json.loads((round_dir / "fake.parse.json").read_text(encoding="utf-8"))
            self.assertTrue(parsed["usable"], parsed["errors"])
            self.assertEqual(parsed["signoff"], "object")
            self.assertEqual(len(parsed["i6"]), 4)
            self.assertEqual(parsed["i6"][1]["decision"], "object")
            self.assertEqual(parsed["i6"][1]["reason"], "The invalid-paper channel needs an explicit example.")
            self.assertEqual(len(parsed["objections"]), 1)
            self.assertEqual((round_dir / "fake.index.mjs").read_bytes(), ROUND5_INDEX_SOURCE.encode("utf-8"))
            self.assertEqual((oracle_dir / "fake" / "classify.mjs").read_bytes(), ROUND5_B1_SOURCE.encode("utf-8"))
            self.assertEqual((oracle_dir / "fake" / "rewrite.mjs").read_bytes(), ROUND5_B2_SOURCE.encode("utf-8"))
            self.assertEqual((oracle_dir / "fake" / "sanitize.mjs").read_bytes(), ROUND5_B3_SOURCE.encode("utf-8"))
            self.assertEqual((oracle_dir / "fake" / "index.mjs").read_bytes(), ROUND5_INDEX_SOURCE.encode("utf-8"))
            self.assertEqual((oracle_dir / "round4" / "fake.mjs").read_bytes(), old_oracle)
            checked = subprocess.run(["node", "--check", str(oracle_dir / "fake" / "index.mjs")],
                                     capture_output=True, text=True, check=False)
            self.assertEqual(checked.returncode, 0, checked.stdout + checked.stderr)

    def test_missing_b2_is_unusable_and_does_not_replace_or_archive_oracle(self):
        with tempfile.TemporaryDirectory() as temporary:
            round_dir = Path(temporary) / "round5"
            oracle_dir = Path(temporary) / "oracles"
            round_dir.mkdir()
            oracle_dir.mkdir()
            old_oracle = b"// keep the round four oracle\n"
            (oracle_dir / "fake.mjs").write_bytes(old_oracle)
            replies = [(ROUND5_DECISION_REPLY, "stop=end_turn"), (ROUND5_B1_REPLY, "stop=end_turn"),
                       ("", "EMPTY content (stop=max_tokens)"), (ROUND5_B3_REPLY, "stop=end_turn")]

            usable, prompts = self.run_round5(replies, round_dir, oracle_dir)

            self.assertFalse(usable)
            self.assertEqual(len(prompts), 3)
            parsed = json.loads((round_dir / "fake.parse.json").read_text(encoding="utf-8"))
            self.assertFalse(parsed["usable"])
            self.assertTrue(any("reference implementation" in error for error in parsed["errors"]))
            self.assertEqual((round_dir / "fake.split-b2.txt").read_text(encoding="utf-8"), "")
            self.assertFalse((round_dir / "fake.split-b3.txt").exists())
            self.assertFalse((round_dir / "fake.index.mjs").exists())
            self.assertFalse((round_dir / "fake.signoff.txt").exists())
            self.assertFalse((oracle_dir / "fake").exists())
            self.assertEqual((oracle_dir / "fake.mjs").read_bytes(), old_oracle)
            self.assertFalse((oracle_dir / "round4" / "fake.mjs").exists())


class SigningRoundTests(unittest.TestCase):
    def test_round6_prompt_reads_letter_and_item_count_from_spec(self):
        with tempfile.TemporaryDirectory() as temporary:
            Path(temporary, "spec.md").write_text(ROUND6_SPEC, encoding="utf-8")
            with patch.object(meeting, "HERE", temporary):
                prompt = meeting.signing_prompt(6, "a")

        self.assertIn("J6 1 confirm | object", prompt)
        self.assertIn("J6 3 confirm | object", prompt)
        self.assertNotIn("J6 4 confirm | object", prompt)
        self.assertIn("section J as a whole", prompt)

    def test_empty_round5_decision_stops_before_b1(self):
        with tempfile.TemporaryDirectory() as temporary:
            round_dir = Path(temporary) / "round5"
            oracle_dir = Path(temporary) / "oracles"
            round_dir.mkdir()
            replies = [("", "EMPTY content (stop=max_tokens)")] * 4

            usable, prompts = Round5FlowTests().run_round5(replies, round_dir, oracle_dir)

            self.assertFalse(usable)
            self.assertEqual(len(prompts), 1)
            self.assertFalse((round_dir / "fake.split-b1.txt").exists())

    def test_unusable_round5_decision_stops_before_b1(self):
        with tempfile.TemporaryDirectory() as temporary:
            round_dir = Path(temporary) / "round5"
            oracle_dir = Path(temporary) / "oracles"
            round_dir.mkdir()
            replies = [("SIGNOFF maybe\n", "stop=end_turn")] * 4

            usable, prompts = Round5FlowTests().run_round5(replies, round_dir, oracle_dir)

            self.assertFalse(usable)
            self.assertEqual(len(prompts), 1)
            self.assertFalse((round_dir / "fake.split-b1.txt").exists())

    def test_existing_member_lock_prevents_all_new_writes(self):
        with tempfile.TemporaryDirectory() as temporary:
            round_dir = Path(temporary) / "round5"
            round_dir.mkdir()
            (round_dir / "fake.lock").write_text("held\n", encoding="utf-8")
            with patch.object(meeting, "folder", return_value=str(round_dir)), patch.object(
                    meeting, "round5", return_value=True) as run:
                usable = meeting.run_member_round(5, "fake")

            self.assertFalse(usable)
            run.assert_not_called()
            self.assertEqual([path.name for path in round_dir.iterdir()], ["fake.lock"])

    def test_main_dispatches_round6(self):
        with patch.object(sys, "argv", ["meeting.py", "round", "6", "fake"]), patch.object(
                meeting, "run_member_round", return_value=True) as run:
            result = meeting.main()

        self.assertEqual(result, 0)
        run.assert_called_once_with(6, "fake")

    def test_main_allows_recheck6(self):
        with patch.object(sys, "argv", ["meeting.py", "recheck", "6", "fake"]), patch.object(
                meeting, "recheck", return_value=True) as check:
            result = meeting.main()

        self.assertEqual(result, 0)
        check.assert_called_once_with(6, "fake")

    def test_digest_round6_uses_dynamic_vote_kind(self):
        with tempfile.TemporaryDirectory() as temporary:
            round_dir = Path(temporary) / "round6"
            round_dir.mkdir()
            (round_dir / "fake.json").write_text("[]", encoding="utf-8")
            parsed = {"usable": True, "signoff": "approve", "oracle_filename": "fake.mjs", "vote_kind": "J6",
                      "votes": [{"item": 2, "decision": "object", "reason": "Concrete case."}],
                      "objections": []}
            (round_dir / "fake.parse.json").write_text(json.dumps(parsed), encoding="utf-8")
            with patch.object(meeting, "folder", return_value=str(round_dir)), patch(
                    "sys.stdout", new_callable=io.StringIO) as output:
                meeting.digest(6)

        self.assertIn("J6.2 object", output.getvalue())


class MiniMaxChunkFlowTests(unittest.TestCase):
    def run_round(self, replies, spec_dir, round_dir, oracle_dir, round_number=6):
        prompts = []

        def fake_call(_member, prompt, **_kwargs):
            if not replies:
                raise AssertionError("cached answers must prevent new requests")
            text, status = replies[len(prompts)]
            prompts.append(prompt)
            return text, status

        with patch.object(meeting, "HERE", str(spec_dir)), patch.object(
                meeting, "call", side_effect=fake_call), patch.object(
                meeting, "folder", return_value=str(round_dir)), patch.object(meeting, "ORACLES", str(oracle_dir)):
            usable = meeting.signing_round(round_number, "minimax")
        return usable, prompts

    def make_directories(self, temporary, round_number=6, spec=ROUND6_CHUNK_SPEC):
        spec_dir = Path(temporary)
        (spec_dir / "spec.md").write_text(spec, encoding="utf-8")
        round_dir = spec_dir / ("round%d" % round_number)
        oracle_dir = spec_dir / "oracles"
        round_dir.mkdir()
        return spec_dir, round_dir, oracle_dir

    def digest_output(self, spec_dir, round_dir, round_number):
        with patch.object(meeting, "HERE", str(spec_dir)), patch.object(
                meeting, "folder", return_value=str(round_dir)), patch(
                "sys.stdout", new_callable=io.StringIO) as output:
            meeting.digest(round_number)
        return output.getvalue()

    def test_eighteen_items_use_six_three_item_decision_chunks(self):
        with tempfile.TemporaryDirectory() as temporary:
            spec = ROUND6_SPEC.replace(
                "### J.6 Points the secretariat decided\n1. First new item.\n2. Second new item.\n3. Third new item.",
                "### J.6 Points the secretariat decided\n" + round7_ballot_items("J", 18))
            spec_dir, round_dir, _oracle_dir = self.make_directories(temporary, spec=spec)
            prompts = []

            def fake_call(_member, prompt, **_kwargs):
                prompts.append(prompt)
                match = re.search(r"vote on J\.6 items ([0-9]+) through ([0-9]+)", prompt)
                if match is None:
                    return "SIGNOFF approve\n", "stop=end_turn"
                first, last = int(match.group(1)), int(match.group(2))
                return signing_chunk_reply("J", first, last), "stop=end_turn"

            with patch.object(meeting, "HERE", str(spec_dir)), patch.object(
                    meeting, "call", side_effect=fake_call), patch.object(
                    meeting, "folder", return_value=str(round_dir)), patch.object(
                    meeting, "minimax_earlier_ballots", return_value=([], [])):
                decision, status = meeting.minimax_signing_decision(6)

            ranges = []
            for prompt in prompts:
                match = re.search(r"vote on J\.6 items ([0-9]+) through ([0-9]+)", prompt)
                if match:
                    ranges.append((int(match.group(1)), int(match.group(2))))
            expected = [(1, 3), (4, 6), (7, 9), (10, 12), (13, 15), (16, 18)]
            self.assertEqual(ranges, expected)
            self.assertEqual(len(prompts), 7)
            self.assertEqual(status, "complete")
            self.assertIn("J6 18 confirm", prompts[-1])
            with patch.object(meeting, "HERE", str(spec_dir)):
                parsed = meeting.parse_signing_answer(6, decision)
            self.assertEqual(meeting.decision_errors(parsed), [])
            self.assertEqual([vote["item"] for vote in parsed["votes"]], list(range(1, 19)))
            for index, (first, last) in enumerate(expected, 1):
                path = round_dir / ("minimax.split-a-chunk%d.txt" % index)
                self.assertEqual(path.read_text(encoding="utf-8"), signing_chunk_reply("J", first, last))
            self.assertFalse((round_dir / "minimax.split-a-chunk7.txt").exists())

    def test_four_chunks_and_signoff_parse_as_one_complete_decision(self):
        with tempfile.TemporaryDirectory() as temporary:
            spec_dir, round_dir, oracle_dir = self.make_directories(temporary)
            ranges = [(1, 3), (4, 6), (7, 9), (10, 11)]
            chunks = [round6_chunk_reply(first, last) for first, last in ranges]
            replies = [("I6 1 confirm\nEND\n", "stop=end_turn")]
            replies += [(text, "stop=end_turn") for text in chunks]
            replies += [("SIGNOFF approve\n", "stop=end_turn"), (ROUND5_B1_REPLY, "stop=end_turn"),
                        (ROUND5_B2_REPLY, "stop=end_turn"), (ROUND5_B3_REPLY, "stop=end_turn")]

            with patch.object(meeting, "MINIMAX_ASK_IMPLEMENTATION", True):
                usable, prompts = self.run_round(replies, spec_dir, round_dir, oracle_dir)

            self.assertTrue(usable)
            self.assertEqual(len(prompts), 9)
            for prompt in prompts[:5]:
                self.assertNotIn("SIGNOFF approve | object", prompt)
            self.assertIn("SIGNOFF approve | object", prompts[5])
            self.assertIn("I6 1 confirm", prompts[5])
            self.assertIn("J6 1 confirm", prompts[5])
            self.assertIn("J6 11 confirm", prompts[5])
            parsed = json.loads((round_dir / "minimax.parse.json").read_text(encoding="utf-8"))
            self.assertTrue(parsed["usable"], parsed["errors"])
            self.assertEqual(parsed["signoff"], "approve")
            self.assertEqual([vote["item"] for vote in parsed["votes"]], list(range(1, 12)))
            for index, chunk in enumerate(chunks, 1):
                path = round_dir / ("minimax.split-a-chunk%d.txt" % index)
                self.assertEqual(path.read_text(encoding="utf-8"), chunk)
            self.assertEqual((round_dir / "minimax.split-a-signoff.txt").read_text(encoding="utf-8"),
                             "SIGNOFF approve\n")

            with patch.object(meeting, "MINIMAX_ASK_IMPLEMENTATION", True):
                cached_usable, cached_prompts = self.run_round([], spec_dir, round_dir, oracle_dir)
            self.assertTrue(cached_usable)
            self.assertEqual(cached_prompts, [])

    def test_minimax_decision_only_is_usable_and_digest_says_reference_not_required(self):
        with tempfile.TemporaryDirectory() as temporary:
            spec_dir, round_dir, oracle_dir = self.make_directories(temporary)
            chunks = [round6_chunk_reply(1, 3), round6_chunk_reply(4, 6),
                      round6_chunk_reply(7, 9), round6_chunk_reply(10, 11)]
            replies = [("I6 1 confirm\nEND\n", "stop=end_turn")]
            replies += [(text, "stop=end_turn") for text in chunks]
            replies += [("SIGNOFF approve\n", "stop=end_turn"), (ROUND5_B1_REPLY, "stop=end_turn"),
                        (ROUND5_B2_REPLY, "stop=end_turn"), (ROUND5_B3_REPLY, "stop=end_turn")]

            usable, prompts = self.run_round(replies, spec_dir, round_dir, oracle_dir)

            self.assertTrue(usable)
            self.assertEqual(len(prompts), 6)
            self.assertFalse(any(" SPLIT B" in prompt for prompt in prompts))
            parsed = json.loads((round_dir / "minimax.parse.json").read_text(encoding="utf-8"))
            self.assertTrue(parsed["usable"], parsed["errors"])
            self.assertEqual(parsed["signoff"], "approve")
            self.assertIsNone(parsed["oracle_filename"])
            self.assertEqual([vote["item"] for vote in parsed["votes"]], list(range(1, 12)))
            for name in ("minimax.signoff.txt", "minimax.j6.json", "minimax.objections.json"):
                self.assertTrue((round_dir / name).is_file(), name)
            for part in ("b1", "b2", "b3"):
                self.assertFalse((round_dir / ("minimax.split-" + part + ".txt")).exists())
            self.assertFalse((round_dir / "minimax.index.mjs").exists())

            digest = self.digest_output(spec_dir, round_dir, 6)
            self.assertIn("signoff: approve | 参照实现：未要求", digest)
            self.assertIn("J6.11 confirm", digest)

            cached_usable, cached_prompts = self.run_round([], spec_dir, round_dir, oracle_dir)
            self.assertTrue(cached_usable)
            self.assertEqual(cached_prompts, [])

    def test_missing_chunk_is_unusable_and_rerun_reuses_received_chunks(self):
        with tempfile.TemporaryDirectory() as temporary:
            spec_dir, round_dir, oracle_dir = self.make_directories(temporary)
            first_chunk = round6_chunk_reply(1, 3)
            replies = [("I6 1 confirm\nEND\n", "stop=end_turn"),
                       (first_chunk, "stop=end_turn"), ("", "EMPTY content (stop=max_tokens)")]

            usable, prompts = self.run_round(replies, spec_dir, round_dir, oracle_dir)

            self.assertFalse(usable)
            self.assertEqual(len(prompts), 3)
            parsed = json.loads((round_dir / "minimax.parse.json").read_text(encoding="utf-8"))
            self.assertFalse(parsed["usable"])
            self.assertTrue(any("J6 must contain items 1 through 11" in error for error in parsed["errors"]))
            self.assertTrue(any("SIGNOFF must occur once" in error for error in parsed["errors"]))
            self.assertEqual((round_dir / "minimax.split-a-chunk1.txt").read_text(encoding="utf-8"), first_chunk)
            self.assertFalse((round_dir / "minimax.split-a-signoff.txt").exists())
            self.assertFalse((round_dir / "minimax.split-b1.txt").exists())

            remaining = [(round6_chunk_reply(4, 6), "stop=end_turn"),
                         (round6_chunk_reply(7, 9), "stop=end_turn"),
                         (round6_chunk_reply(10, 11), "stop=end_turn"),
                         ("SIGNOFF approve\n", "stop=end_turn")]
            rerun_usable, rerun_prompts = self.run_round(remaining, spec_dir, round_dir, oracle_dir)

            self.assertTrue(rerun_usable)
            self.assertEqual(len(rerun_prompts), 4)
            self.assertIn("J6 4 confirm | object", rerun_prompts[0])
            self.assertNotIn("J6 1 confirm | object", rerun_prompts[0])
            parsed = json.loads((round_dir / "minimax.parse.json").read_text(encoding="utf-8"))
            self.assertEqual([vote["item"] for vote in parsed["votes"]], list(range(1, 12)))

    def test_round7_archives_earlier_chunks_and_lists_all_ballots_in_digest(self):
        with tempfile.TemporaryDirectory() as temporary:
            spec_dir, round_dir, oracle_dir = self.make_directories(
                temporary, round_number=7, spec=ROUND7_EARLIER_SPEC)
            earlier_chunks = [
                ("I", 1, signing_chunk_reply("I", 1, 3, {2: "Earlier I objection."})),
                ("I", 2, signing_chunk_reply("I", 4, 4)),
                ("J", 1, signing_chunk_reply("J", 1, 3)),
                ("J", 2, signing_chunk_reply("J", 4, 6, {6: "Earlier J objection."})),
                ("J", 3, signing_chunk_reply("J", 7, 9)),
                ("J", 4, signing_chunk_reply("J", 10, 12)),
                ("J", 5, signing_chunk_reply("J", 13, 15)),
            ]
            current_chunks = [signing_chunk_reply("K", 1, 3), signing_chunk_reply("K", 4, 6),
                              signing_chunk_reply("K", 7, 9), signing_chunk_reply("K", 10, 11)]
            replies = [(text, "stop=end_turn") for _letter, _index, text in earlier_chunks]
            replies += [(text, "stop=end_turn") for text in current_chunks]
            replies += [("SIGNOFF approve\n", "stop=end_turn")]

            usable, prompts = self.run_round(replies, spec_dir, round_dir, oracle_dir, round_number=7)

            self.assertTrue(usable)
            self.assertEqual(len(prompts), 12)
            request_ranges = [("I", 1, 3), ("I", 4, 4),
                              ("J", 1, 3), ("J", 4, 6), ("J", 7, 9), ("J", 10, 12), ("J", 13, 15),
                              ("K", 1, 3), ("K", 4, 6), ("K", 7, 9), ("K", 10, 11)]
            for prompt, (letter, first, last) in zip(prompts, request_ranges):
                self.assertIn("vote on %s.6 items %d through %d" % (letter, first, last), prompt)
                self.assertNotIn("SIGNOFF approve | object", prompt)
            signoff_prompt = prompts[11]
            self.assertIn("SIGNOFF approve | object", signoff_prompt)
            self.assertIn("I6 2 object\nreason: Earlier I objection.", signoff_prompt)
            self.assertIn("J6 6 object\nreason: Earlier J objection.", signoff_prompt)
            self.assertIn("J6 15 confirm", signoff_prompt)
            self.assertIn("K6 11 confirm", signoff_prompt)

            for letter, index, text in earlier_chunks:
                base = round_dir / ("minimax.ballot-%s6-chunk%d" % (letter, index))
                self.assertEqual(Path(str(base) + ".txt").read_text(encoding="utf-8"), text)
                self.assertTrue(json.loads(Path(str(base) + ".json").read_text(encoding="utf-8")))
            for index, text in enumerate(current_chunks, 1):
                self.assertEqual((round_dir / ("minimax.split-a-chunk%d.txt" % index)).read_text(encoding="utf-8"), text)
                self.assertTrue(json.loads((round_dir / ("minimax.split-a-chunk%d.json" % index)).read_text(encoding="utf-8")))
            for name in ("minimax.txt", "minimax.json", "minimax.parse.json",
                         "minimax.split-a-signoff.txt", "minimax.split-a-signoff.json"):
                self.assertTrue((round_dir / name).is_file(), name)
            parsed = json.loads((round_dir / "minimax.parse.json").read_text(encoding="utf-8"))
            self.assertTrue(parsed["usable"], parsed["errors"])
            self.assertEqual([vote["item"] for vote in parsed["votes"]], list(range(1, 12)))

            digest = self.digest_output(spec_dir, round_dir, 7)
            for letter, index, _text in earlier_chunks:
                self.assertIn("earlier ballot %s6 chunk %d: archived" % (letter, index), digest)
            for letter, count in (("I", 4), ("J", 15), ("K", 11)):
                for item in range(1, count + 1):
                    self.assertIn("%s6.%d" % (letter, item), digest)
            self.assertIn("I6.2 object: Earlier I objection.", digest)
            self.assertIn("J6.6 object: Earlier J objection.", digest)

            cached_usable, cached_prompts = self.run_round([], spec_dir, round_dir, oracle_dir, round_number=7)
            self.assertTrue(cached_usable)
            self.assertEqual(cached_prompts, [])

    def test_round7_missing_earlier_j6_chunk_still_completes_and_digest_names_it(self):
        with tempfile.TemporaryDirectory() as temporary:
            spec_dir, round_dir, oracle_dir = self.make_directories(
                temporary, round_number=7, spec=ROUND7_EARLIER_SPEC)
            replies = [
                (signing_chunk_reply("I", 1, 3), "stop=end_turn"),
                (signing_chunk_reply("I", 4, 4), "stop=end_turn"),
                (signing_chunk_reply("J", 1, 3), "stop=end_turn"),
                ("", "EMPTY content (stop=max_tokens)"),
                (signing_chunk_reply("J", 7, 9), "stop=end_turn"),
                (signing_chunk_reply("J", 10, 12), "stop=end_turn"),
                (signing_chunk_reply("J", 13, 15), "stop=end_turn"),
                (signing_chunk_reply("K", 1, 3), "stop=end_turn"),
                (signing_chunk_reply("K", 4, 6), "stop=end_turn"),
                (signing_chunk_reply("K", 7, 9), "stop=end_turn"),
                (signing_chunk_reply("K", 10, 11), "stop=end_turn"),
                ("SIGNOFF approve\n", "stop=end_turn"),
            ]

            with patch("sys.stdout", new_callable=io.StringIO) as logged:
                usable, prompts = self.run_round(replies, spec_dir, round_dir, oracle_dir, round_number=7)

            self.assertTrue(usable)
            self.assertIn("earlier-J6-chunk-2 MISSING", logged.getvalue())
            self.assertIn("missing earlier ballot J6 chunk 2", logged.getvalue())
            self.assertEqual(len(prompts), 12)
            self.assertIn("vote on K.6 items 1 through 3", prompts[7])
            signoff_prompt = prompts[11]
            self.assertIn("SIGNOFF approve | object", signoff_prompt)
            self.assertIn("J6 1 confirm", signoff_prompt)
            self.assertIn("J6 11 confirm", signoff_prompt)
            self.assertNotIn("J6 6 confirm\n", signoff_prompt)
            self.assertIn("K6 11 confirm", signoff_prompt)
            self.assertEqual((round_dir / "minimax.ballot-J6-chunk2.txt").read_text(encoding="utf-8"), "")
            self.assertEqual(json.loads((round_dir / "minimax.ballot-J6-chunk2.json").read_text(encoding="utf-8")), [])
            parsed = json.loads((round_dir / "minimax.parse.json").read_text(encoding="utf-8"))
            self.assertTrue(parsed["usable"], parsed["errors"])
            self.assertEqual(parsed["signoff"], "approve")
            self.assertEqual([vote["item"] for vote in parsed["votes"]], list(range(1, 12)))

            digest = self.digest_output(spec_dir, round_dir, 7)
            self.assertIn("earlier ballot J6 chunk 2: MISSING", digest)
            self.assertIn("earlier ballot J6 chunk 1: archived", digest)
            self.assertIn("earlier ballot J6 chunk 3: archived", digest)
            self.assertIn("J6.1 confirm", digest)
            self.assertIn("J6.11 confirm", digest)
            self.assertNotIn("J6.6 confirm", digest)
            self.assertIn("K6.11 confirm", digest)


class MiniMaxRequestTests(unittest.TestCase):
    def test_minimax_decision_chunks_attach_only_items_and_referenced_sections(self):
        with tempfile.TemporaryDirectory() as temporary:
            Path(temporary, "spec.md").write_text(ROUND6_CHUNK_SPEC, encoding="utf-8")
            with patch.object(meeting, "HERE", temporary):
                prompts = [meeting.minimax_decision_chunk_prompt(6, index) for index in range(4)]
                first_via_existing_entry = meeting.signing_prompt(6, "a", member="minimax")

        self.assertEqual(first_via_existing_entry, prompts[0])
        first, second, third, fourth = prompts
        for prompt in prompts:
            self.assertIn("### J.6 Points the secretariat decided", prompt)
            self.assertIn("Chunked ballot introduction.", prompt)
            self.assertNotIn("SIGNOFF approve | object", prompt)
        self.assertIn("1. J.1: Alpha ballot text.", first)
        self.assertIn("J6 3 confirm | object", first)
        self.assertNotIn("4. J.2: Delta ballot text.", first)
        self.assertNotIn("J6 4 confirm | object", first)
        for marker in ("amendment marker", "record marker"):
            self.assertIn(marker, first)
        for marker in ("signature audit marker", "signature rules marker", "supported values marker",
                       "module rules marker"):
            self.assertNotIn(marker, first)
        self.assertIn("4. J.2: Delta ballot text.", second)
        self.assertIn("J6 6 confirm | object", second)
        self.assertNotIn("J6 7 confirm | object", second)
        for marker in ("record marker", "signature audit marker", "signature rules marker"):
            self.assertIn(marker, second)
        for marker in ("amendment marker", "supported values marker", "module rules marker"):
            self.assertNotIn(marker, second)
        self.assertIn("7. J.4, J.5: Eta ballot text.", third)
        self.assertIn("J6 9 confirm | object", third)
        self.assertNotIn("J6 10 confirm | object", third)
        for marker in ("signature audit marker", "signature rules marker", "supported values marker"):
            self.assertIn(marker, third)
        for marker in ("amendment marker", "record marker", "module rules marker"):
            self.assertNotIn(marker, third)
        self.assertIn("11. J.7: Lambda ballot text.", fourth)
        self.assertIn("J6 11 confirm | object", fourth)
        for marker in ("signature rules marker", "module rules marker"):
            self.assertIn(marker, fourth)
        for marker in ("amendment marker", "record marker", "signature audit marker", "supported values marker"):
            self.assertNotIn(marker, fourth)

    def test_unparsed_chunk_reference_falls_back_to_full_amendment(self):
        with tempfile.TemporaryDirectory() as temporary:
            Path(temporary, "spec.md").write_text(ROUND6_SPEC, encoding="utf-8")
            with patch.object(meeting, "HERE", temporary):
                prompt = meeting.minimax_decision_chunk_prompt(6, 0)

        self.assertIn("## J. Amendments after round 5 (v4)", prompt)
        for selector in ("J.1", "J.2", "J.3", "J.4", "J.5", "J.6", "J.7"):
            with self.subTest(selector=selector):
                self.assertIn("### " + selector, prompt)
        self.assertNotIn("## A. Contract", prompt)
        self.assertNotIn("## K. Later unrelated amendment", prompt)
        self.assertNotIn("SIGNOFF approve | object", prompt)

    def test_kimi_decision_still_contains_full_specification(self):
        with tempfile.TemporaryDirectory() as temporary:
            Path(temporary, "spec.md").write_text(ROUND6_SPEC, encoding="utf-8")
            with patch.object(meeting, "HERE", temporary):
                prompt = meeting.signing_prompt(6, "a", member="kimi")

        self.assertIn("## A. Contract", prompt)
        self.assertIn("### J.1 A6", prompt)
        self.assertIn("### J.6 Points the secretariat decided", prompt)

    def test_minimax_implementation_b1_uses_classification_sections(self):
        with tempfile.TemporaryDirectory() as temporary:
            Path(temporary, "spec.md").write_text(ROUND6_SPEC, encoding="utf-8")
            with patch.object(meeting, "HERE", temporary):
                prompt = meeting.signing_prompt(6, "b1", member="minimax")

        for marker in ("contract marker", "A6 marker", "blankness marker"):
            self.assertIn(marker, prompt)
        for marker in ("value signature marker", "later A6 marker", "result marker",
                       "later value signature marker", "amendment marker", "signature rules marker",
                       "supported values marker", "unrelated interface marker", "later unrelated marker"):
            self.assertNotIn(marker, prompt)

    def test_minimax_implementation_b2_includes_j4_but_not_j5(self):
        with tempfile.TemporaryDirectory() as temporary:
            Path(temporary, "spec.md").write_text(ROUND6_SPEC, encoding="utf-8")
            with patch.object(meeting, "HERE", temporary):
                prompt = meeting.signing_prompt(6, "b2", previous=(ROUND5_B1_REPLY,), member="minimax")

        for marker in ("contract marker", "A6 marker", "value signature marker",
                       "later A6 marker", "result marker", "signature rules marker"):
            self.assertIn(marker, prompt)
        for marker in ("blankness marker", "later value signature marker", "amendment marker",
                       "supported values marker", "unrelated interface marker", "later unrelated marker"):
            self.assertNotIn(marker, prompt)
        self.assertIn("### J.4 H.3", prompt)
        self.assertNotIn("### J.5 C7", prompt)
        self.assertNotIn("### J.6 Points", prompt)
        self.assertIn(ROUND5_B1_REPLY, prompt)

    def test_minimax_implementation_b3_uses_main_function_sections_and_prior_fragments(self):
        with tempfile.TemporaryDirectory() as temporary:
            Path(temporary, "spec.md").write_text(ROUND6_SPEC, encoding="utf-8")
            with patch.object(meeting, "HERE", temporary):
                prompt = meeting.signing_prompt(6, "b3", previous=(ROUND5_B1_REPLY, ROUND5_B2_REPLY),
                                                member="minimax")

        for marker in ("contract marker", "A6 marker", "later A6 marker", "result marker"):
            self.assertIn(marker, prompt)
        for marker in ("value signature marker", "blankness marker", "later value signature marker",
                       "amendment marker", "signature rules marker", "supported values marker",
                       "unrelated interface marker", "later unrelated marker"):
            self.assertNotIn(marker, prompt)
        self.assertIn(ROUND5_B1_REPLY, prompt)
        self.assertIn(ROUND5_B2_REPLY, prompt)

    def test_attempts_use_env_timeout_and_log_start_end_duration_and_failures(self):
        replies = [(None, "TimeoutError: read timed out"), ("OK", "stop=end_turn")]
        with tempfile.TemporaryDirectory() as temporary:
            log = Path(temporary) / "kimi.log"
            env = {"MEETING_REQUEST_TIMEOUT": "17", "MEETING_ATTEMPT_LOG": str(log)}
            with patch.dict(os.environ, env, clear=True), patch.object(
                    meeting.ask, "call_cloud_once", side_effect=replies) as cloud, patch.object(
                    meeting.time, "sleep"), patch.object(meeting.ask.time, "sleep"):
                text, status = meeting.call("kimi", "fake prompt")

            self.assertEqual(text, "OK")
            self.assertEqual(status, "stop=end_turn")
            self.assertEqual(cloud.call_count, 2)
            self.assertTrue(all(call.kwargs["timeout"] == 17 for call in cloud.call_args_list))
            lines = log.read_text(encoding="utf-8").splitlines()

        self.assertEqual(sum("request start" in line for line in lines), 2)
        self.assertEqual(sum("request end" in line for line in lines), 2)
        self.assertTrue(all("elapsed=" in line for line in lines if "request end" in line))
        self.assertIn("failure=TimeoutError: read timed out", lines[1])
        self.assertIn("failure=-", lines[3])

    def test_accepted_thinking_probe_is_used_for_minimax_decision(self):
        with patch.object(meeting, "minimax_thinking", return_value=True), patch.object(
                meeting, "minimax_call_once", return_value=("OK", "stop=end_turn")) as cloud:
            text, status = meeting.call("minimax", "fake prompt", use_thinking_probe=True)

        self.assertEqual(text, "OK")
        self.assertEqual(status, "stop=end_turn")
        self.assertEqual(cloud.call_args.kwargs["thinking"], {"type": "disabled"})
        self.assertEqual(cloud.call_args.kwargs["timeout"], 900)

    def test_failed_probe_is_recorded_and_never_retried(self):
        with tempfile.TemporaryDirectory() as temporary:
            probe_path = Path(temporary) / "probe.json"
            with patch.object(meeting, "MINIMAX_PROBE_PATH", str(probe_path)), patch.object(
                    meeting, "minimax_call_once", return_value=(None, "HTTP 400 thinking unsupported")) as cloud:
                first = meeting.probe_minimax_thinking()
                second = meeting.probe_minimax_thinking()

            self.assertFalse(first)
            self.assertFalse(second)
            self.assertEqual(cloud.call_count, 1)
            record = json.loads(probe_path.read_text(encoding="utf-8"))

        self.assertFalse(record["accepted"])
        self.assertIn("HTTP 400", record["detail"])


class OracleAssemblyTests(unittest.TestCase):
    def write_fragments(self, round_dir, broken=False):
        b1 = ROUND5_B1_SOURCE
        b2 = ROUND5_B2_SOURCE
        if broken:
            b1 = "export function classifyMessage( {\n"
        b3 = ROUND5_B3_SOURCE
        for part, name, source in (("b1", "classify.mjs", b1), ("b2", "rewrite.mjs", b2),
                                   ("b3", "sanitize.mjs", b3)):
            (round_dir / ("fake.split-" + part + ".txt")).write_text(
                name + "\n```js\n" + source + "```\n", encoding="utf-8")

    def test_three_fragments_assemble_and_validate_as_modules(self):
        with tempfile.TemporaryDirectory() as temporary:
            round_dir = Path(temporary) / "round5"
            oracle_dir = Path(temporary) / "oracles"
            round_dir.mkdir()
            self.write_fragments(round_dir)
            with patch.object(meeting, "folder", return_value=str(round_dir)), patch.object(
                    meeting, "ORACLES", str(oracle_dir)):
                result = meeting.assemble_oracle(5, "fake")

            self.assertTrue(result["usable"], result["errors"])
            member_dir = oracle_dir / "fake"
            self.assertEqual((member_dir / "classify.mjs").read_text(encoding="utf-8"), ROUND5_B1_SOURCE)
            self.assertEqual((member_dir / "rewrite.mjs").read_text(encoding="utf-8"), ROUND5_B2_SOURCE)
            self.assertEqual((member_dir / "index.mjs").read_text(encoding="utf-8"),
                             "export { default } from './sanitize.mjs';\n"
                             "export { nonAtomicFailures } from './rewrite.mjs';\n")
            imported = json.loads(result["checks"][-1]["stdout"])

        self.assertEqual(imported["defaultType"], "function")
        self.assertTrue(imported["nonAtomicFailuresIsArray"])

    def test_prompt_declares_verbatim_module_layout_and_exports(self):
        prompt = meeting.signing_prompt(5, "b2", member="kimi")

        self.assertIn("from './classify.mjs'", prompt)
        self.assertIn("from './rewrite.mjs'", prompt)
        self.assertIn("export const nonAtomicFailures", prompt)
        self.assertIn("default export sanitize", prompt)

    def test_index_uses_sanitize_reexport_without_duplicating_named_failure_export(self):
        source = ("import { nonAtomicFailures } from './rewrite.mjs';\n"
                  "export { nonAtomicFailures };\n"
                  "export default function sanitize(messages) { return messages; }\n")

        index = meeting.oracle_index_source(source)

        self.assertEqual(index, "export { default, nonAtomicFailures } from './sanitize.mjs';\n")
        self.assertEqual(index.count("nonAtomicFailures"), 1)

    def test_main_assemble_uses_saved_fragments_without_calling_members(self):
        with tempfile.TemporaryDirectory() as temporary:
            round_dir = Path(temporary) / "round5"
            round_dir.mkdir()
            with patch.object(sys, "argv", ["meeting.py", "assemble", "5", "fake"]), patch.object(
                    meeting, "folder", return_value=str(round_dir)), patch.object(
                    meeting, "assemble_oracle", return_value={"usable": True}) as assemble, patch.object(
                    meeting, "call", side_effect=AssertionError("member request forbidden")):
                result = meeting.main()

            self.assertEqual(result, 0)
            assemble.assert_called_once_with(5, "fake")

    def test_syntax_error_is_unusable_and_leaves_no_bad_oracle(self):
        with tempfile.TemporaryDirectory() as temporary:
            round_dir = Path(temporary) / "round5"
            oracle_dir = Path(temporary) / "oracles"
            round_dir.mkdir()
            self.write_fragments(round_dir, broken=True)
            with patch.object(meeting, "folder", return_value=str(round_dir)), patch.object(
                    meeting, "ORACLES", str(oracle_dir)):
                result = meeting.assemble_oracle(5, "fake")

            self.assertFalse(result["usable"])
            self.assertFalse((oracle_dir / "fake").exists())
            self.assertIn("SyntaxError", (round_dir / "fake.assemble.log").read_text(encoding="utf-8"))


class Round5ParserTests(unittest.TestCase):
    def test_duplicate_and_contradictory_decisions_are_unusable(self):
        duplicate = ROUND5_COMBINED_REPLY.replace(
            "OBJECTION I.2", "I6 4 confirm\nEND\nOBJECTION I.2", 1)
        contradictory = ROUND5_COMBINED_REPLY.replace("SIGNOFF object", "SIGNOFF approve", 1)
        confirm_with_reason = ROUND5_COMBINED_REPLY.replace(
            "I6 1 confirm\nEND", "I6 1 confirm\nreason: Contradictory explanation.\nEND", 1)

        for reply in (duplicate, contradictory, confirm_with_reason):
            with self.subTest(reply=reply[:80]):
                self.assertFalse(meeting.parse_round5(reply)["usable"])

    def test_digest_round5_reports_signoff_i6_objections_and_oracle(self):
        with tempfile.TemporaryDirectory() as temporary:
            round_dir = Path(temporary) / "round5"
            oracle_dir = Path(temporary) / "oracles"
            round_dir.mkdir()
            with patch.object(meeting, "folder", return_value=str(round_dir)), patch.object(
                    meeting, "ORACLES", str(oracle_dir)):
                meeting.save_round5_answer("fake", ROUND5_COMBINED_REPLY)
                with patch("sys.stdout", new_callable=io.StringIO) as output:
                    meeting.digest(5)

            digest = output.getvalue()
            self.assertIn("signoff: object", digest)
            self.assertIn("I6.2 object", digest)
            self.assertIn("oracle: index.mjs", digest)
            self.assertIn("[objection] I.2", digest)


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


class StatusTests(unittest.TestCase):
    def test_status_prints_logs_from_rounds_after_five(self):
        with tempfile.TemporaryDirectory() as temporary:
            rounds = Path(temporary) / "rounds"
            (rounds / "round1").mkdir(parents=True)
            (rounds / "round7").mkdir()
            (rounds / "round1" / "kimi.log").write_text("round one tail\n", encoding="utf-8")
            (rounds / "round7" / "minimax.log").write_text("ROUND_SEVEN_TAIL\n", encoding="utf-8")
            (rounds / "round7" / "notes.txt").write_text("NOT_A_LOG\n", encoding="utf-8")
            with patch.object(meeting, "HERE", temporary), patch.object(
                    sys, "argv", ["meeting.py", "status"]), patch(
                    "sys.stdout", new_callable=io.StringIO) as output:
                result = meeting.main()

        self.assertEqual(result, 0)
        self.assertIn("round one tail", output.getvalue())
        self.assertIn("--- round 7 minimax ---", output.getvalue())
        self.assertIn("ROUND_SEVEN_TAIL", output.getvalue())
        self.assertNotIn("NOT_A_LOG", output.getvalue())


if __name__ == "__main__":
    unittest.main()
