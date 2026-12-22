"""Yayın yapmadan test ve onay sırasını doğrula."""
from datetime import date
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path("scripts").resolve()))
import release

SHA = "a"*40
PUSH = [f"HEAD {SHA} refs/heads/main {'b'*40}"]


class Policy(unittest.TestCase):
    @patch.dict("os.environ",{"VITALARC_URGENT_REASON":""})
    @patch.object(release,"today",return_value=date(2026,12,21))
    @patch.object(release,"git",side_effect=["1","fresh.js",'CACHE_NAME = "vitalarc-shell-v466"'])
    @patch.object(release,"verify_tree")
    @patch.object(subprocess,"run")
    def test_normal_any_day(self, run, verify, git, today):
        def confirm(command, **kwargs):
            if command[0] == "/usr/bin/osascript":
                verify.assert_called_once_with(SHA)
                self.assertIn("Normal yayın",command[-1])
                return subprocess.CompletedProcess(command,0,"Yayınla")
        run.side_effect = confirm
        release.pre_push(PUSH)
        self.assertEqual(run.call_count,2)

    @patch.dict("os.environ",{"VITALARC_URGENT_REASON":"kritik düzeltme"})
    @patch.object(release,"approve")
    @patch.object(release,"verify_tree",side_effect=subprocess.CalledProcessError(1,"test"))
    @patch.object(subprocess,"run")
    def test_failed_urgent(self, run, verify, approve):
        with self.assertRaises(subprocess.CalledProcessError):
            release.pre_push(PUSH)
        verify.assert_called_once_with(SHA)
        approve.assert_not_called()

    @patch.object(release,"today",return_value=date(2026,12,21))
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
            release.dispatch("edge",{"function_name":"all"},"")
        verify.assert_called_once_with(SHA)
        approve.assert_called_once()
        run.assert_not_called()

    def test_beta_apk(self):
        inputs = dict(notify_level="routine",version_name="",release_notes="")
        workflow = "scripts/release.py verify apk"
        sent = {}
        def run(command, **kwargs):
            sent["ref"] = command[command.index("--ref")+1]
            sent["inputs"] = json.loads(kwargs["input"])
        with patch.object(release,"git",side_effect=[SHA,SHA,workflow]) as git, \
             patch.object(release,"verify_tree") as verify, patch.object(release,"approve") as approve, \
             patch.object(subprocess,"check_output",return_value=b"imza") as sign, patch.object(subprocess,"run",side_effect=run):
            release.dispatch("apk",inputs,"","staging")
        verify.assert_called_once_with(SHA)
        self.assertEqual(git.call_args_list[0].args[-1],"refs/heads/staging")
        self.assertIn("Canlıya yayımlanmaz",approve.call_args.args[3])
        self.assertEqual(sent["ref"],"staging")
        signed = sign.call_args.kwargs["input"]
        # Aynı commit için beta onayı canlıda, canlı onayı betada farklı imza içeriği ister.
        for ref, same in [("refs/heads/staging",True),("refs/heads/main",False)]:
            with tempfile.NamedTemporaryFile("w") as event, patch.object(subprocess,"run") as check:
                json.dump({"inputs":sent["inputs"]},event)
                event.flush()
                with patch.dict("os.environ",dict(GITHUB_EVENT_PATH=event.name,GITHUB_REF=ref,GITHUB_RUN_ATTEMPT="1",GITHUB_SHA=SHA)):
                    release.verify_dispatch("apk")
                self.assertEqual(check.call_args.kwargs["input"] == signed,same)
                with patch.dict("os.environ",dict(GITHUB_EVENT_PATH=event.name,GITHUB_REF="refs/heads/deneme",GITHUB_RUN_ATTEMPT="1",GITHUB_SHA=SHA)), self.assertRaises(SystemExit):
                    release.verify_dispatch("apk")

    def test_beta_never_publishes(self):
        steps = Path(".github/workflows/build-android-apk.yml").read_text().split("      - name: ")
        for name in ["Publish GitHub Release","Record latest release in Supabase","Announce release to outdated users"]:
            step = next(s for s in steps if s.startswith(name+"\n"))
            self.assertIn("if: github.ref == 'refs/heads/main'\n",step)

    def test_signature_scope(self):
        data = release.payload("edge",SHA,{"function_name":"all"})
        self.assertNotEqual(data,release.payload("apk",SHA,{"function_name":"all"}))
        self.assertNotEqual(data,release.payload("edge","b"*40,{"function_name":"all"}))
        self.assertNotEqual(data,release.payload("edge",SHA,{"function_name":"store-webhook"}))


if __name__ == "__main__":
    unittest.main()
