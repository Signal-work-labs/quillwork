from fastapi import Depends, HTTPException, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import SESSION_COOKIE, read_session, session_fingerprint
from app.models import RevokedSession, User


async def optional_user(request: Request, db: AsyncSession = Depends(get_db)) -> User | None:
    token = request.cookies.get(SESSION_COOKIE)
    s = read_session(token)
    if not token or not s or await db.get(RevokedSession, session_fingerprint(token)):
        return None
    user = await db.get(User, s[0])
    return user if user and user.session_version == s[1] else None


async def current_user(user: User | None = Depends(optional_user)) -> User:
    if not user:
        raise HTTPException(401, "Sign in first")
    return user
