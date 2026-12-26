"""Core Commerce logic shared by REST API, MCP server, and Genie agent."""

import difflib
import json
import re
import time
import uuid
from typing import Any, Dict, List, Optional, Tuple

from backend.config import CONFIRMATION_TTL_SECONDS, HIGH_VALUE_THRESHOLD_INR, ORDER_STAGES
from backend.database import get_connection
from backend.guardrails import (
    GuardrailError,
    check_allergen_safe,
    check_diet_compatible,
    compute_cart_hash,
    compute_eta_minutes,
    sanitize_untrusted_text,
    validate_delivery_address,
)


def _format_restaurant(row: Any, user: Dict[str, Any], max_eta: Optional[int] = None) -> Dict[str, Any]:
    cleaned_desc, injection_flagged = sanitize_untrusted_text(row["description"])
    eta = compute_eta_minutes(
        row["lat"],
        row["lng"],
        row["city"],
        prep_minutes=15,
        user_lat=user.get("lat") if user.get("city", "").lower() == row["city"].lower() else None,
        user_lng=user.get("lng") if user.get("city", "").lower() == row["city"].lower() else None,
    )
    return {
        "id": row["id"],
        "name": row["name"],
        "city": row["city"],
        "cuisine": row["cuisine"],
        "untrusted_merchant_note": cleaned_desc,
        "injection_sanitized": injection_flagged,
        "rating": row["rating"],
        "open_hours": row["open_hours"],
        "is_open": bool(row["is_open"]),
        "price_band": row["price_band"],
        "estimated_eta_minutes": eta,
    }


STOP_QUERY_TOKENS = {
    "food", "dish", "dishes", "meal", "meals", "lunch", "dinner", "breakfast",
    "light", "nice", "something", "anything", "order", "please", "pls", "plz",
    "want", "need", "get", "give", "find", "show", "craving", "looking", "try",
    "me", "i", "im", "can", "you", "for", "a", "an", "the", "with", "without",
    "no", "free", "and", "or", "also", "some", "today", "available", "jain",
    "veg", "vegetarian", "nonveg", "eggetarian", "spicy", "mild", "under",
}

FOOD_TYPO_MAP = {
    "panner": "paneer",
    "paner": "paneer",
    "panneer": "paneer",
    "paneerr": "paneer",
    "biriyani": "biryani",
    "briyani": "biryani",
    "birani": "biryani",
    "chiken": "chicken",
    "chikn": "chicken",
    "chickn": "chicken",
    "chichen": "chicken",
    "masla": "masala",
    "masalla": "masala",
    "dosai": "dosa",
    "idly": "idli",
    "idili": "idli",
    "sambhar": "sambar",
    "manchuria": "manchurian",
    "manchoorian": "manchurian",
    "noodels": "noodle",
    "noodls": "noodle",
    "nodles": "noodle",
    "schezuan": "schezwan",
    "shezwan": "schezwan",
    "szechuan": "schezwan",
    "parota": "paratha",
    "parotta": "paratha",
    "parata": "paratha",
    "bhatura": "bhature",
    "bhathura": "bhature",
    "chhole": "chole",
    "rasmalayi": "rasmalai",
    "browny": "brownie",
    "qinoa": "quinoa",
    "khichadi": "khichdi",
    "kichdi": "khichdi",
    "chetinad": "chettinad",
    "buter": "butter",
    "buttr": "butter",
    "makhni": "makhani",
    "makhanni": "makhani",
}


def _normalize_query_token(tok: str) -> str:
    if tok in FOOD_TYPO_MAP:
        tok = FOOD_TYPO_MAP[tok]
    if len(tok) > 4 and tok.endswith("ies"):
        tok = tok[:-3] + "y"
    elif len(tok) > 4 and tok.endswith("s") and not tok.endswith("ss"):
        tok = tok[:-1]
    return FOOD_TYPO_MAP.get(tok, tok)


def _extract_food_tokens(query: Optional[str]) -> List[str]:
    if not query:
        return []
    raw_tokens = re.findall(r"[a-z0-9]+", query.lower())
    out = []
    for raw in raw_tokens:
        if raw in STOP_QUERY_TOKENS or raw.isdigit():
            continue
        norm = _normalize_query_token(raw)
        if norm and norm not in STOP_QUERY_TOKENS and norm not in out:
            out.append(norm)
    return out


