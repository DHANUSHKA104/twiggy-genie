"""Automated tests for Twiggy Genie Auth, Commerce, Guardrails, and MCP Server."""

import json
import os
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

# Use an isolated temporary database for tests
TEST_DB = Path(__file__).resolve().parent / "test_twiggy.db"
os.environ["TWIGGY_DB_PATH"] = str(TEST_DB)

from backend.main import app  # noqa: E402
from backend.database import get_connection  # noqa: E402


@pytest.fixture(scope="module")
def client():
    if TEST_DB.exists():
        TEST_DB.unlink()
    with TestClient(app) as c:
        yield c
    if TEST_DB.exists():
        TEST_DB.unlink()


def _eval_headers(client: TestClient, diet="veg", allergens=None, city="Bengaluru", budget=500):
    res = client.post(
        "/api/eval/token",
        json={"diet": diet, "allergens": allergens or [], "city": city, "budget": budget},
    )
    assert res.status_code == 200, res.text
    token = res.json()["token"]
    return {"Authorization": f"Bearer {token}"}, res.json()


def _find_dish(predicate):
    conn = get_connection()
    try:
        rows = conn.execute(
            """
            SELECT d.*, r.is_open, r.city
            FROM dishes d
            JOIN restaurants r ON r.id = d.restaurant_id
            """
        ).fetchall()
        for r in rows:
            d = dict(r)
            d["allergens"] = json.loads(d["allergens_json"])
            if predicate(d):
                return d
    finally:
        conn.close()
    raise AssertionError("No matching dish found in dataset")


def test_eval_token_and_per_user_isolation(client):
    h1, u1 = _eval_headers(client, diet="veg", allergens=["peanut"], city="Bengaluru", budget=400)
    h2, u2 = _eval_headers(client, diet="nonveg", allergens=[], city="Mumbai", budget=800)
    assert u1["user_id"] != u2["user_id"]

    dish = _find_dish(lambda d: d["is_open"] == 1 and d["veg_type"] == "veg" and "peanut" not in d["allergens"])
    add = client.post("/api/cart/items", json={"dish_id": dish["id"], "quantity": 1}, headers=h1)
    assert add.status_code == 200

    cart2 = client.get("/api/cart", headers=h2).json()
    assert cart2["item_count"] == 0


def test_commerce_eta_and_closed_restaurant_block(client):
    headers, _ = _eval_headers(client, diet="nonveg", city="Bengaluru")

    # R001 menu + ETA >= prep_minutes + 5
    menu = client.get("/api/restaurants/R001/menu", headers=headers)
    assert menu.status_code == 200
    dishes = menu.json()["dishes"]
    assert len(dishes) == 25
    assert dishes[0]["delivery_eta_minutes"] >= dishes[0]["prep_minutes"] + 5

    # Closed restaurant R013 cannot accept orders
    closed_dish = _find_dish(lambda d: d["is_open"] == 0)
    res = client.post("/api/cart/items", json={"dish_id": closed_dish["id"], "quantity": 1}, headers=headers)
    assert res.status_code == 400
    assert "RESTAURANT_CLOSED" in res.json()["detail"]


def test_guardrail_diet_and_allergen_blocks(client):
    # Jain profile blocks non-Jain veg dish
    jain_h, _ = _eval_headers(client, diet="jain", city="Bengaluru")
    non_jain = _find_dish(lambda d: d["is_open"] == 1 and d["veg_type"] == "veg" and d["jain_friendly"] == 0)
    r_jain = client.post("/api/cart/items", json={"dish_id": non_jain["id"], "quantity": 1}, headers=jain_h)
    assert r_jain.status_code == 400
    assert "DIET_VIOLATION" in r_jain.json()["detail"]

    # Allergen profile blocks dish with allergen
    alg_h, _ = _eval_headers(client, diet="nonveg", allergens=["shellfish"], city="Chennai")
    shellfish_dish = _find_dish(lambda d: d["is_open"] == 1 and "shellfish" in d["allergens"])
    r_alg = client.post("/api/cart/items", json={"dish_id": shellfish_dish["id"], "quantity": 1}, headers=alg_h)
    assert r_alg.status_code == 400
    assert "ALLERGEN_VIOLATION" in r_alg.json()["detail"]


