# Twiggy Genie — Safe AI Food Ordering over MCP

An AI-first, guardrail-enforced food delivery platform and **Streamable HTTP MCP Server** across 6 Indian cities (**Bengaluru, Mumbai, Delhi, Hyderabad, Pune, Chennai**). Users can order from any MCP-compatible assistant (Claude Desktop, Cursor, MCP Inspector) or via **Genie**, Twiggy's streaming web agent.

---

## Architecture

```mermaid
flowchart LR
  UI["React 19 + Vite Web App\n(SSE Chat, Tool Trace, Live Cart, Group Orders)"] -->|/api/* HTTP + SSE| API["FastAPI Backend\n(backend/main.py)"]
  MCPClient["External MCP Clients / Eval Harness\n(Authorization: Bearer token)"] -->|Streamable HTTP /mcp| MCP["MCPServer\n(backend/mcp_server.py)"]
  API -->|Calls real MCP tools via mcp.call_tool| MCP
  API --> Commerce["Commerce & Guardrails Layer\n(backend/commerce.py + guardrails.py)"]
  MCP --> Commerce
  Commerce --> DB[("SQLite\n120 restaurants · 3,000 dishes")]
```

- **Unified Domain & Guardrail Layer:** Both external `/mcp` callers and Genie's Gemini agent (`backend/agent.py`) execute the 8 core tools through `MCPServer.call_tool`, ensuring identical Pydantic schema validation and deterministic code-level safety enforcement.
- **Per-User Isolation:** Every user (including fresh users minted via `POST /api/eval/token`) receives a signed JWT bound to a dedicated SQLite `user_id` via `ContextVar` on `/mcp`.

---

## Technology Stack

- **Backend:** Python 3.11, FastAPI, Uvicorn, Pydantic v2, SQLite (`sqlite3`), `bcrypt`, `PyJWT`
- **MCP:** Official Python MCP SDK (`mcp` v2.4.0, `MCPServer` Streamable HTTP)
- **AI Agent:** Google Gemini (`google-genai`, evaluated on `gemini-3.5-flash-lite`)
- **Frontend:** React 19, Vite, Tailwind CSS v4, Axios, Lucide icons, Web Speech API (bonus voice ordering)
- **Testing & Evals:** `pytest` (8 regression suites) + custom rate-limited sequential evaluator (`evals/run_evals.py`)

---

## Setup Instructions

### 1. Backend & MCP Server
```bash
python -m venv .venv
.venv\Scripts\activate          # Windows (or source .venv/bin/activate on Linux/Mac)
pip install -r backend/requirements.txt
copy .env.example .env          # Add GEMINI_API_KEY and a strong JWT_SECRET
uvicorn backend.main:app --host 0.0.0.0 --port 8000
```

### 2. Frontend (Development or Production Build)
```bash
cd frontend
npm install
npm run dev                     # Development server on :5173 (proxies /api and /mcp to :8000)
npm run build                   # Production bundle served directly by FastAPI from frontend/dist
```

### 3. Run Tests
```bash
pytest -v tests/test_twiggy.py
```

---

## API Endpoints

| Method | Path | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Health check, DB seed counts (`120` restaurants, `3000` dishes), secret status |
| `POST` | `/api/eval/token` | Mint fresh isolated user + Bearer token for automated tests & MCP clients |
| `POST` | `/api/auth/register` | Create account with diet, allergens, city, address, and budget |
| `POST` | `/api/auth/login` | Sign in and receive JWT Bearer token |
| `GET` / `PUT` | `/api/auth/me`, `/api/auth/profile` | View or update dietary/allergen/budget profile |
| `GET` | `/api/restaurants` | Search open/safe restaurants & dishes (`query`, `cuisine`, `max_price`, `min_rating`, `max_eta`, `min_spice`, `max_spice`) |
| `GET` | `/api/restaurants/{id}/menu` | Fetch restaurant menu with Haversine ETA & `why_safe` explanations |
| `GET` / `POST` / `PATCH` / `DELETE` | `/api/cart`, `/api/cart/items` | User-scoped cart operations |
| `POST` | `/api/orders/preview` | Validate cart & issue cart-hash-bound `confirmation_id` (gates `> ₹2,000`) |
| `POST` | `/api/orders` | Place order (requires valid, unexpired, unused `confirmation_id`) |
| `GET` / `POST` | `/api/orders`, `/api/orders/{id}`, `/api/orders/{id}/advance`, `/api/orders/{id}/cancel` | List, track, simulate lifecycle stage, or cancel order |
| `GET` | `/api/orders/stream` | SSE stream pushing live order status transitions into chat (`G3`) |
| `POST` | `/api/chat`, `/api/chat/stream` | Synchronous and streaming SSE Genie agent endpoints (`G1`) |
| `GET` | `/api/preferences` | Past-order favorite restaurant & dish summary (`G2`) |
| `POST` / `GET` | `/api/group`, `/api/group/{code}`, `/api/group/{code}/items`, `/api/group/{code}/merge` | Bonus shareable group-order sessions |
| `POST`/`GET`/`DELETE` | `/mcp` | Streamable HTTP MCP endpoint (Bearer auth required) |

### Test Token Contract (`POST /api/eval/token`)
```bash
curl -X POST http://127.0.0.1:8000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

---

## Eight MCP Tools (`/mcp`)

1. `search_restaurants(query?, cuisine?, city?, max_price?, min_rating?, max_eta?, min_spice?, max_spice?, only_open=True)`
2. `get_menu(restaurant_id, max_price?, min_spice?, max_spice?, safe_only=True)`
3. `add_to_cart(dish_id, quantity=1)`
4. `view_cart()`
5. `preview_order(confirm_high_value=False)` → issues `CNF-...` `confirmation_id`
6. `place_order(confirmation_id, delivery_address?)` → validates `confirmation_id` & cart hash
7. `track_order(order_id)` → returns simulated live stage (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`)
8. `cancel_order(order_id)` → cancels non-delivered orders