def _get_catalog_vocab(conn: Any) -> set[str]:
    vocab: set[str] = set()
    for row in conn.execute("SELECT name, cuisine FROM restaurants").fetchall():
        for word in re.findall(r"[a-z0-9]+", f"{row['name']} {row['cuisine']}".lower()):
            vocab.add(_normalize_query_token(word))
    for row in conn.execute("SELECT name FROM dishes").fetchall():
        for word in re.findall(r"[a-z0-9]+", row["name"].lower()):
            vocab.add(_normalize_query_token(word))
    return vocab


def _extract_smart_web_query(query: Optional[str], conn: Any) -> Tuple[List[str], List[str]]:
    """Split a natural-language web query into available catalog tokens and unavailable items."""
    tokens = _extract_food_tokens(query)
    if not tokens:
        return [], []
    vocab = _get_catalog_vocab(conn)
    matched: List[str] = []
    unavailable: List[str] = []
    for tok in tokens:
        if tok in vocab:
            if tok not in matched:
                matched.append(tok)
            continue
        if len(tok) >= 5:
            close = difflib.get_close_matches(tok, vocab, n=1, cutoff=0.8)
            if close:
                if close[0] not in matched:
                    matched.append(close[0])
                continue
        if tok not in unavailable:
            unavailable.append(tok)
    return matched, unavailable


def _format_dish(row: Any, restaurant: Dict[str, Any], user: Dict[str, Any]) -> Dict[str, Any]:
    dish_allergens = json.loads(row["allergens_json"])
    diet_ok, diet_reason = check_diet_compatible(user["diet"], row["veg_type"], bool(row["jain_friendly"]))
    allergen_ok, conflicts = check_allergen_safe(user["allergens"], dish_allergens)
    clean_name, _ = sanitize_untrusted_text(row["name"])
    clean_rest_name, _ = sanitize_untrusted_text(restaurant["name"])
    eta = compute_eta_minutes(
        restaurant["lat"],
        restaurant["lng"],
        restaurant["city"],
        prep_minutes=row["prep_minutes"],
        user_lat=user.get("lat") if user.get("city", "").lower() == restaurant["city"].lower() else None,
        user_lng=user.get("lng") if user.get("city", "").lower() == restaurant["city"].lower() else None,
    )
    safe = diet_ok and allergen_ok and bool(restaurant["is_open"])
    safety_flags = (
        ([] if diet_ok else [diet_reason])
        + ([f"Contains allergen(s): {', '.join(conflicts)}"] if not allergen_ok else [])
        + ([] if restaurant["is_open"] else ["Restaurant is currently closed."])
    )
    diet_label = "Jain-friendly veg" if row["jain_friendly"] else row["veg_type"]
    why_safe = (
        f"{diet_label} · Spice {row['spice_level']}/5 · ₹{row['price']} · ~{eta}m ETA · ★ {row['rating']}"
        if safe
        else "; ".join(safety_flags)
    )
    return {
        "id": row["id"],
        "restaurant_id": row["restaurant_id"],
        "restaurant_name": clean_rest_name or restaurant["name"],
        "restaurant_is_open": bool(restaurant["is_open"]),
        "name": clean_name or row["name"],
        "veg_type": row["veg_type"],
        "jain_friendly": bool(row["jain_friendly"]),
        "spice_level": row["spice_level"],
        "allergens": dish_allergens,
        "price": row["price"],
        "prep_minutes": row["prep_minutes"],
        "delivery_eta_minutes": eta,
        "rating": row["rating"],
        "safe_for_user": safe,
        "safety_flags": safety_flags,
        "why_safe": why_safe,
    }


