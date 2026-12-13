import hashlib
import secrets
from datetime import timedelta
from argon2 import PasswordHasher
from argon2.exceptions import VerificationError, InvalidHashError
from fastapi import Depends, HTTPException, Request, Response
from sqlalchemy.orm import Session as DBSession
from app.database.db import get_db
from app.models.entities import User, Session, LoginAttempt, now
from app.core.config import config

hasher = PasswordHasher()
dummy_hash = hasher.hash(secrets.token_urlsafe(32))


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def verify(password, hashed):
    try:
        return hasher.verify(hashed, password)
    except (VerificationError, InvalidHashError):
        return False


def current_session(request: Request, db: DBSession = Depends(get_db)):
    session = db.get(Session, digest(request.cookies.get("kadam_session", "")))
    if not session or session.expires < now():
        raise HTTPException(401, "Please log in to continue.")
    if request.method not in ("GET", "HEAD", "OPTIONS"):
        if not secrets.compare_digest(
            request.headers.get("X-CSRF-Token", ""), session.csrf
        ):
            raise HTTPException(403, "Session verification failed. Refresh the page.")
    return session


def new_session(db, response: Response):
    token = secrets.token_urlsafe(48)
    session = Session(
        token_hash=digest(token),
        user_id=1,
        csrf=secrets.token_urlsafe(32),
        expires=now() + timedelta(hours=config.session_hours),
    )
    db.add(session)
    db.commit()
    response.set_cookie(
        "kadam_session",
        token,
        httponly=True,
        secure=config.secure_cookie,
        samesite="strict",
        max_age=config.session_hours * 3600,
        path="/",
    )
    return {"username": db.get(User, 1).username, "csrf": session.csrf}


def rate_limit(db, request, scope="login"):
    # Host-wide bound is intentional for this single-user application. No forwarded-IP trust.
    key = digest(scope)
    row = db.get(LoginAttempt, key)
    if row and row.until > now() and row.count >= 10:
        raise HTTPException(
            429,
            "Too many attempts. Please try again in 15 minutes.",
            headers={"Retry-After": "900"},
        )
    if not row:
        row = LoginAttempt(key=key, count=0, until=now() + timedelta(minutes=15))
        db.add(row)
    if row.until < now():
        row.count = 0
        row.until = now() + timedelta(minutes=15)
    row.count += 1
    db.commit()
    return row
