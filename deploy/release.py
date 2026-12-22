#!/usr/bin/env python3
"""The supported Quillwork operator gate; never initializes or replaces a DB volume."""
import argparse
import fcntl
import hashlib
import io
import json
import os
from pathlib import Path
import re
import subprocess
import tarfile
import tempfile
import time
import urllib.request

SERVICES = ("backend", "web")
PROJECT = "quillwork-app"
DATABASE = PROJECT + "-postgres"
PORT = 8090
HEX = re.compile(r"[0-9a-f]{40}\Z")
REV = re.compile(r"[a-zA-Z0-9_]+\Z")
ROOT = Path(__file__).resolve().parents[1]


class GateError(RuntimeError):
    pass


def run(*args, cwd=None, stdin=None, stdout=None):
    try:
        p = subprocess.run(args, cwd=cwd, stdin=stdin, stdout=stdout, check=True, timeout=1800)
    except (subprocess.SubprocessError, OSError) as exc:
        raise GateError(f"{args[0]} {args[1]} failed") from exc
    return p


def read(*args, cwd=None):
    try:
        return subprocess.check_output(args, cwd=cwd, stderr=subprocess.DEVNULL, timeout=90)
    except (subprocess.SubprocessError, OSError) as exc:
        raise GateError(f"{args[0]} {args[1]} check failed") from exc


def exact_checkout(commit):
    if not HEX.fullmatch(commit):
        raise GateError("Use the full expected Git commit SHA.")
    if read("git", "rev-parse", "HEAD", cwd=ROOT).decode().strip() != commit:
        raise GateError("Candidate checkout is not the expected commit.")
    if read("git", "status", "--porcelain", "--untracked-files=all", cwd=ROOT):
        raise GateError("Candidate checkout must be clean.")


def validate_config(config):
    services = config.get("services", {})
    if config.get("name") != PROJECT or any(s not in services for s in (*SERVICES, "postgres")):
        raise GateError("Wrong Compose project or missing Quillwork services.")
    for name, vol, target in (
        ("postgres", "pgdata", "/var/lib/postgresql/data"), ("backend", "data", "/data")
    ):
        if not any(v.get("source") == vol and v.get("target") == target and v.get("type") == "volume"
                   for v in services[name].get("volumes", [])):
            raise GateError(f"Expected {name} data volume is missing.")
    if services["backend"].get("ports") or services["postgres"].get("ports"):
        raise GateError("The database and backend must not publish ports.")
    if services["web"].get("ports") != [{
        "mode": "ingress", "host_ip": "127.0.0.1", "target": 80, "published": "8090", "protocol": "tcp"
    }]:
        raise GateError("Expected the web service on loopback port 8090 only.")
    if any(services[s].get("container_name") != f"{PROJECT}-{s}" for s in (*SERVICES, "postgres")):
        raise GateError("Unexpected Quillwork container names.")


def check_schema(live, candidate):
    if not isinstance(live, str) or not REV.fullmatch(live) or live != candidate:
        raise GateError("Schema revisions differ or are unknown. Use a separately reviewed migration/restore plan.")


def published_plan(path):
    if path.is_symlink() or not path.is_file():
        raise GateError("No prepared release manifest.")
    return json.loads(path.read_text())


def put_plan(path, plan):
    with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, delete=False) as f:
        json.dump(plan, f, sort_keys=True)
        f.flush()
        os.fsync(f.fileno())
    os.replace(f.name, path)


def inspect_id(kind, key, expression):
    value = read("docker", kind, "inspect", "-f", expression, key).decode().strip()
    if not value:
        raise GateError(f"No Docker {kind} metadata for {key}.")
    return value