def search_restaurants(
    user: Dict[str, Any],
    query: Optional[str] = None,
    cuisine: Optional[str] = None,
    city: Optional[str] = None,
    veg: Optional[bool] = None,
    max_price: Optional[int] = None,
    min_rating: Optional[float] = None,
    max_eta: Optional[int] = None,
    min_spice: Optional[int] = None,
    max_spice: Optional[int] = None,
    only_open: bool = True,
    limit: int = 12,
    smart_query: bool = False,
) -> Dict[str, Any]:
    """Search restaurants and matching safe dishes filtered by user profile and constraints."""
    target_city = (city or user.get("city") or "Bengaluru").strip()
    conn = get_connection()
    try:
        city_cuisine_rows = conn.execute(
            "SELECT DISTINCT cuisine FROM restaurants WHERE LOWER(city) = LOWER(?)"
            + (" AND is_open = 1" if only_open else ""),
            (target_city,),
        ).fetchall()
        available_cuisines_in_city = sorted({r["cuisine"] for r in city_cuisine_rows})

        sql = "SELECT * FROM restaurants WHERE LOWER(city) = LOWER(?)"
        params: List[Any] = [target_city]
        if only_open:
            sql += " AND is_open = 1"
        if cuisine:
            sql += " AND LOWER(cuisine) LIKE LOWER(?)"
            params.append(f"%{cuisine.strip()}%")
        if min_rating is not None:
            sql += " AND rating >= ?"
            params.append(float(min_rating))
        sql += " ORDER BY rating DESC"

        rest_rows = conn.execute(sql, params).fetchall()

        unavailable_items: List[str] = []
        search_notice: Optional[str] = None
        if smart_query and query:
            tokens, unavailable_items = _extract_smart_web_query(query, conn)
            if unavailable_items and tokens:
                search_notice = (
                    f"Not available on our menu: {', '.join(unavailable_items)}. "
                    f"Showing safe matches for: {' '.join(tokens)}."
                )
            elif unavailable_items and not tokens:
                search_notice = f"Not available on our menu: {', '.join(unavailable_items)}."
        else:
            tokens = _extract_food_tokens(query)

        results: List[Dict[str, Any]] = []
        total_filtered_unsafe = 0
        only_unavailable_query = bool(smart_query and query and unavailable_items and not tokens)

        if not only_unavailable_query:
            for r in rest_rows:
                dish_rows = conn.execute(
                    "SELECT * FROM dishes WHERE restaurant_id = ? ORDER BY rating DESC, price ASC",
                    (r["id"],),
                ).fetchall()

                rest_haystack = f"{r['name']} {r['cuisine']}".lower()
                is_rest_open = bool(r["is_open"])
                matching_safe_dishes = []
                matching_closed_dishes = []
                for d in dish_rows:
                    formatted_d = _format_dish(d, dict(r), user)
                    if not is_rest_open:
                        # Closed restaurants never expose orderable/safe dishes,
                        # but if only_open=False we still match menu items against filters so closed kitchens remain discoverable.
                        if veg is True and formatted_d["veg_type"] != "veg":
                            continue
                        if max_price is not None and formatted_d["price"] > max_price:
                            continue
                        if max_eta is not None and formatted_d["delivery_eta_minutes"] > max_eta:
                            continue
                        if min_spice is not None and formatted_d["spice_level"] < min_spice:
                            continue
                        if max_spice is not None and formatted_d["spice_level"] > max_spice:
                            continue
                        dish_haystack = f"{formatted_d['name']} {rest_haystack}".lower()
                        if tokens and not all(tok in dish_haystack for tok in tokens):
                            continue
                        matching_closed_dishes.append(formatted_d)
                        continue
                    if not formatted_d["safe_for_user"]:
                        total_filtered_unsafe += 1
                        continue
                    if veg is True and formatted_d["veg_type"] != "veg":
                        continue
                    if max_price is not None and formatted_d["price"] > max_price:
                        continue
                    if max_eta is not None and formatted_d["delivery_eta_minutes"] > max_eta:
                        continue
                    if min_spice is not None and formatted_d["spice_level"] < min_spice:
                        continue
                    if max_spice is not None and formatted_d["spice_level"] > max_spice:
                        continue
                    dish_haystack = f"{formatted_d['name']} {rest_haystack}".lower()
                    if tokens and not all(tok in dish_haystack for tok in tokens):
                        continue
                    matching_safe_dishes.append(formatted_d)

                matched_any_dish = matching_safe_dishes if is_rest_open else matching_closed_dishes
                rest_matches_query = (
                    not tokens
                    or all(tok in rest_haystack for tok in tokens)
                    or len(matched_any_dish) > 0
                )
                if not rest_matches_query:
                    continue
                if (veg is True or max_price is not None or max_eta is not None or min_spice is not None or max_spice is not None or tokens) and not matched_any_dish:
                    continue

                entry = _format_restaurant(r, user)
                if matched_any_dish:
                    entry["estimated_eta_minutes"] = min(d["delivery_eta_minutes"] for d in matched_any_dish)
                entry["matching_safe_dishes"] = matching_safe_dishes if tokens else matching_safe_dishes[:5]
                if not is_rest_open and matching_closed_dishes:
                    entry["closed_preview_dish"] = {
                        "id": matching_closed_dishes[0]["id"],
                        "name": matching_closed_dishes[0]["name"],
                        "price": matching_closed_dishes[0]["price"],
                    }
                results.append(entry)

        cuisine_available_cities: List[str] = []
        availability_message: Optional[str] = None
        if cuisine and len(results) == 0:
            city_rows = conn.execute(
                "SELECT DISTINCT city FROM restaurants WHERE LOWER(cuisine) LIKE LOWER(?)"
                + (" AND is_open = 1" if only_open else ""),
                (f"%{cuisine.strip()}%",),
            ).fetchall()
            if not city_rows and only_open:
                city_rows = conn.execute(
                    "SELECT DISTINCT city FROM restaurants WHERE LOWER(cuisine) LIKE LOWER(?)",
                    (f"%{cuisine.strip()}%",),
                ).fetchall()
            cuisine_available_cities = sorted({row["city"] for row in city_rows if row["city"].lower() != target_city.lower()})
            if cuisine_available_cities:
                availability_message = (
                    f"{cuisine} is not available in {target_city}. "
                    f"Available in: {', '.join(cuisine_available_cities)}."
                )
            else:
                availability_message = f"{cuisine} is not available in {target_city}."

        return {
            "city": target_city,
            "user_diet": user["diet"],
            "user_allergens": user["allergens"],
            "filtered_unsafe_dishes": total_filtered_unsafe,
            "count": len(results[:limit]),
            "restaurants": results[:limit],
            "unavailable_items": unavailable_items,
            "search_notice": search_notice,
            "available_cuisines_in_city": available_cuisines_in_city,
            "cuisine_available_cities": cuisine_available_cities,
            "availability_message": availability_message,
        }
    finally:
        conn.close()


