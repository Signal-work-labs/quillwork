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

1. Create a Slack app from [slack-app-manifest.yml](slack-app-manifest.yml) and install it to your workspace.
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

#### Encrypted offsite backups
- Existing R2 users remain in legacy mode and continue backing up as before. To migrate, provision both `R2_CRYPT_PASSWORD` and `R2_CRYPT_PASSWORD2`, then explicitly set `R2_BACKUP_MODE=encrypted` and restart the offsite service. In encrypted mode an incomplete configuration stops offsite uploads rather than falling back to plaintext. Use independent long random values in [rclone's obscured config format](https://rclone.org/crypt/#crypt-password). Obscuring is not secret storage: keep both values in your password manager and restrict `deploy/.env` to its owner. Losing the secrets makes the encrypted backups unrecoverable.
- New uploads go through rclone's `quillbackup:` crypt remote. They use a separate `quillwork-encrypted-v1` prefix. This change neither deletes nor encrypts older objects in the original prefix. Review the old prefix separately after confirming the new pipeline.
- Verify the first encrypted backup by downloading a named dump through `quillbackup:` and restoring to a disposable PostgreSQL database. If restoring from another host, configure the identical crypt settings there using the stored secrets. Never test against production's database.
