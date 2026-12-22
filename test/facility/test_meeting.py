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


if __name__ == "__main__":
    unittest.main()