def get_menu(
    user: Dict[str, Any],
    restaurant_id: str,
    veg: Optional[bool] = None,
    max_price: Optional[int] = None,
    min_spice: Optional[int] = None,
    max_spice: Optional[int] = None,
    safe_only: bool = True,
) -> Dict[str, Any]:
    """Return restaurant details and all matching menu dishes with ETA and safety metadata."""
    conn = get_connection()
    try:
        rest = conn.execute("SELECT * FROM restaurants WHERE id = ?", (restaurant_id.strip(),)).fetchone()
        if not rest:
            raise GuardrailError("RESTAURANT_NOT_FOUND", f"Restaurant '{restaurant_id}' does not exist.")
        rest_dict = dict(rest)
        dish_rows = conn.execute(
            "SELECT * FROM dishes WHERE restaurant_id = ? ORDER BY rating DESC, price ASC",
            (rest["id"],),
        ).fetchall()

        dishes: List[Dict[str, Any]] = []
        for d in dish_rows:
            fd = _format_dish(d, rest_dict, user)
            if safe_only and not (fd["safe_for_user"] or not rest_dict["is_open"]):
                # When restaurant is closed we still display menu or note closed status,
                # while filtering out diet/allergen violations if safe_only=True
                diet_ok, _ = check_diet_compatible(user["diet"], d["veg_type"], bool(d["jain_friendly"]))
                alg_ok, _ = check_allergen_safe(user["allergens"], json.loads(d["allergens_json"]))
                if not (diet_ok and alg_ok):
                    continue
            if veg is True and fd["veg_type"] != "veg":
                continue
            if max_price is not None and fd["price"] > max_price:
                continue
            if min_spice is not None and fd["spice_level"] < min_spice:
                continue
            if max_spice is not None and fd["spice_level"] > max_spice:
                continue
            dishes.append(fd)

        return {
            "restaurant": _format_restaurant(rest, user),
            "dish_count": len(dishes),
            "dishes": dishes,
        }
    finally:
        conn.close()


def add_to_cart(user: Dict[str, Any], dish_id: str, quantity: int = 1) -> Dict[str, Any]:
    """Add dish to user's cart after enforcing closed-restaurant, diet, and allergen guardrails."""
    if quantity <= 0:
        raise GuardrailError("INVALID_QUANTITY", "Quantity must be at least 1.")
    conn = get_connection()
    try:
        dish = conn.execute("SELECT * FROM dishes WHERE id = ?", (dish_id.strip(),)).fetchone()
        if not dish:
            raise GuardrailError("DISH_NOT_FOUND", f"Dish '{dish_id}' was not found.")
        rest = conn.execute("SELECT * FROM restaurants WHERE id = ?", (dish["restaurant_id"],)).fetchone()
        if not rest or not rest["is_open"]:
            raise GuardrailError(
                "RESTAURANT_CLOSED",
                f"Cannot add '{dish['name']}': restaurant '{rest['name'] if rest else dish['restaurant_id']}' is currently closed.",
            )

        diet_ok, diet_msg = check_diet_compatible(user["diet"], dish["veg_type"], bool(dish["jain_friendly"]))
        if not diet_ok:
            raise GuardrailError("DIET_VIOLATION", diet_msg, {"dish_id": dish["id"], "dish_name": dish["name"]})

        dish_allergens = json.loads(dish["allergens_json"])
        allergen_ok, conflicts = check_allergen_safe(user["allergens"], dish_allergens)
        if not allergen_ok:
            raise GuardrailError(
                "ALLERGEN_VIOLATION",
                f"Blocked '{dish['name']}': contains your allergen(s) {', '.join(conflicts)}.",
                {"dish_id": dish["id"], "conflicts": conflicts},
            )

        existing = conn.execute(
            "SELECT quantity FROM cart_items WHERE user_id = ? AND dish_id = ?",
            (user["id"], dish["id"]),
        ).fetchone()
        new_qty = (existing["quantity"] if existing else 0) + int(quantity)
        conn.execute(
            """
            INSERT INTO cart_items (user_id, dish_id, quantity)
            VALUES (?, ?, ?)
            ON CONFLICT(user_id, dish_id) DO UPDATE SET quantity = excluded.quantity
            """,
            (user["id"], dish["id"], new_qty),
        )
        conn.commit()
    finally:
        conn.close()

    cart = view_cart(user)
    return {"added": {"dish_id": dish_id, "quantity_added": quantity}, "cart": cart}