class Release:
    def __init__(self, live, state):
        self.live = live.resolve(strict=True)
        self.state = state
        self.compose = ["docker", "compose", "--project-directory", str(self.live),
                        "--project-name", PROJECT, "-f", str(self.live / "docker-compose.yml")]
        override = self.live / "docker-compose.override.yml"
        if override.is_file():
            self.compose += ["-f", str(override)]

    def config(self):
        raw = read(*self.compose, "config", "--format", "json", cwd=self.live)
        config = json.loads(raw)
        validate_config(config)
        for service in (*SERVICES, "postgres"):
            name = f"{PROJECT}-{service}"
            labels = inspect_id("container", name, '{{index .Config.Labels "com.docker.compose.project"}} {{index .Config.Labels "com.docker.compose.service"}}')
            if labels != f"{PROJECT} {service}":
                raise GateError("Existing container does not belong to the expected Compose project.")
        # A change in the mounted server nginx override is not reflected in Compose JSON.
        hash_input = hashlib.sha256(raw)
        for mount in config["services"]["web"].get("volumes", []):
            if mount.get("target") == "/etc/nginx/conf.d/default.conf" and mount.get("type") == "bind":
                hash_input.update(Path(mount["source"]).read_bytes())
        return hash_input.hexdigest()

    def schema(self):
        return read("docker", "exec", DATABASE, "psql", "-X", "-U", "quillwork", "-d", "quillwork",
                    "-Atc", "SELECT version_num FROM alembic_version").decode().strip()

    def database_identity(self):
        return inspect_id("container", DATABASE,
                          '{{.Id}} {{range .Mounts}}{{if eq .Destination "/var/lib/postgresql/data"}}{{.Name}}{{end}}{{end}}')

    def live_images(self):
        return {s: inspect_id("container", f"{PROJECT}-{s}", "{{.Image}}") for s in SERVICES}

    def verify_images(self, images):
        for tag, expected in images.values():
            if inspect_id("image", tag, "{{.Id}}") != expected:
                raise GateError("An expected release image is missing or its tag was changed.")

    def retain(self, commit):
        result = {}
        for service, exact in self.live_images().items():
            tag = f"quillwork-{service}-known-good:{commit[:12]}-{exact[7:19]}"
            run("docker", "image", "tag", exact, tag)
            result[service] = (tag, exact)
        self.verify_images(result)
        return result

    def build(self, commit):
        result = {}
        # Build from archive, not the worktree, so ignored files and local credentials never enter Docker.
        data = read("git", "archive", commit, cwd=ROOT)
        with tempfile.TemporaryDirectory(prefix="quillwork-candidate-") as folder:
            with tarfile.open(fileobj=io.BytesIO(data)) as tar:
                tar.extractall(folder, filter="data")
            for service, source in (("backend", "backend"), ("web", "frontend")):
                tag = f"quillwork-{service}-candidate:{commit}"
                run("docker", "build", "--label", f"org.opencontainers.image.revision={commit}",
                    "-t", tag, str(Path(folder) / source))
                result[service] = (tag, inspect_id("image", tag, "{{.Id}}"))
        return result

    def smoke_candidates(self, images):
        self.verify_images(images)
        backend, web = (images[s][1] for s in SERVICES)
        snippet = (
            "import os; from alembic.config import Config; from alembic.script import ScriptDirectory; "
            "from app.main import app; assert os.geteuid() != 0; "
            "assert any(getattr(r, 'path', '') == '/api/health' for r in app.routes); "
            "print(ScriptDirectory.from_config(Config('alembic.ini')).get_current_head())"
        )
        rev = read("docker", "run", "--rm", "--network", "none", "--entrypoint", "python",
                   "-e", "SECRET_KEY=synthetic-not-production", "-e", "ENCRYPTION_KEY=placeholder-for-import",
                   "-e", "DATABASE_URL=postgresql+asyncpg://fixture:fixture@127.0.0.1/fixture",
                   "-e", "PUBLIC_URL=http://localhost", "-e", "SCHEDULER_ENABLED=false", backend,
                   "-c", snippet).decode().strip()
        fixture = ("set -eu; nginx -t; d=/usr/share/nginx/html; test -s \"$d/index.html\"; "
                   "assets=$(grep -Eo '/assets/[^\" ]+\\.(js|css)' \"$d/index.html\"); "
                   "test -n \"$assets\"; for f in $assets; do test -s \"$d$f\"; done")
        run("docker", "run", "--rm", "--network", "none", "--entrypoint", "sh", web, "-ec", fixture)
        return rev

    def smoke_live(self):
        failure = None
        for _ in range(30):
            try:
                def get(path):
                    with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(
                        f"http://127.0.0.1:{PORT}{path}", timeout=3
                    ) as result:
                        return result.headers.get_content_type(), result.read(5_000_000)
                if json.loads(get("/api/health")[1]) != {"ok": True}:
                    raise GateError("Backend health payload did not match.")
                index_type, index = get("/")
                if index_type != "text/html":
                    raise GateError("Live index did not return HTML.")
                index = index.decode()
                assets = re.findall(r'["\x27](/assets/[a-zA-Z0-9_.-]+\.(?:js|css))["\x27]', index)
                if not assets or not any(path.endswith(".js") for path in assets):
                    raise GateError("No JavaScript asset in the live index page.")
                for path in assets:
                    mime, body = get(path)
                    if not body or (path.endswith(".css") and mime != "text/css") or (
                        path.endswith(".js") and mime not in {"application/javascript", "text/javascript", "application/ecmascript"}
                    ):
                        raise GateError("A live app asset is empty or has the wrong content type.")
                return
            except (OSError, ValueError, GateError) as exc:
                failure = exc
                time.sleep(2)
        raise GateError("Quillwork health or static asset smoke failed.") from failure

    def backup(self, path):
        if path.exists():
            raise GateError("A release backup already exists; re-preflight into a fresh state directory.")
        with path.with_suffix(".partial").open("xb") as f:
            run("docker", "exec", DATABASE, "pg_dump", "-U", "quillwork", "-Fc", "quillwork", stdout=f)
            f.flush()
            os.fsync(f.fileno())
        with path.with_suffix(".partial").open("rb") as f:
            run("docker", "exec", "-i", DATABASE, "pg_restore", "--list", stdin=f, stdout=subprocess.DEVNULL)
        os.replace(path.with_suffix(".partial"), path)

    def recreate(self, images):
        self.verify_images(images)
        # The overlay only changes image references. DB, backup and offsite containers and mounts are not touched.
        overlay = {"services": {s: {"image": images[s][0]} for s in SERVICES}}
        with tempfile.NamedTemporaryFile(mode="w", suffix=".json", dir=self.state) as f:
            json.dump(overlay, f)
            f.flush()
            run(*self.compose, "-f", f.name, "up", "-d", "--no-deps", "--no-build", "--pull", "never",
                "--force-recreate", *SERVICES, cwd=self.live)
        if self.live_images() != {s: images[s][1] for s in SERVICES}:
            raise GateError("Running images did not match the approved exact images.")

    def identity(self, plan):
        if self.config() != plan["config"] or self.database_identity() != plan["database"]:
            raise GateError("Live Compose configuration or database identity changed since preflight.")
        check_schema(self.schema(), plan["schema"])

    def rollback(self, plan):
        self.identity(plan)
        for service, image in self.live_images().items():
            if image not in {plan["candidate"][service][1], plan["previous"][service][1]}:
                raise GateError("An unrelated release is now running; refusing to roll it back.")
        self.recreate(plan["previous"])
        self.identity(plan)
        self.smoke_live()

    def deploy(self, plan):
        self.identity(plan)
        if self.live_images() != {s: plan["previous"][s][1] for s in SERVICES}:
            raise GateError("Live baseline changed; preflight a fresh release.")
        self.verify_images(plan["candidate"])
        self.verify_images(plan["previous"])
        self.smoke_live()
        self.backup(self.state / "before-deploy.dump")
        self.identity(plan)
        try:
            self.recreate(plan["candidate"])
            self.identity(plan)
            self.smoke_live()
        except GateError as exc:
            try:
                self.rollback(plan)
            except GateError as rollback_exc:
                raise GateError(f"Release failed AND automatic rollback stopped: {rollback_exc}") from exc
            raise GateError("Release failed; exact previous images restored and smoke passed.") from exc


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=["preflight", "deploy", "rollback"])
    parser.add_argument("--commit", required=True)
    parser.add_argument("--live-compose", type=Path, default=Path("/srv/quillwork-app/deploy"))
    parser.add_argument("--state", type=Path, required=True, help="Dedicated private release-state directory.")
    args = parser.parse_args()
    os.umask(0o077)
    try:
        exact_checkout(args.commit)
        args.state.mkdir(mode=0o700, parents=True, exist_ok=True)
        if args.state.stat().st_mode & 0o077:
            raise GateError("Release state must not be readable by other users.")
        state = args.state.resolve()
        release = Release(args.live_compose, state)
        with (release.live / ".quillwork-release.lock").open("a") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            path = state / "manifest.json"
            if args.mode == "preflight":
                if path.exists():
                    raise GateError("This state directory already has a manifest; choose a new one.")
                plan = {"commit": args.commit, "config": release.config(), "database": release.database_identity(),
                        "schema": release.schema()}
                baseline = release.live_images()
                release.smoke_live()
                plan["candidate"] = release.build(args.commit)
                check_schema(plan["schema"], release.smoke_candidates(plan["candidate"]))
                release.identity(plan)
                if release.live_images() != baseline:
                    raise GateError("Running images changed while preparing the release.")
                plan["previous"] = release.retain(args.commit)
                put_plan(path, plan)
                print(f"Preflight passed for {args.commit}; exact previous images retained.")
            else:
                plan = published_plan(path)
                if plan.get("commit") != args.commit:
                    raise GateError("Manifest does not match the requested release commit.")
                if args.mode == "deploy":
                    release.deploy(plan)
                else:
                    release.rollback(plan)
                print(f"{args.mode} smoke passed; database volume preserved.")
    except (OSError, ValueError, GateError) as exc:
        parser.exit(1, f"Quillwork release stopped: {exc}\n")


if __name__ == "__main__":
    main()
