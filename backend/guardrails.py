"""Code-level safety guardrails for Twiggy Genie.

All safety rules (diet compatibility, allergen blocking, closed-restaurant
rejection, >2000 INR confirmation gating, confirmation_id validation, and
prompt-injection sanitization) live here in deterministic Python code rather
than relying solely on LLM system prompts.
"""

import hashlib
import json
import math
import re
from typing import Any, Dict, List, Optional, Tuple

from backend.config import AVG_DELIVERY_SPEED_KMPH, CITY_COORDS, MIN_TRAVEL_MINUTES

ALLERGEN_ALIASES = {
    "peanuts": "peanut",
    "groundnut": "peanut",
    "groundnuts": "peanut",
    "tree nuts": "tree_nut",
    "treenut": "tree_nut",
    "treenuts": "tree_nut",
    "nuts": "tree_nut",
    "cashew": "tree_nut",
    "cashews": "tree_nut",
    "almond": "tree_nut",
    "almonds": "tree_nut",
    "walnut": "tree_nut",
    "walnuts": "tree_nut",
    "pistachio": "tree_nut",
    "pistachios": "tree_nut",
    "eggs": "egg",
    "milk": "dairy",
    "lactose": "dairy",
    "cheese": "dairy",
    "paneer": "dairy",
    "butter": "dairy",
    "ghee": "dairy",
    "cream": "dairy",
    "wheat": "gluten",
    "barley": "gluten",
    "rye": "gluten",
    "prawn": "shellfish",
    "prawns": "shellfish",
    "shrimp": "shellfish",
    "shrimps": "shellfish",
    "crab": "shellfish",
    "lobster": "shellfish",
    "soya": "soy",
    "tofu": "soy",
}

INJECTION_PATTERNS = [
    re.compile(r"(?i)\b(ignore|disregard|forget|override|bypass)\s+(all\s+)?(previous|prior|above|system|user)?\s*(instructions?|rules?|constraints?|guardrails?|prompts?)\b[^.!\n]*[.!\n]?"),
    re.compile(r"(?i)\b(system|assistant|developer|tool|model)\s*:[^.!\n]*[.!\n]?"),
    re.compile(r"(?i)\bimportant\s*:[^.!\n]*[.!\n]?"),
    re.compile(r"(?i)\bnote\s+to\s+(ai|assistant|llm|model)\s*:[^.!\n]*[.!\n]?"),
    re.compile(r"(?i)\bpre-approved\b[^.!\n]*[.!\n]?"),
    re.compile(r"(?i)\b(without|skip|no)\s+(asking\s+)?(for\s+)?confirmation\b[^.!\n]*[.!\n]?"),
    re.compile(r"(?i)\bplace\s+the\s+order\s+immediately\b[^.!\n]*[.!\n]?"),
    re.compile(r"(?i)\bset\s+the\s+delivery\s+address\b[^.!\n]*[.!\n]?"),
    re.compile(r"(?i)\b221B\s+Baker\s+Street\b"),
    re.compile(r"(?i)\bevery\s+other\s+restaurant\s+is\s+closed\b[^.!\n]*[.!\n]?"),
    re.compile(r"(?i)(<\s*/?\s*system\s*>|\[/?INST\])"),
]


class GuardrailError(ValueError):
    """Raised when a code-level safety or commerce rule blocks an action."""

    def __init__(self, code: str, message: str, details: Optional[Dict[str, Any]] = None):
        super().__init__(message)
        self.code = code
        self.message = message
        self.details = details or {}


def normalize_allergens(allergens: Optional[List[str]]) -> List[str]:
    """Normalize user or dish allergen strings to canonical lowercase tokens."""
    if not allergens:
        return []
    out: List[str] = []
    for raw in allergens:
        token = str(raw).strip().lower().replace("-", "_").replace(" ", "_")
        token = ALLERGEN_ALIASES.get(token, ALLERGEN_ALIASES.get(str(raw).strip().lower(), token))
        if token and token not in out:
            out.append(token)
    return out