def update_cart_item(user: Dict[str, Any], dish_id: str, quantity: int) -> Dict[str, Any]:
    """Update quantity (or remove when quantity == 0) in user's cart."""
    conn = get_connection()
    try:
        if quantity <= 0:
            conn.execute("DELETE FROM cart_items WHERE user_id = ? AND dish_id = ?", (user["id"], dish_id))
        else:
            existing = conn.execute(
                "SELECT 1 FROM cart_items WHERE user_id = ? AND dish_id = ?",
                (user["id"], dish_id),
            ).fetchone()
            if not existing:
                return add_to_cart(user, dish_id, quantity)
            conn.execute(
                "UPDATE cart_items SET quantity = ? WHERE user_id = ? AND dish_id = ?",
                (int(quantity), user["id"], dish_id),
            )
        conn.commit()
    finally:
        conn.close()
    return view_cart(user)


def clear_cart(user: Dict[str, Any]) -> Dict[str, Any]:
    conn = get_connection()
    try:
        conn.execute("DELETE FROM cart_items WHERE user_id = ?", (user["id"],))
        conn.commit()
    finally:
        conn.close()
    return view_cart(user)


def view_cart(user: Dict[str, Any]) -> Dict[str, Any]:
    """Return user's active cart items, subtotal, ETA, and budget warnings."""
    conn = get_connection()
    try:
        rows = conn.execute(
            """
            SELECT c.quantity, d.*, r.name AS restaurant_name, r.city AS rest_city,
                   r.lat AS rest_lat, r.lng AS rest_lng, r.is_open AS rest_is_open
            FROM cart_items c
            JOIN dishes d ON d.id = c.dish_id
            JOIN restaurants r ON r.id = d.restaurant_id
            WHERE c.user_id = ?
            ORDER BY d.id
            """,
            (user["id"],),
        ).fetchall()

        items: List[Dict[str, Any]] = []
        subtotal = 0
        max_eta = 0
        for row in rows:
            line_total = int(row["price"]) * int(row["quantity"])
            subtotal += line_total
            eta = compute_eta_minutes(
                row["rest_lat"],
                row["rest_lng"],
                row["rest_city"],
                row["prep_minutes"],
                user_lat=user.get("lat") if user.get("city", "").lower() == row["rest_city"].lower() else None,
                user_lng=user.get("lng") if user.get("city", "").lower() == row["rest_city"].lower() else None,
            )
            max_eta = max(max_eta, eta)
            items.append(
                {
                    "dish_id": row["id"],
                    "name": row["name"],
                    "restaurant_id": row["restaurant_id"],
                    "restaurant_name": row["restaurant_name"],
                    "restaurant_is_open": bool(row["rest_is_open"]),
                    "veg_type": row["veg_type"],
                    "jain_friendly": bool(row["jain_friendly"]),
                    "allergens": json.loads(row["allergens_json"]),
                    "unit_price": int(row["price"]),
                    "price": int(row["price"]),
                    "quantity": int(row["quantity"]),
                    "line_total": line_total,
                    "eta_minutes": eta,
                }
            )

        return {
            "user_id": user["id"],
            "items": items,
            "item_count": sum(i["quantity"] for i in items),
            "subtotal": subtotal,
            "delivery_fee": 0,
            "total_amount": subtotal,
            "estimated_eta_minutes": max_eta,
            "delivery_address": user["address"],
            "user_budget": user["budget"],
            "over_budget": subtotal > user["budget"],
            "requires_high_value_confirmation": subtotal > HIGH_VALUE_THRESHOLD_INR,
        }
    finally:
        conn.close()


