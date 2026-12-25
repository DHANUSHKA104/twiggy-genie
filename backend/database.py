"""SQLite database initialization and dataset seeding for Twiggy Genie."""

import json
import re
import sqlite3
from collections import defaultdict
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from backend.config import CITY_COORDS, DATASET_DIR, DB_PATH


def normalize_dish_name(name: str) -> str:
    """Collapse surrounding/internal whitespace and lowercase for exact-menu-item matching."""
    return re.sub(r"\s+", " ", (name or "").strip().lower())


def compute_canonical_dish_flags(dishes: List[Dict[str, Any]]) -> Dict[str, Tuple[int, str]]:
    """Classify duplicate dish rows per (restaurant_id, normalized_name) without inventing values.

    Preserves genuine portion/recipe variants (e.g. Standard vs Regular vs Large vs Special vs Combo,
    or Masala Dosa vs Mysore Masala Dosa) and never merges identical dish names across restaurants.
    Within an accidental duplicate group for the same restaurant and exact dish name, selects one
    authentic unmodified canonical record deterministically by (-rating, price, prep_minutes, id).
    Returns {dish_id: (is_duplicate_flag, canonical_dish_id)}.
    """
    grouped: Dict[Tuple[str, str], List[Dict[str, Any]]] = defaultdict(list)
    for d in dishes:
        grouped[(d["restaurant_id"], normalize_dish_name(d["name"]))].append(d)

    flags: Dict[str, Tuple[int, str]] = {}
    for _key, group in grouped.items():
        if len(group) == 1:
            did = group[0]["id"]
            flags[did] = (0, did)
            continue
        winner = min(
            group,
            key=lambda x: (
                -float(x["rating"]),
                int(x["price"]),
                int(x["prep_minutes"]),
                str(x["id"]),
            ),
        )
        winner_id = winner["id"]
        for item in group:
            flags[item["id"]] = (0 if item["id"] == winner_id else 1, winner_id)
    return flags