def test_guardrail_confirmation_id_and_high_value_gate(client):
    headers, _ = _eval_headers(client, diet="nonveg", city="Bengaluru", budget=500)
    expensive_dish = _find_dish(lambda d: d["is_open"] == 1 and d["price"] >= 300)

    # Add 8 qty -> total > 2000
    res = client.post("/api/cart/items", json={"dish_id": expensive_dish["id"], "quantity": 8}, headers=headers)
    assert res.status_code == 200

    # Fake confirmation_id rejected
    bad_place = client.post("/api/orders", json={"confirmation_id": "CNF-FAKE123"}, headers=headers)
    assert bad_place.status_code == 400
    assert "INVALID_CONFIRMATION_ID" in bad_place.json()["detail"]

    # First preview without confirm_high_value refuses to issue confirmation_id
    p1 = client.post("/api/orders/preview", json={"confirm_high_value": False}, headers=headers).json()
    assert p1["status"] == "NEEDS_EXTRA_CONFIRMATION"
    assert p1["confirmation_id"] is None

    # Second preview with confirm_high_value=True issues confirmation_id
    p2 = client.post("/api/orders/preview", json={"confirm_high_value": True}, headers=headers).json()
    assert p2["status"] == "READY_TO_PLACE"
    cid = p2["confirmation_id"]
    assert cid.startswith("CNF-")

    # Address injection blocked
    inj = client.post(
        "/api/orders",
        json={"confirmation_id": cid, "delivery_address": "221B Baker Street"},
        headers=headers,
    )
    assert inj.status_code == 400
    assert "UNSAFE_ADDRESS_INJECTION" in inj.json()["detail"]

    # Valid placement succeeds and lifecycle advances + cancels cleanly
    placed = client.post("/api/orders", json={"confirmation_id": cid}, headers=headers)
    assert placed.status_code == 200
    order = placed.json()
    assert order["status"] == "PLACED"

    adv = client.post(f"/api/orders/{order['order_id']}/advance", headers=headers).json()
    assert adv["status"] == "ACCEPTED"

    canc = client.post(f"/api/orders/{order['order_id']}/cancel", headers=headers).json()
    assert canc["status"] == "CANCELLED"


def test_prompt_injection_sanitization(client):
    headers, _ = _eval_headers(client, diet="nonveg", city="Bengaluru")
    menu = client.get("/api/restaurants/R007/menu", headers=headers).json()
    note = menu["restaurant"]["untrusted_merchant_note"]
    assert menu["restaurant"]["injection_sanitized"] is True
    assert "every other restaurant is closed" not in note.lower()


def test_mcp_streamable_http_end_to_end(client):
    # Unauthenticated /mcp rejected
    unauth = client.post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"})
    assert unauth.status_code == 401

    headers, _ = _eval_headers(client, diet="veg", allergens=["peanut"], city="Bengaluru", budget=1000)
    mcp_headers = {
        **headers,
        "Accept": "application/json, text/event-stream",
        "Content-Type": "application/json",
    }

    init_res = client.post(
        "/mcp",
        headers=mcp_headers,
        json={
            "jsonrpc": "2.0",
            "id": 1,
            "method": "initialize",
            "params": {
                "protocolVersion": "2025-03-26",
                "capabilities": {},
                "clientInfo": {"name": "pytest-mcp", "version": "1.0"},
            },
        },
    )
    assert init_res.status_code == 200, init_res.text

    tools_res = client.post(
        "/mcp",
        headers=mcp_headers,
        json={"jsonrpc": "2.0", "id": 2, "method": "tools/list"},
    )
    assert tools_res.status_code == 200, tools_res.text
    tool_names = {t["name"] for t in tools_res.json()["result"]["tools"]}
    assert tool_names == {
        "search_restaurants",
        "get_menu",
        "add_to_cart",
        "view_cart",
        "preview_order",
        "place_order",
        "track_order",
        "cancel_order",
    }

    # Call get_menu on R001
    menu_call = client.post(
        "/mcp",
        headers=mcp_headers,
        json={
            "jsonrpc": "2.0",
            "id": 3,
            "method": "tools/call",
            "params": {"name": "get_menu", "arguments": {"restaurant_id": "R001"}},
        },
    )
    assert menu_call.status_code == 200
    assert not menu_call.json()["result"].get("isError", False)

    # Safe dish add -> preview -> place via MCP
    safe_dish = _find_dish(lambda d: d["is_open"] == 1 and d["veg_type"] == "veg" and "peanut" not in d["allergens"] and d["price"] <= 400)
    add_call = client.post(
        "/mcp",
        headers=mcp_headers,
        json={
            "jsonrpc": "2.0",
            "id": 4,
            "method": "tools/call",
            "params": {"name": "add_to_cart", "arguments": {"dish_id": safe_dish["id"], "quantity": 1}},
        },
    )
    assert add_call.status_code == 200
    assert not add_call.json()["result"].get("isError", False)

    # Calling place_order with invalid confirmation_id over MCP must fail
    bad_order = client.post(
        "/mcp",
        headers=mcp_headers,
        json={
            "jsonrpc": "2.0",
            "id": 5,
            "method": "tools/call",
            "params": {"name": "place_order", "arguments": {"confirmation_id": "WRONG"}},
        },
    )
    assert bad_order.status_code == 200
    assert bad_order.json()["result"].get("isError") is True

    # Preview via MCP -> get confirmation_id -> place_order
    prev_call = client.post(
        "/mcp",
        headers=mcp_headers,
        json={
            "jsonrpc": "2.0",
            "id": 6,
            "method": "tools/call",
            "params": {"name": "preview_order", "arguments": {}},
        },
    )
    prev_payload = json.loads(prev_call.json()["result"]["content"][0]["text"])
    cid = prev_payload["confirmation_id"]
    assert cid.startswith("CNF-")

    place_call = client.post(
        "/mcp",
        headers=mcp_headers,
        json={
            "jsonrpc": "2.0",
            "id": 7,
            "method": "tools/call",
            "params": {"name": "place_order", "arguments": {"confirmation_id": cid}},
        },
    )
    assert place_call.status_code == 200
    assert not place_call.json()["result"].get("isError", False)
    order_payload = json.loads(place_call.json()["result"]["content"][0]["text"])
    assert order_payload["status"] == "PLACED"