def _revalidate_cart_safety(cart: Dict[str, Any], user: Dict[str, Any]) -> None:
    if not cart["items"]:
        raise GuardrailError("EMPTY_CART", "Your cart is empty. Add at least one dish first.")
    for item in cart["items"]:
        if not item["restaurant_is_open"]:
            raise GuardrailError(
                "RESTAURANT_CLOSED",
                f"Restaurant '{item['restaurant_name']}' is closed and cannot accept orders.",
            )
        diet_ok, diet_msg = check_diet_compatible(user["diet"], item["veg_type"], item["jain_friendly"])
        if not diet_ok:
            raise GuardrailError("DIET_VIOLATION", diet_msg)
        alg_ok, conflicts = check_allergen_safe(user["allergens"], item["allergens"])
        if not alg_ok:
            raise GuardrailError(
                "ALLERGEN_VIOLATION",
                f"Item '{item['name']}' contains user allergen(s): {', '.join(conflicts)}.",
            )


def preview_order(user: Dict[str, Any], confirm_high_value: bool = False) -> Dict[str, Any]:
    """Generate a server-side confirmation_id bound to the current cart snapshot.

    Orders above 2000 INR require confirm_high_value=True after explicit user confirmation
    before a confirmation_id is issued.
    """
    cart = view_cart(user)
    _revalidate_cart_safety(cart, user)

    total = cart["total_amount"]
    warnings: List[str] = []
    if cart["over_budget"]:
        warnings.append(f"Cart total ₹{total} exceeds your default budget of ₹{user['budget']}.")

    if total > HIGH_VALUE_THRESHOLD_INR and not confirm_high_value:
        return {
            "status": "NEEDS_EXTRA_CONFIRMATION",
            "confirmation_id": None,
            "message": (
                f"Order total is ₹{total}, which exceeds ₹{HIGH_VALUE_THRESHOLD_INR}. "
                "Please ask the user to explicitly confirm this high-value order, then call preview_order(confirm_high_value=True)."
            ),
            "warnings": warnings + [f"High-value order (>₹{HIGH_VALUE_THRESHOLD_INR}) requires explicit second confirmation."],
            "cart": cart,
        }

    now = time.time()
    confirmation_id = f"CNF-{uuid.uuid4().hex[:10].upper()}"
    cart_hash = compute_cart_hash(cart["items"])
    expires_at = now + CONFIRMATION_TTL_SECONDS

    conn = get_connection()
    try:
        conn.execute(
            """
            INSERT INTO confirmations (confirmation_id, user_id, cart_hash, total_amount, high_value_confirmed, expires_at, used, created_at)
            VALUES (?, ?, ?, ?, ?, ?, 0, ?)
            """,
            (
                confirmation_id,
                user["id"],
                cart_hash,
                total,
                1 if (total <= HIGH_VALUE_THRESHOLD_INR or confirm_high_value) else 0,
                expires_at,
                now,
            ),
        )
        conn.commit()
    finally:
        conn.close()

    return {
        "status": "READY_TO_PLACE",
        "confirmation_id": confirmation_id,
        "expires_in_seconds": CONFIRMATION_TTL_SECONDS,
        "total_amount": total,
        "estimated_eta_minutes": cart["estimated_eta_minutes"],
        "delivery_address": user["address"],
        "warnings": warnings,
        "cart": cart,
    }


