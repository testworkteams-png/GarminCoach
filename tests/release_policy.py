"""Yayın yapmadan takvim, test ve onay sırasını doğrula."""
from datetime import date
from pathlib import Path
import subprocess
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path("scripts").resolve()))
import release

SHA = "a"*40
PUSH = [f"HEAD {SHA} refs/heads/main {'b'*40}"]


class Policy(unittest.TestCase):
    def test_calendar(self):
        for day, expected in [(15,18),(17,18),(18,18),(19,22),(22,22),(25,26),(26,26)]:
            self.assertEqual(release.window(date(2026,12,day)),date(2026,12,expected))
        self.assertEqual(release.window(date(2026,12,31)),date(2027,1,3))

    @patch.dict("os.environ",{"VITALARC_URGENT_REASON":""})
    @patch.object(release,"today",return_value=date(2026,12,16))
    @patch.object(subprocess,"run")
    def test_closed(self, run, today):
        with self.assertRaises(SystemExit):
            release.pre_push(PUSH)
        self.assertEqual(run.call_count,1)  # yalnız hızlı ileri kontrolü

    @patch.dict("os.environ",{"VITALARC_URGENT_REASON":"kritik düzeltme"})
    @patch.object(release,"approve")
    @patch.object(release,"verify_tree",side_effect=subprocess.CalledProcessError(1,"test"))
    @patch.object(subprocess,"run")
    def test_failed_urgent(self, run, verify, approve):
        with self.assertRaises(subprocess.CalledProcessError):
            release.pre_push(PUSH)
        verify.assert_called_once_with(SHA)
        approve.assert_not_called()

    @patch.object(release,"today",return_value=date(2026,12,18))
    @patch.object(release,"version",return_value=1)
    @patch.object(subprocess,"run")
    def test_dialog(self, run, version, today):
        for code, answer in [(1,""),(0,"timeout"),(0,"Vazgeç")]:
            run.return_value = subprocess.CompletedProcess([],code,answer)
            with self.assertRaises(SystemExit):
                release.approve(SHA,"Web","")
        run.return_value = subprocess.CompletedProcess([],0,"Yayınla")
        release.approve(SHA,"Web","")

    @patch.object(release,"git",side_effect=[SHA,SHA,"scripts/release.py verify edge"])
    @patch.object(release,"verify_tree")
    @patch.object(release,"approve",side_effect=SystemExit)
    @patch.object(subprocess,"run")
    def test_cancelled_edge(self, run, approve, verify, git):
        with self.assertRaises(SystemExit):
            release.dispatch("edge",{"function_name":"all"},"kritik düzeltme")
        verify.assert_called_once_with(SHA)
        approve.assert_called_once()
        run.assert_not_called()

    def test_signature_scope(self):
        data = release.payload("edge",SHA,{"function_name":"all"})
        self.assertNotEqual(data,release.payload("apk",SHA,{"function_name":"all"}))
        self.assertNotEqual(data,release.payload("edge","b"*40,{"function_name":"all"}))
        self.assertNotEqual(data,release.payload("edge",SHA,{"function_name":"store-webhook"}))


if __name__ == "__main__":
    unittest.main()
