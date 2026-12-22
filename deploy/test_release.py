import importlib.util
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, patch

spec = importlib.util.spec_from_file_location("release", Path(__file__).with_name("release.py"))
gate = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gate)


class ReleaseTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.release = gate.Release(Path(folder.name), Path(folder.name))
        self.plan = {
            "commit": "a" * 40, "config": "cfg", "database": "db-id pgdata", "schema": "0006",
            "candidate": {s: [f"{s}:next", f"next-{s}"] for s in gate.SERVICES},
            "previous": {s: [f"{s}:old", f"old-{s}"] for s in gate.SERVICES},
        }
        self.running = {s: self.plan["previous"][s][1] for s in gate.SERVICES}
        self.release.config = Mock(return_value="cfg")
        self.release.database_identity = Mock(return_value="db-id pgdata")
        self.release.schema = Mock(return_value="0006")
        self.release.live_images = Mock(side_effect=lambda: dict(self.running))
        self.release.verify_images = Mock()
        self.release.backup = Mock()
        self.release.recreate = Mock(side_effect=self.switch)
        self.release.smoke_live = Mock()

    def switch(self, images):
        self.running = {s: pair[1] for s, pair in images.items()}

    def test_deploy_success_keeps_backup_and_target(self):
        self.release.deploy(self.plan)
        self.release.backup.assert_called_once_with(self.release.state / "before-deploy.dump")
        self.release.recreate.assert_called_once_with(self.plan["candidate"])

    def test_health_failure_rolls_back_to_exact_images(self):
        self.release.smoke_live.side_effect = [None, gate.GateError("not ready"), None]
        with self.assertRaisesRegex(gate.GateError, "exact previous images restored"):
            self.release.deploy(self.plan)
        self.assertEqual([c.args[0] for c in self.release.recreate.call_args_list],
                         [self.plan["candidate"], self.plan["previous"]])

    def test_schema_mismatch_prevents_deploy(self):
        self.release.schema.return_value = "0007"
        with self.assertRaisesRegex(gate.GateError, "Schema revisions differ"):
            self.release.deploy(self.plan)
        self.release.backup.assert_not_called()
        self.release.recreate.assert_not_called()

    def test_backup_error_keeps_live_images(self):
        self.release.backup.side_effect = gate.GateError("backup failed")
        with self.assertRaisesRegex(gate.GateError, "backup failed"):
            self.release.deploy(self.plan)
        self.release.recreate.assert_not_called()

    def test_schema_mismatch_during_candidate_prevents_rollback(self):
        self.release.schema.side_effect = ["0006", "0006", "0007", "0007"]
        with self.assertRaisesRegex(gate.GateError, "automatic rollback stopped"):
            self.release.deploy(self.plan)
        self.release.recreate.assert_called_once_with(self.plan["candidate"])

    def test_manual_rollback_refuses_unrelated_image(self):
        self.running["backend"] = "another-release"
        with self.assertRaisesRegex(gate.GateError, "unrelated release"):
            self.release.rollback(self.plan)
        self.release.recreate.assert_not_called()

    def test_missing_exact_previous_image_prevents_deploy(self):
        self.release.verify_images.side_effect = [None, gate.GateError("missing image")]
        with self.assertRaisesRegex(gate.GateError, "missing image"):
            self.release.deploy(self.plan)
        self.release.recreate.assert_not_called()

    def test_compose_override_only_updates_images(self):
        release = gate.Release(self.release.live, self.release.state)
        release.live_images = Mock(return_value={s: pair[1] for s, pair in self.plan["candidate"].items()})
        release.verify_images = Mock()
        def run(*args, **kwargs):
            idx = args.index("up")
            self.assertIn("--no-deps", args)
            self.assertIn("--no-build", args)
            self.assertIn("never", args)
            self.assertEqual(tuple(args[-2:]), gate.SERVICES)
            import json
            overlay = json.loads(Path(args[idx - 1]).read_text())
            self.assertEqual(overlay, {"services": {s: {"image": pair[0]} for s, pair in self.plan["candidate"].items()}})
        with patch.object(gate, "run", side_effect=run):
            release.recreate(self.plan["candidate"])


if __name__ == "__main__":
    unittest.main()