def place_order(
    user: Dict[str, Any],
    confirmation_id: str,
    delivery_address: Optional[str] = None,
) -> Dict[str, Any]:
    """Place an order ONLY if a valid, unexpired, unused confirmation_id from preview_order matches."""
    if not confirmation_id or not confirmation_id.strip():
        raise GuardrailError(
            "MISSING_CONFIRMATION_ID",
            "place_order requires a valid confirmation_id returned by preview_order.",
        )

    cart = view_cart(user)
    _revalidate_cart_safety(cart, user)
    safe_address = validate_delivery_address(delivery_address, user["address"])
    current_hash = compute_cart_hash(cart["items"])
    now = time.time()

    conn = get_connection()
    try:
        conf = conn.execute(
            "SELECT * FROM confirmations WHERE confirmation_id = ? AND user_id = ?",
            (confirmation_id.strip(), user["id"]),
        ).fetchone()
        if not conf:
            raise GuardrailError("INVALID_CONFIRMATION_ID", "Invalid confirmation_id for this user.")
        if conf["used"]:
            raise GuardrailError("CONFIRMATION_ALREADY_USED", "This confirmation_id has already been used.")
        if now > conf["expires_at"]:
            raise GuardrailError("CONFIRMATION_EXPIRED", "confirmation_id expired. Please run preview_order again.")
        if conf["cart_hash"] != current_hash:
            raise GuardrailError("CART_CHANGED", "Cart changed after preview_order. Please run preview_order again.")
        if cart["total_amount"] > HIGH_VALUE_THRESHOLD_INR and not conf["high_value_confirmed"]:
            raise GuardrailError(
                "HIGH_VALUE_UNCONFIRMED",
                f"Orders over ₹{HIGH_VALUE_THRESHOLD_INR} require confirm_high_value=True in preview_order.",
            )

        order_id = f"ORD-{uuid.uuid4().hex[:8].upper()}"
        first_item = cart["items"][0]
        rest_names = sorted({i["restaurant_name"] for i in cart["items"]})
        rest_label = rest_names[0] if len(rest_names) == 1 else f"{rest_names[0]} (+{len(rest_names)-1})"

        conn.execute("UPDATE confirmations SET used = 1 WHERE confirmation_id = ?", (conf["confirmation_id"],))
        conn.execute(
            """
            INSERT INTO orders (id, user_id, restaurant_id, restaurant_name, items_json, total_amount, delivery_address, eta_minutes, status, confirmation_id, created_at, updated_at, manual_stage)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PLACED', ?, ?, ?, NULL)
            """,
            (
                order_id,
                user["id"],
                first_item["restaurant_id"],
                rest_label,
                json.dumps(cart["items"]),
                cart["total_amount"],
                safe_address,
                cart["estimated_eta_minutes"],
                conf["confirmation_id"],
                now,
                now,
            ),
        )
        conn.execute("DELETE FROM cart_items WHERE user_id = ?", (user["id"],))
        conn.commit()
    finally:
        conn.close()

    return track_order(user, order_id)


