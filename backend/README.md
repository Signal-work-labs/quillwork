# Quillwork backend (multi-user)

FastAPI + async SQLAlchemy on Postgres. Work in progress: stage 1 of the move from the single-user `app.py`
(which keeps running until the new app takes over).

## Run locally
```sh
cd backend
docker compose up -d            # Postgres on 127.0.0.1:5433 (and the quillwork_test database)
cp .env.example .env            # fill in SECRET_KEY and ENCRYPTION_KEY (commands inside)
uv sync
uv run alembic upgrade head
uv run uvicorn app.main:app --reload --port 8010   # 8010: Quantara uses 8000. API docs at http://localhost:8010/api/docs
uv run pytest                   # needs the Postgres above; tests never reach the internet
```

## What's here
- `app/core`: settings, database, signed cookies, encryption (Fernet) for LinkedIn tokens and Gemini keys, CSRF check.
- `app/models`: users, LinkedIn connections, profiles, posts, ideas, feedback. Every row a user owns has `user_id`;
  deleting a user deletes all of it.
- `app/services/accounts.py`: sign-in rules. LinkedIn sign-in also connects posting. Accounts link by email **only when
  the provider says it is verified**.
- `app/api/v1`: `/auth` (LinkedIn, Google, sign out, sign out everywhere) and `/account` (profile basics, time zone,
  the user's own Gemini key, delete account).

## OAuth redirect URIs
Register `<PUBLIC_URL>/api/v1/auth/linkedin/callback` in the LinkedIn app and `<PUBLIC_URL>/api/v1/auth/google/callback`
in the Google OAuth client. `PUBLIC_URL` is the address users open (the React app proxies `/api` to this server).

### If a LinkedIn post needs verification

A timeout or ambiguous create response doesn't mean LinkedIn rejected the post. Check the
account's profile before taking any other publish action. If the post exists, copy the
LinkedIn post link into Quillwork to record it in History. Quillwork doesn't verify the
link against LinkedIn or add a first comment during manual confirmation; add the comment
yourself if needed. If the post isn't there, confirm that you checked to return it to the
unscheduled review queue. It won't be retried until you explicitly publish or schedule it.

Apply Alembic migration 0006 before starting the updated API and scheduler. An interrupted
publish is recovered into the verification queue by the scheduler; it is never automatically
resent. Avoid overlapping old and new publisher processes during rollout.
