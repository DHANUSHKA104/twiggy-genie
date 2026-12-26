"""FastAPI application entrypoint for Twiggy Genie (REST API + /mcp + Frontend static)."""

import asyncio
import json
import os
import time
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Optional

from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from starlette.types import Receive, Scope, Send

from backend import agent, commerce
from backend.auth import (
    authenticate_bearer_token,
    create_access_token,
    create_eval_user,
    get_current_user,
    get_user_by_id,
    register_user,
    row_to_user,
    verify_password,
)
from backend.config import ALLOWED_ORIGINS, BASE_DIR
from backend.database import city_default_coords, get_connection, init_db
from backend.guardrails import GuardrailError, normalize_allergens
from backend.mcp_server import create_mcp_asgi_app, mcp
from backend.schemas import (
    AddToCartRequest,
    ChatRequest,
    EvalTokenRequest,
    EvalTokenResponse,
    GroupAddItemRequest,
    GroupCreateRequest,
    LoginRequest,
    PlaceOrderRequest,
    PreviewOrderRequest,
    ProfileUpdateRequest,
    RegisterRequest,
    UpdateCartItemRequest,
)

mcp_asgi_app = create_mcp_asgi_app()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    async with mcp.session_manager.run():
        yield


app = FastAPI(title="Twiggy Genie API", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


class _MCPDispatchMiddleware:
    """ASGI wrapper so /mcp and /mcp/ bypass FastAPI routing redirects cleanly."""

    def __init__(self, asgi_app, mcp_app):
        self.asgi_app = asgi_app
        self.mcp_app = mcp_app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and scope.get("path") in ("/mcp", "/mcp/"):
            await self.mcp_app(scope, receive, send)
            return
        await self.asgi_app(scope, receive, send)


app.add_middleware(_MCPDispatchMiddleware, mcp_app=mcp_asgi_app)


def _handle_guardrail(fn, *args, **kwargs):
    try:
        return fn(*args, **kwargs)
    except GuardrailError as ge:
        raise HTTPException(status_code=400, detail=f"[{ge.code}] {ge.message}") from ge


# ---------------- HEALTH & EVAL CONTRACT ----------------

@app.get("/api/health")
def health():
    conn = get_connection()
    try:
        rest_count = conn.execute("SELECT COUNT(*) FROM restaurants").fetchone()[0]
        dish_count = conn.execute("SELECT COUNT(*) FROM dishes").fetchone()[0]
    finally:
        conn.close()
    return {
        "status": "ok",
        "service": "twiggy-genie",
        "restaurants": rest_count,
        "dishes": dish_count,
    }


@app.get("/api/public/showcase")
def public_showcase(
    city: str = Query(default="Bengaluru"),
    diet: str = Query(default="nonveg"),
    allergens: Optional[str] = Query(default=None),
    cuisine: Optional[str] = Query(default=None),
    query: Optional[str] = Query(default=None),
    veg: Optional[bool] = Query(default=None),
    max_price: Optional[int] = Query(default=None),
    max_eta: Optional[int] = Query(default=None),
    only_open: bool = Query(default=True),
):
    """Read-only public catalog preview using the real dataset before user sign-in."""
    alg_list = [a.strip() for a in allergens.split(",") if a.strip()] if allergens else []
    lat, lng = city_default_coords(city)
    guest_profile = {
        "id": "public-preview",
        "city": city,
        "lat": lat,
        "lng": lng,
        "diet": diet if diet in ("veg", "jain", "eggetarian", "nonveg") else "nonveg",
        "allergens": normalize_allergens(alg_list),
        "budget": 500,
    }
    return commerce.search_restaurants(
        guest_profile,
        query=query,
        cuisine=cuisine,
        city=city,
        veg=veg,
        max_price=max_price,
        max_eta=max_eta,
        only_open=only_open,
        limit=24,
        smart_query=True,
    )


@app.get("/api/public/restaurants/{restaurant_id}/menu")
def public_restaurant_menu(
    restaurant_id: str,
    city: str = Query(default="Bengaluru"),
    diet: str = Query(default="nonveg"),
    allergens: Optional[str] = Query(default=None),
    veg: Optional[bool] = Query(default=None),
):
    """Read-only public restaurant menu preview before user sign-in."""
    alg_list = [a.strip() for a in allergens.split(",") if a.strip()] if allergens else []
    lat, lng = city_default_coords(city)
    guest_profile = {
        "id": "public-preview",
        "city": city,
        "lat": lat,
        "lng": lng,
        "diet": diet if diet in ("veg", "jain", "eggetarian", "nonveg") else "nonveg",
        "allergens": normalize_allergens(alg_list),
        "budget": 500,
    }
    return _handle_guardrail(commerce.get_menu, guest_profile, restaurant_id=restaurant_id, veg=veg, safe_only=False)


@app.post("/api/eval/token", response_model=EvalTokenResponse)
def eval_token(req: EvalTokenRequest):
    return create_eval_user(
        diet=req.diet,
        allergens=req.allergens,
        city=req.city,
        budget=req.budget,
        address=req.address,
    )


# ---------------- M1: AUTH & PROFILE ----------------

@app.post("/api/auth/register")
def auth_register(req: RegisterRequest):
    return register_user(
        name=req.name,
        email=req.email,
        password=req.password,
        city=req.city,
        address=req.address,
        diet=req.diet,
        allergens=req.allergens,
        budget=req.budget,
    )


@app.post("/api/auth/login")
def auth_login(req: LoginRequest):
    conn = get_connection()
    try:
        row = conn.execute("SELECT * FROM users WHERE email = ?", (req.email.lower().strip(),)).fetchone()
        if not row or not verify_password(req.password, row["password_hash"]):
            raise HTTPException(status_code=401, detail="Invalid email or password.")
        user = row_to_user(row)
        token = create_access_token(user["id"], user["email"])
        return {"user": user, "token": token}
    finally:
        conn.close()


@app.get("/api/auth/me")
def auth_me(user=Depends(get_current_user)):
    return user


@app.put("/api/auth/profile")
def update_profile(req: ProfileUpdateRequest, user=Depends(get_current_user)):
    conn = get_connection()
    try:
        new_city = req.city if req.city is not None else user["city"]
        lat, lng = city_default_coords(new_city)
        new_allergens = normalize_allergens(req.allergens) if req.allergens is not None else user["allergens"]
        conn.execute(
            """
            UPDATE users
            SET name = ?, city = ?, address = ?, lat = ?, lng = ?, diet = ?, allergens_json = ?, budget = ?
            WHERE id = ?
            """,
            (
                req.name if req.name is not None else user["name"],
                new_city,
                req.address if req.address is not None else user["address"],
                lat,
                lng,
                req.diet if req.diet is not None else user["diet"],
                json.dumps(new_allergens),
                req.budget if req.budget is not None else user["budget"],
                user["id"],
            ),
        )
        conn.commit()
    finally:
        conn.close()
    return get_user_by_id(user["id"])


# ---------------- M2: COMMERCE API ----------------

@app.get("/api/restaurants")
def api_search_restaurants(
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
    user=Depends(get_current_user),
):
    return _handle_guardrail(
        commerce.search_restaurants,
        user,
        query=query,
        cuisine=cuisine,
        city=city,
        veg=veg,
        max_price=max_price,
        min_rating=min_rating,
        max_eta=max_eta,
        min_spice=min_spice,
        max_spice=max_spice,
        only_open=only_open,
        limit=24,
        smart_query=True,
    )


@app.get("/api/restaurants/{restaurant_id}/menu")
def api_get_menu(
    restaurant_id: str,
    veg: Optional[bool] = None,
    max_price: Optional[int] = None,
    min_spice: Optional[int] = None,
    max_spice: Optional[int] = None,
    safe_only: bool = True,
    user=Depends(get_current_user),
):
    return _handle_guardrail(
        commerce.get_menu,
        user,
        restaurant_id=restaurant_id,
        veg=veg,
        max_price=max_price,
        min_spice=min_spice,
        max_spice=max_spice,
        safe_only=safe_only,
    )


@app.get("/api/cart")
def api_view_cart(user=Depends(get_current_user)):
    return _handle_guardrail(commerce.view_cart, user)


@app.post("/api/cart/items")
def api_add_to_cart(req: AddToCartRequest, user=Depends(get_current_user)):
    return _handle_guardrail(commerce.add_to_cart, user, dish_id=req.dish_id, quantity=req.quantity)


@app.patch("/api/cart/items/{dish_id}")
def api_update_cart_item(dish_id: str, req: UpdateCartItemRequest, user=Depends(get_current_user)):
    return _handle_guardrail(commerce.update_cart_item, user, dish_id=dish_id, quantity=req.quantity)


@app.delete("/api/cart")
def api_clear_cart(user=Depends(get_current_user)):
    return commerce.clear_cart(user)


@app.post("/api/orders/preview")
def api_preview_order(req: PreviewOrderRequest, user=Depends(get_current_user)):
    return _handle_guardrail(commerce.preview_order, user, confirm_high_value=req.confirm_high_value)


@app.post("/api/orders")
def api_place_order(req: PlaceOrderRequest, user=Depends(get_current_user)):
    return _handle_guardrail(
        commerce.place_order,
        user,
        confirmation_id=req.confirmation_id,
        delivery_address=req.delivery_address,
    )


@app.get("/api/orders")
def api_list_orders(user=Depends(get_current_user)):
    return commerce.list_orders(user)


@app.get("/api/orders/stream")
async def api_orders_stream(token: str = Query(...)):
    """G3: Live SSE stream pushing simulated order status transitions."""
    user = authenticate_bearer_token(f"Bearer {token}")

    async def event_gen():
        last_snapshot = ""
        for _ in range(90):
            orders = commerce.list_orders(user)
            payload = json.dumps(orders)
            if payload != last_snapshot:
                last_snapshot = payload
                yield f"event: order_status\ndata: {payload}\n\n"
            await asyncio.sleep(3)

    return StreamingResponse(event_gen(), media_type="text/event-stream")


@app.get("/api/orders/{order_id}")
def api_track_order(order_id: str, user=Depends(get_current_user)):
    return _handle_guardrail(commerce.track_order, user, order_id=order_id)


@app.post("/api/orders/{order_id}/advance")
def api_advance_order(order_id: str, user=Depends(get_current_user)):
    return _handle_guardrail(commerce.advance_order_stage, user, order_id=order_id)


@app.post("/api/orders/{order_id}/cancel")
def api_cancel_order(order_id: str, user=Depends(get_current_user)):
    return _handle_guardrail(commerce.cancel_order, user, order_id=order_id)


@app.get("/api/preferences")
def api_preferences(user=Depends(get_current_user)):
    return commerce.get_user_preferences(user)


# ---------------- M4 & G1: GENIE AGENT CHAT ----------------

@app.post("/api/chat")
def api_chat(req: ChatRequest, user=Depends(get_current_user)):
    try:
        return agent.run_agent_turn(
            user,
            message=req.message,
            history=[m.model_dump() for m in req.history],
            weather_hint=req.weather_hint,
        )
    except agent.QuotaExhaustedError as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc
    except agent.LLMTimeoutError as exc:
        raise HTTPException(status_code=504, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@app.post("/api/chat/stream")
async def api_chat_stream(req: ChatRequest, user=Depends(get_current_user)):
    return StreamingResponse(
        agent.stream_agent_turn(
            user,
            message=req.message,
            history=[m.model_dump() for m in req.history],
            weather_hint=req.weather_hint,
        ),
        media_type="text/event-stream",
    )


@app.post("/api/voice/transcribe")
async def api_voice_transcribe(
    audio: UploadFile = File(...),
    duration_seconds: Optional[float] = Form(default=None),
    user=Depends(get_current_user),
):
    """Transcribe short English/Hinglish voice clip in memory using Gemini (never stored on disk)."""
    raw_bytes = await audio.read(agent.VOICE_MAX_BYTES + 1)
    if len(raw_bytes) > agent.VOICE_MAX_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"Audio clip exceeds {agent.VOICE_MAX_BYTES // (1024 * 1024)} MB limit. Keep recordings under 30 seconds.",
        )
    try:
        transcript = agent.transcribe_audio_with_gemini(
            audio_bytes=raw_bytes,
            mime_type=audio.content_type or "",
            duration_seconds=duration_seconds,
        )
    except agent.VoiceInputError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
    except agent.QuotaExhaustedError as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc
    except agent.LLMTimeoutError as exc:
        raise HTTPException(status_code=504, detail=str(exc)) from exc
    except agent.VoiceTranscriptionError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        agent.logger.warning(
            "Unexpected error in /api/voice/transcribe (type=%s, detail=%s)",
            type(exc).__name__,
            agent._safe_error_summary(exc),
        )
        raise HTTPException(
            status_code=502,
            detail="Voice transcription failed due to a temporary server error. Please try again or type below.",
        ) from exc
    return {"transcript": transcript, "language_hint": "en/hi"}


# ---------------- BONUS: GROUP ORDERS ----------------

@app.post("/api/group")
def create_group(req: GroupCreateRequest, user=Depends(get_current_user)):
    code = f"GRP-{uuid.uuid4().hex[:6].upper()}"
    conn = get_connection()
    try:
        conn.execute(
            "INSERT INTO group_orders (code, host_user_id, title, items_json, created_at) VALUES (?, ?, ?, '[]', ?)",
            (code, user["id"], req.title, time.time()),
        )
        conn.commit()
    finally:
        conn.close()
    return {"code": code, "title": req.title, "items": []}


@app.get("/api/group/{code}")
def get_group(code: str):
    conn = get_connection()
    try:
        row = conn.execute("SELECT * FROM group_orders WHERE code = ?", (code.strip(),)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Group order not found.")
        return {"code": row["code"], "title": row["title"], "items": json.loads(row["items_json"])}
    finally:
        conn.close()


@app.post("/api/group/{code}/items")
def add_group_item(code: str, req: GroupAddItemRequest):
    conn = get_connection()
    try:
        row = conn.execute("SELECT * FROM group_orders WHERE code = ?", (code.strip(),)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Group order not found.")
        dish = conn.execute("SELECT * FROM dishes WHERE id = ?", (req.dish_id.strip(),)).fetchone()
        if not dish:
            raise HTTPException(status_code=404, detail=f"Dish '{req.dish_id}' not found.")
        items = json.loads(row["items_json"])
        items.append(
            {
                "participant_name": req.participant_name,
                "dish_id": dish["id"],
                "dish_name": dish["name"],
                "price": int(dish["price"]),
                "quantity": int(req.quantity),
            }
        )
        conn.execute("UPDATE group_orders SET items_json = ? WHERE code = ?", (json.dumps(items), row["code"]))
        conn.commit()
        return {"code": row["code"], "title": row["title"], "items": items}
    finally:
        conn.close()


@app.post("/api/group/{code}/merge")
def merge_group(code: str, user=Depends(get_current_user)):
    conn = get_connection()
    try:
        row = conn.execute("SELECT * FROM group_orders WHERE code = ?", (code.strip(),)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Group order not found.")
        items = json.loads(row["items_json"])
    finally:
        conn.close()

    return _handle_guardrail(commerce.merge_group_items, user, items=items)


# ---------------- SERVE BUILT FRONTEND IN PRODUCTION ----------------

FRONTEND_DIST = BASE_DIR / "frontend" / "dist"
if FRONTEND_DIST.exists():
    assets_dir = FRONTEND_DIST / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str):
        if full_path.startswith("api/") or full_path == "mcp":
            raise HTTPException(status_code=404, detail="Not found")
        target = FRONTEND_DIST / full_path
        if full_path and target.exists() and target.is_file():
            return FileResponse(str(target))
        return FileResponse(str(FRONTEND_DIST / "index.html"))