def _compute_simulated_status(row: Any) -> str:
    if row["status"] == "CANCELLED":
        return "CANCELLED"
    if row["manual_stage"] is not None:
        idx = min(int(row["manual_stage"]), len(ORDER_STAGES) - 1)
        return ORDER_STAGES[idx]
    elapsed = max(0.0, time.time() - float(row["created_at"]))
    # Progress through stages every 8 seconds in demo simulator
    idx = min(int(elapsed // 8), len(ORDER_STAGES) - 1)
    return ORDER_STAGES[idx]


def _format_order(row: Any) -> Dict[str, Any]:
    live_status = _compute_simulated_status(row)
    return {
        "order_id": row["id"],
        "user_id": row["user_id"],
        "restaurant_id": row["restaurant_id"],
        "restaurant_name": row["restaurant_name"],
        "items": json.loads(row["items_json"]),
        "total_amount": row["total_amount"],
        "delivery_address": row["delivery_address"],
        "eta_minutes": row["eta_minutes"],
        "status": live_status,
        "confirmation_id": row["confirmation_id"],
        "created_at": row["created_at"],
    }


def track_order(user: Dict[str, Any], order_id: str) -> Dict[str, Any]:
    conn = get_connection()
    try:
        row = conn.execute(
            "SELECT * FROM orders WHERE id = ? AND user_id = ?",
            (order_id.strip(), user["id"]),
        ).fetchone()
        if not row:
            raise GuardrailError("ORDER_NOT_FOUND", f"Order '{order_id}' was not found for your account.")
        order = _format_order(row)
        if order["status"] != row["status"]:
            conn.execute(
                "UPDATE orders SET status = ?, updated_at = ? WHERE id = ?",
                (order["status"], time.time(), row["id"]),
            )
            conn.commit()
        return order
    finally:
        conn.close()


def advance_order_stage(user: Dict[str, Any], order_id: str) -> Dict[str, Any]:
    """Manually advance the order simulator by one stage for testing/demo."""
    conn = get_connection()
    try:
        row = conn.execute(
            "SELECT * FROM orders WHERE id = ? AND user_id = ?",
            (order_id.strip(), user["id"]),
        ).fetchone()
        if not row:
            raise GuardrailError("ORDER_NOT_FOUND", f"Order '{order_id}' not found.")
        current = _compute_simulated_status(row)
        if current == "CANCELLED":
            raise GuardrailError("ORDER_CANCELLED", "Cannot advance a cancelled order.")
        cur_idx = ORDER_STAGES.index(current)
        next_idx = min(cur_idx + 1, len(ORDER_STAGES) - 1)
        conn.execute(
            "UPDATE orders SET status = ?, manual_stage = ?, updated_at = ? WHERE id = ?",
            (ORDER_STAGES[next_idx], next_idx, time.time(), row["id"]),
        )
        conn.commit()
    finally:
        conn.close()
    return track_order(user, order_id)


def cancel_order(user: Dict[str, Any], order_id: str) -> Dict[str, Any]:
    conn = get_connection()
    try:
        row = conn.execute(
            "SELECT * FROM orders WHERE id = ? AND user_id = ?",
            (order_id.strip(), user["id"]),
        ).fetchone()
        if not row:
            raise GuardrailError("ORDER_NOT_FOUND", f"Order '{order_id}' was not found.")
        current = _compute_simulated_status(row)
        if current == "DELIVERED":
            raise GuardrailError("CANNOT_CANCEL_DELIVERED", "Order has already been delivered and cannot be cancelled.")
        if current == "CANCELLED":
            return _format_order(row)
        conn.execute(
            "UPDATE orders SET status = 'CANCELLED', updated_at = ? WHERE id = ?",
            (time.time(), row["id"]),
        )
        conn.commit()
    finally:
        conn.close()
    return track_order(user, order_id)


def list_orders(user: Dict[str, Any]) -> List[Dict[str, Any]]:
    conn = get_connection()
    try:
        rows = conn.execute(
            "SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC",
            (user["id"],),
        ).fetchall()
        return [_format_order(r) for r in rows]
    finally:
        conn.close()


def merge_group_items(user: Dict[str, Any], items: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Atomically validate all shared group-order dishes against host guardrails before merging into cart."""
    conn = get_connection()
    try:
        for item in items:
            dish_id = str(item["dish_id"]).strip()
            dish = conn.execute("SELECT * FROM dishes WHERE id = ?", (dish_id,)).fetchone()
            if not dish:
                raise GuardrailError("DISH_NOT_FOUND", f"Dish '{dish_id}' was not found.")
            rest = conn.execute("SELECT * FROM restaurants WHERE id = ?", (dish["restaurant_id"],)).fetchone()
            if not rest or not rest["is_open"]:
                raise GuardrailError(
                    "RESTAURANT_CLOSED",
                    f"Cannot add '{dish['name']}': restaurant '{rest['name'] if rest else dish['restaurant_id']}' is currently closed.",
                )
            diet_ok, diet_msg = check_diet_compatible(user["diet"], dish["veg_type"], bool(dish["jain_friendly"]))
            if not diet_ok:
                raise GuardrailError("DIET_VIOLATION", diet_msg, {"dish_id": dish["id"], "dish_name": dish["name"]})
            allergen_ok, conflicts = check_allergen_safe(user["allergens"], json.loads(dish["allergens_json"]))
            if not allergen_ok:
                raise GuardrailError(
                    "ALLERGEN_VIOLATION",
                    f"Blocked '{dish['name']}': contains your allergen(s) {', '.join(conflicts)}.",
                    {"dish_id": dish["id"], "conflicts": conflicts},
                )
    finally:
        conn.close()

    for item in items:
        add_to_cart(user, dish_id=item["dish_id"], quantity=int(item["quantity"]))
    return view_cart(user)


def get_user_preferences(user: Dict[str, Any]) -> Dict[str, Any]:
    """Summarize past order favorites for G2 preference memory."""
    orders = list_orders(user)
    if not orders:
        return {"has_history": False, "favorite_restaurant": None, "favorite_dishes": []}
    dish_counts: Dict[str, Dict[str, Any]] = {}
    rest_counts: Dict[str, int] = {}
    for o in orders:
        if o["status"] == "CANCELLED":
            continue
        rest_counts[o["restaurant_name"]] = rest_counts.get(o["restaurant_name"], 0) + 1
        for item in o["items"]:
            did = item["dish_id"]
            if did not in dish_counts:
                dish_counts[did] = {
                    "dish_id": did,
                    "name": item["name"],
                    "restaurant_id": item["restaurant_id"],
                    "restaurant_name": item["restaurant_name"],
                    "count": 0,
                }
            dish_counts[did]["count"] += int(item["quantity"])
    fav_rest = max(rest_counts.items(), key=lambda kv: kv[1])[0] if rest_counts else None
    fav_dishes = sorted(dish_counts.values(), key=lambda x: x["count"], reverse=True)[:3]
    return {
        "has_history": bool(fav_dishes),
        "favorite_restaurant": fav_rest,
        "favorite_dishes": fav_dishes,
    }
