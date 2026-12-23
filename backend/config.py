"""Application configuration and domain constants for Twiggy Genie."""

import os
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

DATASET_DIR = Path(
    os.getenv("TWIGGY_DATASET_DIR", str(BASE_DIR / "dataset" / "twiggy_genie_v1"))
)
DB_PATH = Path(os.getenv("TWIGGY_DB_PATH", str(BASE_DIR / "backend" / "twiggy.db")))

JWT_SECRET = os.getenv("JWT_SECRET", "twiggy-genie-dev-secret-change-in-prod")
JWT_ALGORITHM = "HS256"
JWT_EXPIRY_HOURS = int(os.getenv("JWT_EXPIRY_HOURS", "72"))
FRONTEND_ORIGIN = os.getenv("FRONTEND_ORIGIN", "http://localhost:5173")
ALLOWED_ORIGINS = [
    origin.strip()
    for origin in os.getenv("ALLOWED_ORIGINS", f"{FRONTEND_ORIGIN},http://127.0.0.1:5173").split(",")
    if origin.strip()
]

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")

HIGH_VALUE_THRESHOLD_INR = 2000
CONFIRMATION_TTL_SECONDS = 600  # 10 minutes
AVG_DELIVERY_SPEED_KMPH = 24.0
MIN_TRAVEL_MINUTES = 5

# Representative city centroids computed from the 120-restaurant dataset
CITY_COORDS = {
    "Bengaluru": (12.96801, 77.58710),
    "Mumbai": (19.05897, 72.87822),
    "Delhi": (28.62248, 77.21457),
    "Hyderabad": (17.38923, 78.48036),
    "Pune": (18.51159, 73.87447),
    "Chennai": (13.06893, 80.27467),
}

ORDER_STAGES = [
    "PLACED",
    "ACCEPTED",
    "PREPARING",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
]
