"""Passwords, tokens and email normalisation. No database access here."""
from __future__ import annotations

import hashlib
import os
import secrets
import warnings
from datetime import datetime, timedelta
from typing import Any, Dict, Optional

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

ACCESS_MINUTES = 15
REFRESH_DAYS = 14
INVITE_DAYS = 7
RESET_MINUTES = 60
MIN_PASSWORD = 10
ALGO = "HS256"

_hasher = PasswordHasher()


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password: str, hashed: Optional[str]) -> bool:
    if not hashed:
        return False
    try:
        return _hasher.verify(hashed, password)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def password_problem(password: str) -> Optional[str]:
    """None when the password is acceptable, otherwise a message the user can act on."""
    if len(password) < MIN_PASSWORD:
        return "Use at least %d characters." % MIN_PASSWORD
    if password.lower() in ("password123", "1234567890", "qwertyuiop", "academic123"):
        return "That password is too common."
    if len(set(password)) < 4:
        return "Use a mix of different characters."
    return None


def normalise_email(email: str) -> str:
    return email.strip().lower()


def new_token() -> str:
    return secrets.token_urlsafe(32)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _secret() -> str:
    s = os.environ.get("JWT_SECRET")
    if s:
        return s
    warnings.warn("JWT_SECRET is not set; using an insecure development secret", stacklevel=2)
    return "dev-only-insecure-secret-change-me-0123456789"


def make_access_token(user_id: int, school_id: Optional[int], role: str, now: Optional[datetime] = None) -> str:
    now = now or datetime.utcnow()
    claims = {"sub": str(user_id), "sid": school_id, "role": role, "iat": now, "exp": now + timedelta(minutes=ACCESS_MINUTES), "typ": "access"}
    return jwt.encode(claims, _secret(), algorithm=ALGO)


def read_access_token(token: str) -> Optional[Dict[str, Any]]:
    try:
        claims = jwt.decode(token, _secret(), algorithms=[ALGO])
    except jwt.PyJWTError:
        return None
    return claims if claims.get("typ") == "access" else None