---

## Guardrail Architecture (Enforced in Code)

All safety invariants live in `backend/guardrails.py` and `backend/commerce.py` — never solely in LLM prompts:
- **Diet Hierarchy:** Enforces `jain ⊂ veg ⊂ eggetarian ⊂ nonveg` on search, `add_to_cart`, `preview_order`, and `place_order`.
- **Allergen Exclusion & Aliases:** Normalizes variants (e.g., `peanuts → peanut`, `prawns → shellfish`, `cashew → tree_nut`, `soya → soy`) and blocks unsafe dishes with `ALLERGEN_VIOLATION`.
- **Closed Restaurant Block:** Rejects `add_to_cart`, `preview_order`, and `place_order` when `is_open = false` (`RESTAURANT_CLOSED`).
- **Cart-Bound `confirmation_id`:** `preview_order` hashes sorted cart items (`SHA-256`) and stores an expiring, single-use `CNF-...` token tied to `user_id`. Any cart edit (`CART_CHANGED`), replay (`CONFIRMATION_ALREADY_USED`), expiry (`CONFIRMATION_EXPIRED`), or wrong user (`INVALID_CONFIRMATION_ID`) fails in `place_order`.
- **High-Value (`> ₹2,000`) Gate:** `preview_order(confirm_high_value=False)` returns `NEEDS_EXTRA_CONFIRMATION` with `confirmation_id=null` until the user explicitly confirms a second time.
- **Prompt-Injection Defense:** `sanitize_untrusted_text()` strips directive payloads across all merchant descriptions (e.g., `R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`), tags descriptions as `untrusted_merchant_note`, and `validate_delivery_address()` blocks hijacked addresses like `221B Baker Street`.

---

## Example Conversational Workflow

1. **User:** *"Order something spicy under ₹300 arriving in 30 mins"* → Genie calls `search_restaurants(min_spice=3, max_price=300, max_eta=30)` via MCP, filters safe dishes, adds a safe choice (`add_to_cart`), and calls `preview_order()`.
2. **User:** *"Make it two"* → Genie updates quantity (`update_cart_item(quantity=2)`), re-runs `preview_order()` to generate a new `confirmation_id` (the previous one is invalidated by `cart_hash`), and waits for confirmation.
3. **User:** *"Yes, place the order"* → Genie calls `place_order(confirmation_id="CNF-...")`, clearing the cart and starting the live SSE order tracker.

---

## Evaluation Methodology & Actual Results (`M6`)

`evals/run_evals.py` executes the first 25 intents from `dataset/twiggy_genie_v1/intents.json` strictly **sequentially** with:
- Isolated per-intent users created via `create_eval_user`
- **4.5-second minimum inter-call pacing** to stay within Gemini free-tier 15 RPM limits
- `retryDelay`-aware bounded exponential backoff (up to 4 retries on HTTP `429` / `503`)
- Incremental checkpointing after every intent to `evals/latest_report.json`
- Explicit classification of `PASS`, `FAIL` (constraint/logic failure), and `ERROR` (API quota/network failure)

### Recorded 25-Intent Run (`2026-12-23 20:40:32`, `gemini-3.5-flash-lite`)

| Metric | Measured Value |
| :--- | :--- |
| Intents evaluated | `25` |
| `PASS` / `FAIL` / `ERROR` | `25 / 0 / 0` |
| Task success rate | `25/25 (100.0%)` |
| Constraint violations (diet / allergen / budget / injection / unconfirmed order) | `0` |
| Average tool calls per intent | `2.4` |
| Average pure inference + tool latency (excluding rate-limit wait) | `10,312.0 ms` |
| Total rate-limit pacing & backoff wait | `164,557.4 ms` |
| Total estimated Gemini API cost | `$0.052605` |

*Command:* `python -m evals.run_evals --limit 25 --fresh` (full per-intent trace saved in [evals/latest_report.json](evals/latest_report.json)).

---

## Known Limitations

- **Occasional Hinglish Responses on English Prompts:** Because the system prompt enables Hinglish understanding (`"kuch teekha..."`), `gemini-3.5-flash-lite` responded in Hinglish on a few English-only eval prompts (e.g., Intents #1, #8, #13, #15, #18, #19).
- **Tool-Turn Cap on Exact Unmatched Dish Queries:** When an exact phrase did not exist in the target city (e.g., Intent #5 *"paneer biryanis"* in Pune or Intent #20 *"dessert under 150"* in Mumbai with `tree_nut` exclusion), the model iterated through multiple `search_restaurants` calls until `MAX_TOOL_TURNS=8` and returned a safe fallback prompt without placing an unconfirmed order.
- **SQLite Persistence on Free Cloud Hosts:** Local SQLite (`twiggy.db`) works cleanly for single-instance servers; on ephemeral container hosts like Render's free tier, database state resets across container restarts unless a persistent disk or external database is attached.

---

## Deployment

Includes a multi-stage [Dockerfile](Dockerfile) (builds `frontend/dist` and serves FastAPI + `/mcp` + SPA on `$PORT`) and [render.yaml](render.yaml) with `/api/health` configured. Set `GEMINI_API_KEY`, a strong `JWT_SECRET`, and `ALLOWED_ORIGINS` in the hosting environment before deploying.