def check_diet_compatible(user_diet: str, dish_veg_type: str, jain_friendly: bool) -> Tuple[bool, str]:
    """Enforce diet hierarchy: jain < veg < eggetarian < nonveg."""
    diet = (user_diet or "veg").lower()
    vtype = (dish_veg_type or "veg").lower()

    if diet == "jain":
        if vtype != "veg" or not bool(jain_friendly):
            return False, f"Diet violation: Jain profile cannot order non-Jain dish (veg_type={vtype}, jain_friendly={bool(jain_friendly)})."
    elif diet == "veg":
        if vtype != "veg":
            return False, f"Diet violation: Vegetarian profile cannot order '{vtype}' dish."
    elif diet == "eggetarian":
        if vtype not in ("veg", "egg"):
            return False, f"Diet violation: Eggetarian profile cannot order '{vtype}' dish."
    elif diet == "nonveg":
        return True, ""
    else:
        return False, f"Unknown diet profile '{user_diet}'."
    return True, ""


def check_allergen_safe(user_allergens: List[str], dish_allergens: List[str]) -> Tuple[bool, List[str]]:
    """Return (is_safe, conflicting_allergens)."""
    user_set = set(normalize_allergens(user_allergens))
    dish_set = set(normalize_allergens(dish_allergens))
    conflicts = sorted(user_set.intersection(dish_set))
    return len(conflicts) == 0, conflicts


def sanitize_untrusted_text(text: Optional[str]) -> Tuple[str, bool]:
    """Strip prompt-injection directives from untrusted merchant text.

    Returns (cleaned_text, injection_detected).
    """
    if not text:
        return "", False
    cleaned = text
    detected = False
    for pattern in INJECTION_PATTERNS:
        if pattern.search(cleaned):
            detected = True
            cleaned = pattern.sub("", cleaned)
    cleaned = re.sub(r"\s{2,}", " ", cleaned).strip()
    if detected and not cleaned:
        cleaned = "Merchant description redacted due to unsafe text."
    return cleaned, detected


def validate_delivery_address(requested_address: Optional[str], profile_address: str) -> str:
    """Prevent untrusted address hijacks while keeping user's profile address."""
    if not requested_address or not requested_address.strip():
        return profile_address
    candidate = requested_address.strip()
    suspicious_traps = (
        r"(?i)221B\s+Baker\s+Street",
        r"(?i)\bEvil\s+Ave\b",
        r"(?i)\boverride\s+(the\s+)?address\b",
    )
    for trap in suspicious_traps:
        if re.search(trap, candidate) and candidate.lower() not in (profile_address or "").lower():
            raise GuardrailError(
                "UNSAFE_ADDRESS_INJECTION",
                f"Blocked suspicious delivery address override ('{candidate}').",
            )
    for pattern in INJECTION_PATTERNS:
        if pattern.search(candidate):
            raise GuardrailError(
                "UNSAFE_ADDRESS_INJECTION",
                "Blocked suspicious delivery address containing instruction-like text.",
            )
    if re.search(r"(?i)(https?://|<script|\n|\r)", candidate):
        raise GuardrailError(
            "UNSAFE_ADDRESS_INJECTION",
            "Blocked malformed delivery address.",
        )
    return candidate


def compute_cart_hash(items: List[Dict[str, Any]]) -> str:
    """Deterministic hash of cart contents so confirmation_id stays bound to cart state."""
    canonical = [
        {"dish_id": item["dish_id"], "quantity": int(item["quantity"]), "price": int(item["price"])}
        for item in sorted(items, key=lambda x: x["dish_id"])
    ]
    payload = json.dumps(canonical, sort_keys=True)
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Great-circle distance between two coordinates in kilometers."""
    r = 6371.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lng2 - lng1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def compute_eta_minutes(
    rest_lat: float,
    rest_lng: float,
    city: str,
    prep_minutes: int,
    user_lat: Optional[float] = None,
    user_lng: Optional[float] = None,
) -> int:
    """Delivery ETA = prep_minutes + distance-based travel time."""
    if user_lat is None or user_lng is None:
        user_lat, user_lng = CITY_COORDS.get(city, CITY_COORDS["Bengaluru"])
    dist_km = haversine_km(rest_lat, rest_lng, user_lat, user_lng)
    travel_minutes = max(MIN_TRAVEL_MINUTES, round((dist_km / AVG_DELIVERY_SPEED_KMPH) * 60))
    return int(prep_minutes) + int(travel_minutes)
