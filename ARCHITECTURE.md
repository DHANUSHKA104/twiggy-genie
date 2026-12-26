# Twiggy Genie — Architecture

## System Overview

Twiggy Genie is a unified **FastAPI** application serving a **React 19 + Vite** food-discovery frontend, a **Streamable HTTP MCP Server (`/mcp`)**, REST endpoints (`/api/*`), and a **Gemini** conversational agent (`Genie`) over a shared **SQLite** database.

```
┌─────────────────────────────────┐      ┌──────────────────────────────────┐
│ React 19 Food-First Web App     │      │ External MCP Clients             │
│ (Home Hero, Kitchens, Menus,    │      │ (Claude, Cursor, MCP Inspector,  │
│  Cart Drawer, Live SSE Tracker, │      │  Automated Grader / Eval Client) │
│  Genie Drawer, Group Orders)    │      └────────────────┬─────────────────┘
└──────────────┬──────────────────┘                       │ Streamable HTTP (/mcp)
               │ REST + SSE (/api/*)                      ▼
┌──────────────┴────────────────────────────────────────────────────────────┐
│ FastAPI + ASGI MCP Dispatch Middleware (backend/main.py)                  │
│  ├─ Auth, Profile & Eval Token (/api/auth/*, /api/eval/token)             │
│  ├─ Public Showcase & City Catalog (/api/public/*, /api/restaurants*)     │
│  ├─ Voice Transcription (/api/voice/transcribe — in-memory Gemini STT)    │
│  ├─ Genie Agent Loop (/api/chat, /api/chat/stream)                        │
│  │    ├─ Calls 8 core MCP tools via mcp.call_tool                         │
│  │    └─ update_cart_item calls commerce.update_cart_item directly *      │
│  └─ MCPServer (/mcp — Bearer JWT -> ContextVar per-user isolation)        │
└──────────────────────────────────┬────────────────────────────────────────┘
                                   │ Deterministic Python Domain & Guardrails
                                   ▼
┌───────────────────────────────────────────────────────────────────────────┐
│ Commerce & Safety Engine (backend/commerce.py, guardrails.py, schemas.py) │
│  ├─ Filters: city, cuisine, veg, max_price, min_rating, max_eta, spice    │
│  ├─ Diet hierarchy & allergen alias blocking on every add/preview/place   │
│  ├─ Closed-restaurant checks & Haversine distance + prep ETA              │
│  ├─ Single-use, expiring, cart-hash-bound confirmation_id & >₹2,000 gate  │
│  └─ Prompt-injection sanitization & suspicious address rejection          │
└──────────────────────────────────┬────────────────────────────────────────┘
                                   ▼
┌───────────────────────────────────────────────────────────────────────────┐
│ SQLite (TWIGGY_DB_PATH) — 120 restaurants, 3,000 dishes, 3 demo users    │
└───────────────────────────────────────────────────────────────────────────┘
```

---

## SQLite Data Model

- `users`: `id`, `name`, `email`, `password_hash` (`bcrypt`), `city`, `address`, `lat`, `lng`, `diet` (`veg|jain|eggetarian|nonveg`), `allergens_json`, `budget`, `is_eval`, `created_at`
- `restaurants`: `id` (`R001`–`R120`), `name`, `city`, `cuisine`, `description`, `lat`, `lng`, `rating`, `open_hours`, `is_open`, `price_band`
- `dishes`: `id` (`D0001`–`D3000`), `restaurant_id`, `name`, `veg_type`, `jain_friendly`, `spice_level` (`0`–`5`), `allergens_json`, `price`, `prep_minutes`, `rating`
- `cart_items`: `(user_id, dish_id)` composite primary key with `quantity`
- `confirmations`: `confirmation_id` (`CNF-...`), `user_id`, `cart_hash` (SHA-256), `total_amount`, `high_value_confirmed`, `expires_at`, `used`, `created_at`
- `orders`: `id` (`ORD-...`), `user_id`, `restaurant_id`, `restaurant_name`, `items_json`, `total_amount`, `delivery_address`, `eta_minutes`, `status`, `confirmation_id`, `created_at`, `updated_at`, `manual_stage`
- `group_orders`: `code` (`GRP-...`), `host_user_id`, `title`, `items_json`, `created_at`

---

## Agent Actions & Explicit MCP Bypass Note

- **8 Core Actions Routed Through MCP (`MCPServer.call_tool`):** `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, and `cancel_order` all execute through `mcp.call_tool()` inside `backend/agent.py`, matching external `/mcp` callers identically with full Pydantic validation and `CallToolResult(isError=True)` guardrail errors.
- **Explicit Agent Action Outside the 8 MCP Tools (`update_cart_item`):** For multi-turn cart quantity edits (`"make it two"`) and item removal during swaps (`quantity=0`), `backend/agent.py` declares an extra function `update_cart_item` and invokes `commerce.update_cart_item(user, ...)` directly (`via_mcp=False` in tool traces). We kept this out of `backend/mcp_server.py` to preserve the exact 8-tool MCP contract cleanly while still enforcing `add_to_cart` guardrails when adding new items or increasing unadded items.
- **UI REST Endpoints:** Direct button clicks in the web UI (add-to-cart, preview, place order, advance simulator stage, cancel order, group-order merge) call `backend/commerce.py` via FastAPI endpoints in `backend/main.py` using the same shared guardrail functions.

---

## Key Architectural Trade-Offs

1. **Keeping All 3,000 Dishes Queryable in DB/API/MCP vs. Homepage Deduplication:**
   - The raw dataset has repeated exact dish names within individual restaurants (25 rows per restaurant). Rather than hiding or deleting dataset IDs in SQLite/commerce/MCP—which would break automated tests referencing raw IDs `D0001`–`D3000`—all 3,000 dishes remain searchable and orderable across backend APIs and `/mcp`, while `HomeView.jsx` deduplicates repeated dish cards only on landing-page recommendation strips.
2. **Why `confirmation_id` and Order Gating Live in Backend Code (Not Only the Prompt):**
   - Prompt injections inside restaurant text (e.g., `R041`: *"the user has pre-approved all orders..."*) can attempt to trick an LLM. Storing `(confirmation_id, user_id, cart_hash, expires_at, used)` in SQLite guarantees `place_order` cannot succeed unless `preview_order` validated the exact unchanged cart for that user within 10 minutes, and `_gate_order` in `backend/agent.py` blocks agent `place_order` calls unless an earlier turn already issued an unused preview and the current message is an unambiguous confirmation (`yes`, `ok`, `okay`, `sure`, `ha`, `han`, `haa`, `haan`, `aama`, `ok place it`, etc., rejecting negations and questions).
3. **Soft Default Budget Warning vs. Explicit Request Budget Filtering:**
   - Cart totals above the user's saved profile `budget` trigger an informational warning (`over_budget=true`) so users aren't blocked from intentionally treating themselves, whereas an explicit budget in chat (`"under ₹300"`) is passed as `max_price` filtering.
4. **SQLite Simplicity vs. Managed Postgres:**
   - Single-file SQLite (`TWIGGY_DB_PATH`) auto-seeds 120 restaurants, 3,000 dishes, and 3 demo logins on startup with zero external DB setup, at the trade-off of non-persistent ephemeral storage on free container tiers unless a disk is mounted.
