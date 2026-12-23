# -*- coding: utf-8 -*-
"""Unit tests for real_sessions() in test/integration/run.py: it must count only sessions of this test run."""
import importlib.util
import os
from pathlib import Path
import sqlite3
import tempfile
import unittest


HERE = Path(__file__).resolve().parent


def load_run_module(db_path):
    os.environ["OPENCODE_DB"] = str(db_path)
    spec = importlib.util.spec_from_file_location("guard_integration_run", HERE / "run.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class RealSessionsTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.addCleanup(os.environ.pop, "OPENCODE_DB", None)
        self.db = Path(self._tmp.name) / "opencode.db"
        con = sqlite3.connect(self.db)
        con.execute("create table session (id text primary key, directory text)")
        con.commit()
        con.close()
        self.run_mod = load_run_module(self.db)

    def insert(self, sid, directory):
        con = sqlite3.connect(self.db)
        con.execute("insert into session (id, directory) values (?, ?)", (sid, directory))
        con.commit()
        con.close()

    def delete(self, sid):
        con = sqlite3.connect(self.db)
        con.execute("delete from session where id = ?", (sid,))
        con.commit()
        con.close()

    def test_sessions_of_other_windows_are_not_counted(self):
        self.insert("ses_otherwindow1", os.path.expanduser("~"))
        self.insert("ses_otherwindow2", "D:\\some-other-project")
        self.insert("ses_otherwindow3", "C:\\Users\\rog\\tools\\opencode-empty-reply-guard")
        self.assertEqual(self.run_mod.real_sessions(), 0)

    def test_own_temp_directory_and_id_prefix_sessions_are_counted_and_leaks_detected(self):
        scratch = self.run_mod.SCRATCH_PARENT
        self.insert("ses_otherwindow1", os.path.expanduser("~"))
        self.assertEqual(self.run_mod.real_sessions(), 0)

        # 1. session under this test's scratch parent (forward slashes and mixed case still match on Windows)
        p1 = os.path.join(scratch, "iso-fixed-12345", "project")
        self.insert("ses_own_a", p1.replace("\\", "/"))
        # 2. another variant root under SCRATCH_PARENT
        p2 = os.path.join(scratch, "iso-none-12346", "project")
        self.insert("ses_own_b", p2)
        # 3. session carrying the test's id prefix even if its directory is elsewhere
        prefix = getattr(self.run_mod, "TEST_SESSION_ID_PREFIX", "ses_guardtest")
        self.insert(prefix + "_own_c", os.path.expanduser("~"))
        # 4. sibling directory sharing the string prefix of SCRATCH_PARENT is NOT inside SCRATCH_PARENT
        self.insert("ses_sibling", scratch + "-sibling" + os.sep + "project")

        self.assertEqual(self.run_mod.real_sessions(), 3)
        # If cleanup fails and one of our sessions leaks into the real DB, count changes -> leak check fails it.
        self.delete("ses_own_b")
        self.assertEqual(self.run_mod.real_sessions(), 2)


if __name__ == "__main__":
    unittest.main()
