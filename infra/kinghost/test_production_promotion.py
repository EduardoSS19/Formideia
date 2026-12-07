"""Exercise the real promotion shell flow with isolated synthetic host fixtures.

No Docker daemon, production path, network, credentials or real database is used.
This covers the control flow, not a full container-level deployment rehearsal.
"""
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

SOURCE = Path(__file__).with_name("production-promote.sh").read_text()
SHA = "a" * 40
MOCK = r'''#!/usr/bin/env python3
import json, os, sys
from pathlib import Path
from datetime import datetime, timezone
root = Path(os.environ["FIXTURE"])
mode = os.environ["MODE"]
cmd = Path(sys.argv[0]).name
args = sys.argv[1:]
sha = "a" * 40
active = root / "active"
log = root / "events"
def record(event):
    with log.open("a") as f: f.write(event + "\n")
if cmd == "df":
    print("Filesystem 1024-blocks Used Available Capacity Mounted on\nfixture 99999999 1 99999998 1% /")
elif cmd == "sleep":
    pass
elif cmd == "curl":
    if "10001" not in " ".join(args) and active.read_text() == "candidate" and mode == "health-fail":
        sys.exit(22)
    print('{"status":"ok"}')
elif cmd == "systemctl":
    record("backup")
    if mode == "backup-fail": sys.exit(1)
    (root / "backup" / "last-success").write_text(datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ") + " " + "b"*64 + " portfolio_cutover\n")
elif cmd == "docker":
    if args[0] == "info": print(root)
    elif args[:2] == ["image","inspect"]: print(sha if "Labels" in args[3] else "sha256:new")
    elif args[:2] == ["image","tag"]: pass
    elif args[0] == "inspect":
        print("healthy" if "Health" in args[2] else ("sha256:new" if args[-1] == "stage-web" or active.read_text() == "candidate" else "sha256:old"))
    elif args[0] == "compose":
        action = next(x for x in args if x in {"ps","config","run","exec","up"})
        if action == "ps": print("stage-web" if "portfolio-kinghost-staging" in args else "prod-web")
        elif action == "config":
            if "--services" in args: print("db\nredis\nweb")
            elif "--format" in args:
                files = [args[i+1] for i,a in enumerate(args) if a == "-f"]
                print(Path(files[-1]).read_text())
        elif action == "run":
            record("migration-check" if "migrate" in args else "django-check")
            if "migrate" in args and mode == "migration-pending": sys.exit(1)
        elif action == "exec" and "shell" in args: print("ACTIVE_DB=portfolio_cutover")
        elif action == "up":
            image = json.loads((root/"production"/"compose.override.yaml").read_text())["services"]["web"]["image"]
            phase = "rollback" if ":rollback-" in image else "candidate"
            record(phase)
            active.write_text(phase)
        elif action != "exec": sys.exit(65)
    else: sys.exit(66)
else: sys.exit(67)
'''

@unittest.skipUnless(os.geteuid() == 0, "runner must be root for production script guard")
class PromotionTest(unittest.TestCase):
    def exercise(self, mode):
        with tempfile.TemporaryDirectory() as path:
            root = Path(path)
            for d in ("stage", "deploy", "backup", "production", "staging", "bin"):
                (root / d).mkdir()
            (root/"stage"/"current-sha").write_text(SHA)
            (root/"active").write_text("old")
            initial = {"services":{"web":{"image":"portfolio:old","command":["gunicorn","config.wsgi:application"],"ports":[{"host_ip":"127.0.0.1","published":"10002","target":10000}],"environment":{"TEST_SENTINEL":"preserved"}}}}
            override = root/"production"/"compose.override.yaml"
            override.write_text(json.dumps(initial))
            for name in ("docker","curl","systemctl","sleep","df"):
                p = root/"bin"/name
                p.write_text(MOCK)
                p.chmod(0o755)
            script = SOURCE
            for original, target in (("/var/lib/portfolio-staging-deploy","stage"),("/var/lib/portfolio-production-deploy","deploy"),("/var/lib/portfolio-production-backup","backup"),("/opt/portfolio-production","production"),("/opt/portfolio-staging","staging")):
                script = script.replace(original,str(root/target))
            program = root/"promote.sh"
            program.write_text(script)
            env = {**os.environ,"PATH":str(root/"bin")+":"+os.environ["PATH"],"FIXTURE":str(root),"MODE":mode}
            result = subprocess.run(["bash",str(program),SHA],env=env,capture_output=True,text=True,timeout=60)
            events = (root/"events").read_text().splitlines() if (root/"events").exists() else []
            config = json.loads(override.read_text())
            self.assertEqual(config["services"]["web"]["environment"],initial["services"]["web"]["environment"])
            self.assertFalse((root/"deploy"/"in-progress").exists(),result.stderr)
            if mode == "success":
                self.assertEqual(result.returncode,0,result.stdout+result.stderr)
                self.assertEqual(events,["django-check","migration-check","backup","candidate"])
                self.assertTrue((root/"deploy"/"current-release").exists())
            elif mode == "health-fail":
                self.assertNotEqual(result.returncode,0)
                self.assertEqual(events,["django-check","migration-check","backup","candidate","rollback"])
                self.assertIn(":rollback-",config["services"]["web"]["image"])
            else:
                self.assertNotEqual(result.returncode,0)
                self.assertNotIn("candidate",events)
                self.assertEqual(config,initial)
                if mode == "migration-pending":
                    self.assertNotIn("backup",events)
                else:
                    self.assertIn("backup",events)

    def test_success(self): self.exercise("success")
    def test_failed_health_rolls_back(self): self.exercise("health-fail")
    def test_pending_migrations_block(self): self.exercise("migration-pending")
    def test_failed_backup_blocks(self): self.exercise("backup-fail")

if __name__ == "__main__":
    unittest.main(verbosity=2)
