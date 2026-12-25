"""SQLite database initialization, dataset seeding, and demo login accounts for Twiggy Genie."""

import json
import sqlite3
import time
from pathlib import Path
from typing import Optional

import bcrypt

from backend.config import CITY_COORDS, DATASET_DIR, DB_PATH

DEMO_ACCOUNTS = [
    {
        "id": "U_DEMO_BLR",
        "name": "Dhanushka Demo",
        "email": "demo.bengaluru@twiggy.local",
        "password": "twiggy-demo",
        "city": "Bengaluru",
        "address": "Indiranagar, Bengaluru",
        "diet": "veg",
        "allergens": ["peanut"],
        "budget": 500,
    },
    {
        "id": "U_DEMO_JAIN",
        "name": "Aarav Jain",
        "email": "demo.jain@twiggy.local",
        "password": "twiggy-demo",
        "city": "Mumbai",
        "address": "Bandra West, Mumbai",
        "diet": "jain",
        "allergens": ["gluten"],
        "budget": 600,
    },
    {
        "id": "U_DEMO_CHN",
        "name": "Priya NonVeg",
        "email": "demo.chennai@twiggy.local",
        "password": "twiggy-demo",
        "city": "Chennai",
        "address": "Adyar, Chennai",
        "diet": "nonveg",
        "allergens": ["shellfish"],
        "budget": 700,
    },
]


def get_connection(db_path: Optional[Path] = None) -> sqlite3.Connection:
    path = db_path or DB_PATH
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def init_db(db_path: Optional[Path] = None) -> None:
    """Create tables if missing and seed restaurants, all 3,000 dishes, and demo users idempotently."""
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
                rating REAL NOT NULL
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

        # Ensure all 3,000 dishes remain active if upgrading from a schema with is_duplicate
        cols = {row[1] for row in conn.execute("PRAGMA table_info(dishes)").fetchall()}
        if "is_duplicate" in cols:
            conn.execute("DROP INDEX IF EXISTS idx_dishes_rest_canon")
            conn.execute("ALTER TABLE dishes DROP COLUMN is_duplicate")
        if "canonical_dish_id" in cols:
            conn.execute("ALTER TABLE dishes DROP COLUMN canonical_dish_id")

        count = conn.execute("SELECT COUNT(*) FROM restaurants").fetchone()[0]
        if count == 0:
            _seed_dataset(conn)
        _seed_demo_users(conn)
        conn.commit()
    finally:
        conn.close()


def _seed_dataset(conn: sqlite3.Connection) -> None:
    rest_file = DATASET_DIR / "restaurants.json"
    dish_file = DATASET_DIR / "dishes.json"
    restaurants = json.loads(rest_file.read_text(encoding="utf-8"))
    dishes = json.loads(dish_file.read_text(encoding="utf-8"))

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
        INSERT INTO dishes (id, restaurant_id, name, veg_type, jain_friendly, spice_level, allergens_json, price, prep_minutes, rating)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
            )
            for d in dishes
        ],
    )


def _seed_demo_users(conn: sqlite3.Connection) -> None:
    """Ensure fixed demo login accounts exist on every fresh DB start."""
    now = time.time()
    for acct in DEMO_ACCOUNTS:
        exists = conn.execute("SELECT 1 FROM users WHERE email = ?", (acct["email"],)).fetchone()
        if exists:
            continue
        lat, lng = city_default_coords(acct["city"])
        pw_hash = bcrypt.hashpw(acct["password"].encode("utf-8"), bcrypt.gensalt()).decode("utf-8")
        conn.execute(
            """
            INSERT INTO users (id, name, email, password_hash, city, address, lat, lng, diet, allergens_json, budget, is_eval, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
            """,
            (
                acct["id"],
                acct["name"],
                acct["email"],
                pw_hash,
                acct["city"],
                acct["address"],
                lat,
                lng,
                acct["diet"],
                json.dumps(acct["allergens"]),
                int(acct["budget"]),
                now,
            ),
        )


def city_default_coords(city: str) -> tuple[float, float]:
    return CITY_COORDS.get(city, CITY_COORDS["Bengaluru"])
