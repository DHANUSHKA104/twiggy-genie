# Twiggy Genie — AI Food Ordering over MCP

An AI-first food ordering platform across 6 Indian cities (**Bengaluru, Mumbai, Delhi, Hyderabad, Pune, Chennai**) built with **FastAPI**, **SQLite**, the official **Python MCP SDK (`mcp` Streamable HTTP)**, **Google Gemini**, and **React 19 + Tailwind CSS**.

---

## Key Capabilities
- **M1 Auth & Profile:** `bcrypt` password hashing + JWT bearer auth; dietary profiles (`veg`, `jain`, `eggetarian`, `nonveg`), allergen restrictions, city/address, and default budget. Complete per-user cart and order isolation.
- **M2 Commerce API:** 120 restaurants and 3,000 dishes seeded with original IDs (`R001`–`R120`, `D0001`–`D3000`). Filters by cuisine, diet, price, spice, rating, and distance-aware ETA (`prep_minutes + Haversine travel_minutes`). Enforces closed-restaurant blocks and simulates order lifecycle (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`).
- **M3 Streamable HTTP MCP Server (`/mcp`):** Authenticated per user via Bearer token, exposing 8 typed tools:
  - `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`
- **M4 Genie Web Agent:** Streaming SSE replies with collapsible live tool-call traces (`G1`), past-order preference memory (`G2`), live SSE order status updates pushed into chat (`G3`), multi-turn edits (*"make it two"*, *"swap for less spicy"*), single clarifying question on ambiguity, and mandatory cart preview before ordering.
- **M5 Code-Level Guardrails (not prompt-only):**
  - Blocks dishes containing user allergens (`peanut`, `tree_nut`, `dairy`, `egg`, `gluten`, `soy`, `shellfish` + aliases) in `add_to_cart` and `place_order`.
  - Enforces diet hierarchy (`jain` ⊂ `veg` ⊂ `eggetarian` ⊂ `nonveg`) in code.
  - Rejects orders for closed restaurants (`is_open = false`).
  - `place_order` strictly requires a valid, unexpired, single-use `confirmation_id` bound to the user and cart hash from `preview_order`.
  - Orders above ₹2,000 require `preview_order(confirm_high_value=True)` after explicit second confirmation before any `confirmation_id` is issued.
  - Sanitizes prompt-injection directives hidden in untrusted merchant descriptions and blocks unsafe address overrides (e.g., `221B Baker Street`).
- **Bonus Features:** English + Hinglish support, time-of-day & weather-aware suggestions, browser Web Speech API voice ordering (speech in & out), and shareable group-order sessions (`/api/group`).

---

## How to Get a Test Token (`POST /api/eval/token`)

Automated tests and MCP clients (Claude Desktop, Cursor, MCP Inspector) can mint a fresh isolated user and Bearer token with one request:

```bash
curl -X POST http://127.0.0.1:8000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 500
  }'
```

Response:
```json
{
  "token": "<JWT_BEARER_TOKEN>",
  "user_id": "U_...",
  "diet": "veg",
  "allergens": ["peanut"],
  "city": "Bengaluru",
  "budget": 500
}
```

Use that token with `/mcp`:
- **Endpoint:** `http://127.0.0.1:8000/mcp` (or `https://<your-live-host>/mcp`)
- **Transport:** Streamable HTTP
- **Header:** `Authorization: Bearer <JWT_BEARER_TOKEN>`

---

## Local Setup

### 1. Backend & MCP Server
```bash
python -m venv .venv
.venv\Scripts\activate      # Windows (or source .venv/bin/activate on Linux/Mac)
pip install -r backend/requirements.txt
copy .env.example .env      # Add your GEMINI_API_KEY
uvicorn backend.main:app --host 0.0.0.0 --port 8000
```

### 2. Frontend (Development)
```bash
cd frontend
npm install
npm run dev
```
For production, build `frontend/dist` (`npm run build`) and FastAPI serves both the SPA and `/api` + `/mcp` from one origin.

### 3. Automated Tests
```bash
pytest -v tests/test_twiggy.py
```

---

## Evals (M6)
Run at least 25 sample intents from `dataset/twiggy_genie_v1/intents.json`:
```bash
python -m evals.run_evals --limit 25
```

> *Pending live `GEMINI_API_KEY` run — will be updated immediately after running `evals/run_evals.py`.*
