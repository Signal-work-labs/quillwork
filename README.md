# Quillwork

Multi-user LinkedIn post automation: Gemini writes drafts in your voice before each scheduled slot, you approve, edit, regenerate or skip them in the web app or Slack DM, and Quillwork publishes them to LinkedIn on your schedule.

## Stack

- `backend/`: FastAPI, async SQLAlchemy, Alembic, Postgres, background per-user scheduler, and Slack webhook integration.
- `frontend/`: React + Vite + TypeScript UI.
- `deploy/`: Production Docker Compose setup (`postgres`, `backend`, `web`, `backup`).

## Local development

```sh
# 1. Start Postgres and run backend
cd backend
docker compose up -d
cp .env.example .env            # fill in SECRET_KEY, ENCRYPTION_KEY, OAuth keys
uv sync
uv run alembic upgrade head
uv run uvicorn app.main:app --reload --port 8010

# 2. Run frontend (in another terminal)
cd frontend
pnpm install
pnpm dev
```

Backend tests and lint:

```sh
cd backend
uv run pytest
uv run ruff check app
```

Frontend typecheck, lint, and build:

```sh
cd frontend
pnpm typecheck && pnpm lint && pnpm build
```

## Production deployment (`deploy/`)

```sh
cd deploy
cp .env.example .env            # fill in POSTGRES_PASSWORD, PUBLIC_URL, SECRET_KEY, ENCRYPTION_KEY, OAuth keys
docker compose up -d --build
```

Put an HTTPS reverse proxy (such as Caddy) in front of `127.0.0.1:${WEB_PORT:-8090}`.

To assign a Gemini API key to a specific user from the server:

```sh
cd deploy
docker compose exec backend python -m app.cli set-gemini-key --email friend@example.com
```

## Slack setup (optional, per user in Settings)

1. Create a Slack app (from scratch, or from your own manifest kept as `slack-app-manifest.yml`, which git ignores) and install it to your workspace.
2. In Quillwork **Settings -> Slack**, enter your **Bot User OAuth Token** (`xoxb-...`), **Signing Secret**, and **Slack Member ID** (`U...`). Both secrets are stored Fernet-encrypted.
3. Copy the **Interactivity Request URL** and **Event Subscriptions Request URL** shown in Settings into your Slack app.
4. In Slack DM with Quillwork:
   - Click **Approve**, **Regenerate**, **Rewrite with feedback**, or **Skip** on scheduled drafts.
   - Send any message to queue an idea for upcoming slots.
   - Send `draft <idea>` to write a draft immediately for your next free slot.
   - Send `ideas` to list queued ideas, or `help` for commands.
   - Reply inside a draft's thread to regenerate that draft with your reply as feedback.

### Security rollout
- Apply the database migrations before replacing the backend. Normal sign-out now revokes that browser cookie without revoking other sessions. Existing cookies keep their original expiry; use **Sign out everywhere** if prior cookies may be exposed.
- Deny application egress to private networks and cloud metadata at the network layer as a second line of defense for article links.
- Offsite backup requires all four R2 settings. Use a private, least-privilege bucket and verify a restore on a disposable database before depending on it; this change does not enable or verify live backups.

### Guarded Quillwork releases

Use an isolated, clean checkout of the exact reviewed commit, not the live
configuration directory. On the Quillwork host, with Python 3.12+ and Docker
Compose, set an unused private release-state directory outside that checkout:

```sh
REV=$(git rev-parse HEAD)   # compare with the reviewed commit before proceeding
STATE="$HOME/.local/state/quillwork-releases/$REV"
python3 deploy/release.py preflight --commit "$REV" --state "$STATE"
python3 deploy/release.py deploy --commit "$REV" --state "$STATE"
# If a successful release must later be reverted:
python3 deploy/release.py rollback --commit "$REV" --state "$STATE"
```

The live Compose path defaults to `/srv/quillwork-app/deploy`. The gate keeps the
server's Compose override and nginx bind mount, and checks live configuration,
database identity, current image IDs and revision before changing anything.
Preflight builds images from the reviewed Git tree, verifies non-root backend
import, validates nginx and built assets, and tags the exact known-good images.
Deploy preserves the existing PostgreSQL and application volumes and services,
writes a protected, listable database backup and recreates only backend and web.
If API or built-asset checks fail, it restores the exact known-good images and
checks them again. Manual rollback refuses unrelated releases, changed live
configuration or a changed schema. Never prune the retained image tags until the
rollback window closes. Keep the private backup and manifest together.

**Schema-changing releases stop at the gate**: take a separately reviewed,
restore-tested migration plan before letting the app run new migrations. This
script does not automatically downgrade or restore any database. The backup
archive's inventory is checked before deployment, not restored or proven to
contain your production records. Use a disposable PostgreSQL restore drill before
relying on the backup for recovery.

`python3 -m unittest discover -s deploy -p 'test_release.py'` exercises success,
pre-backup failure and rollback boundaries without touching a live service.
