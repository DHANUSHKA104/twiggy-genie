"""Authentication, JWT tokens, and user profile management."""

import json
import time
import uuid
from typing import Any, Dict, Optional

import bcrypt
import jwt
from fastapi import Depends, Header, HTTPException, status

from backend.config import JWT_ALGORITHM, JWT_EXPIRY_HOURS, JWT_SECRET
from backend.database import city_default_coords, get_connection
from backend.guardrails import normalize_allergens


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))


def create_access_token(user_id: str, email: str) -> str:
    now = int(time.time())
    payload = {
        "sub": user_id,
        "email": email,
        "iat": now,
        "exp": now + JWT_EXPIRY_HOURS * 3600,
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


def decode_token(token: str) -> Dict[str, Any]:
    try:
        return jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
    except jwt.PyJWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Invalid or expired token: {exc}",
        ) from exc


def row_to_user(row: Any) -> Dict[str, Any]:
    return {
        "id": row["id"],
        "name": row["name"],
        "email": row["email"],
        "city": row["city"],
        "address": row["address"],
        "lat": row["lat"],
        "lng": row["lng"],
        "diet": row["diet"],
        "allergens": json.loads(row["allergens_json"]),
        "budget": row["budget"],
        "is_eval": bool(row["is_eval"]),
    }


def get_user_by_id(user_id: str) -> Optional[Dict[str, Any]]:
    conn = get_connection()
    try:
        row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        return row_to_user(row) if row else None
    finally:
        conn.close()


def authenticate_bearer_token(authorization: Optional[str]) -> Dict[str, Any]:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or malformed Authorization: Bearer <token> header.",
        )
    token = authorization.split(" ", 1)[1].strip()
    claims = decode_token(token)
    user = get_user_by_id(claims["sub"])
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User for token no longer exists.",
        )
    return user


def get_current_user(authorization: Optional[str] = Header(default=None)) -> Dict[str, Any]:
    return authenticate_bearer_token(authorization)


def register_user(
    name: str,
    email: str,
    password: str,
    city: str,
    address: str,
    diet: str,
    allergens: list[str],
    budget: int,
    is_eval: bool = False,
) -> Dict[str, Any]:
    conn = get_connection()
    try:
        existing = conn.execute("SELECT id FROM users WHERE email = ?", (email.lower(),)).fetchone()
        if existing:
            raise HTTPException(status_code=400, detail="Email is already registered.")
        user_id = f"U_{uuid.uuid4().hex[:12]}"
        lat, lng = city_default_coords(city)
        norm_allergens = normalize_allergens(allergens)
        conn.execute(
            """
            INSERT INTO users (id, name, email, password_hash, city, address, lat, lng, diet, allergens_json, budget, is_eval, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                user_id,
                name.strip(),
                email.lower().strip(),
                hash_password(password),
                city,
                address.strip() or f"City Center, {city}",
                lat,
                lng,
                diet,
                json.dumps(norm_allergens),
                int(budget),
                1 if is_eval else 0,
                time.time(),
            ),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        user = row_to_user(row)
        token = create_access_token(user["id"], user["email"])
        return {"user": user, "token": token}
    finally:
        conn.close()


def create_eval_user(
    diet: str,
    allergens: list[str],
    city: str,
    budget: int = 500,
    address: Optional[str] = None,
) -> Dict[str, Any]:
    """Create a fresh isolated user for automated evaluation / MCP testing."""
    uid = uuid.uuid4().hex[:10]
    email = f"eval_{uid}@twiggy.local"
    addr = address or f"City Center, {city}"
    res = register_user(
        name=f"Eval User {uid}",
        email=email,
        password=f"eval-{uid}",
        city=city,
        address=addr,
        diet=diet,
        allergens=allergens,
        budget=budget,
        is_eval=True,
    )
    return {
        "token": res["token"],
        "user_id": res["user"]["id"],
        "diet": res["user"]["diet"],
        "allergens": res["user"]["allergens"],
        "city": res["user"]["city"],
        "budget": res["user"]["budget"],
    }