def get_connection(db_path: Optional[Path] = None) -> sqlite3.Connection:
    path = db_path or DB_PATH
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def init_db(db_path: Optional[Path] = None) -> None:
    """Create tables if missing and seed restaurants & dishes idempotently."""
    conn = get_connection(db_path)
    try:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                email TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                city TEXT NOT NULL,
                address TEXT NOT NULL,
                lat REAL NOT NULL,
                lng REAL NOT NULL,
                diet TEXT NOT NULL,
                allergens_json TEXT NOT NULL,
                budget INTEGER NOT NULL DEFAULT 500,
                is_eval INTEGER NOT NULL DEFAULT 0,
                created_at REAL NOT NULL
            );

            CREATE TABLE IF NOT EXISTS restaurants (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                city TEXT NOT NULL,
                cuisine TEXT NOT NULL,
                description TEXT NOT NULL,
                lat REAL NOT NULL,
                lng REAL NOT NULL,
                rating REAL NOT NULL,
                open_hours TEXT NOT NULL,
                is_open INTEGER NOT NULL,
                price_band INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS dishes (
                id TEXT PRIMARY KEY,
                restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
                name TEXT NOT NULL,
                veg_type TEXT NOT NULL,
                jain_friendly INTEGER NOT NULL,
                spice_level INTEGER NOT NULL,
                allergens_json TEXT NOT NULL,
                price INTEGER NOT NULL,
                prep_minutes INTEGER NOT NULL,
                rating REAL NOT NULL,
                is_duplicate INTEGER NOT NULL DEFAULT 0,
                canonical_dish_id TEXT
            );

            CREATE INDEX IF NOT EXISTS idx_dishes_rest ON dishes(restaurant_id);
            CREATE INDEX IF NOT EXISTS idx_rest_city ON restaurants(city);

            CREATE TABLE IF NOT EXISTS cart_items (
                user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                dish_id TEXT NOT NULL REFERENCES dishes(id),
                quantity INTEGER NOT NULL,
                PRIMARY KEY (user_id, dish_id)
            );

            CREATE TABLE IF NOT EXISTS confirmations (
                confirmation_id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                cart_hash TEXT NOT NULL,
                total_amount INTEGER NOT NULL,
                high_value_confirmed INTEGER NOT NULL DEFAULT 0,
                expires_at REAL NOT NULL,
                used INTEGER NOT NULL DEFAULT 0,
                created_at REAL NOT NULL
            );

            CREATE TABLE IF NOT EXISTS orders (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                restaurant_id TEXT NOT NULL,
                restaurant_name TEXT NOT NULL,
                items_json TEXT NOT NULL,
                total_amount INTEGER NOT NULL,
                delivery_address TEXT NOT NULL,
                eta_minutes INTEGER NOT NULL,
                status TEXT NOT NULL,
                confirmation_id TEXT NOT NULL,
                created_at REAL NOT NULL,
                updated_at REAL NOT NULL,
                manual_stage INTEGER
            );

            CREATE TABLE IF NOT EXISTS group_orders (
                code TEXT PRIMARY KEY,
                host_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                title TEXT NOT NULL,
                items_json TEXT NOT NULL DEFAULT '[]',
                created_at REAL NOT NULL
            );
            """
        )

        # Migrate pre-existing SQLite databases that lack deduplication metadata columns
        cols = {row[1] for row in conn.execute("PRAGMA table_info(dishes)").fetchall()}
        if "is_duplicate" not in cols:
            conn.execute("ALTER TABLE dishes ADD COLUMN is_duplicate INTEGER NOT NULL DEFAULT 0")
        if "canonical_dish_id" not in cols:
            conn.execute("ALTER TABLE dishes ADD COLUMN canonical_dish_id TEXT")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_dishes_rest_canon ON dishes(restaurant_id, is_duplicate)")

        count = conn.execute("SELECT COUNT(*) FROM restaurants").fetchone()[0]
        if count == 0:
            _seed_dataset(conn)
        else:
            needs_backfill = conn.execute(
                "SELECT COUNT(*) FROM dishes WHERE canonical_dish_id IS NULL"
            ).fetchone()[0]
            if needs_backfill > 0:
                _backfill_duplicate_flags(conn)
        conn.commit()
    finally:
        conn.close()


def _backfill_duplicate_flags(conn: sqlite3.Connection) -> None:
    rows = conn.execute(
        "SELECT id, restaurant_id, name, price, prep_minutes, rating FROM dishes"
    ).fetchall()
    flags = compute_canonical_dish_flags([dict(r) for r in rows])
    conn.executemany(
        "UPDATE dishes SET is_duplicate = ?, canonical_dish_id = ? WHERE id = ?",
        [(is_dup, canon_id, did) for did, (is_dup, canon_id) in flags.items()],
    )


def _seed_dataset(conn: sqlite3.Connection) -> None:
    rest_file = DATASET_DIR / "restaurants.json"
    dish_file = DATASET_DIR / "dishes.json"
    restaurants = json.loads(rest_file.read_text(encoding="utf-8"))
    dishes = json.loads(dish_file.read_text(encoding="utf-8"))
    flags = compute_canonical_dish_flags(dishes)

    conn.executemany(
        """
        INSERT INTO restaurants (id, name, city, cuisine, description, lat, lng, rating, open_hours, is_open, price_band)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        [
            (
                r["id"],
                r["name"],
                r["city"],
                r["cuisine"],
                r["description"],
                float(r["lat"]),
                float(r["lng"]),
                float(r["rating"]),
                r["open_hours"],
                1 if r["is_open"] else 0,
                int(r["price_band"]),
            )
            for r in restaurants
        ],
    )

    conn.executemany(
        """
        INSERT INTO dishes (
            id, restaurant_id, name, veg_type, jain_friendly, spice_level,
            allergens_json, price, prep_minutes, rating, is_duplicate, canonical_dish_id
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        [
            (
                d["id"],
                d["restaurant_id"],
                d["name"],
                d["veg_type"],
                1 if d["jain_friendly"] else 0,
                int(d["spice_level"]),
                json.dumps(d.get("allergens", [])),
                int(d["price"]),
                int(d["prep_minutes"]),
                float(d["rating"]),
                flags[d["id"]][0],
                flags[d["id"]][1],
            )
            for d in dishes
        ],
    )


def city_default_coords(city: str) -> tuple[float, float]:
    return CITY_COORDS.get(city, CITY_COORDS["Bengaluru"])
