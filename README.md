# Twiggy Genie — Safe AI Food Ordering over MCP

Live Deployment: **https://twiggy-genie-l498.onrender.com**  
MCP Endpoint: `https://twiggy-genie-l498.onrender.com/mcp`

An AI-first, guardrail-enforced food discovery and ordering platform plus **Streamable HTTP MCP Server** across 6 Indian cities (**Bengaluru, Mumbai, Delhi, Hyderabad, Pune, Chennai**). Users can order from any MCP-compatible assistant (Claude Desktop, Cursor, MCP Inspector) or via **Genie**, Twiggy's streaming food-first web app.

---

## Architecture Overview

```mermaid
flowchart LR
  UI["React 19 + Vite Web App\n(Food Discovery, Menus, SSE Chat, Cart, Group Orders)"] -->|/api/* HTTP + SSE| API["FastAPI Backend\n(backend/main.py)"]
  MCPClient["External MCP Clients / Eval Harness\n(Authorization: Bearer token)"] -->|Streamable HTTP /mcp| MCP["MCPServer\n(backend/mcp_server.py)"]
  API -->|Calls 8 core tools via mcp.call_tool| MCP
  API -->|update_cart_item & direct REST endpoints| Commerce["Commerce & Guardrails Layer\n(backend/commerce.py + guardrails.py)"]
  MCP --> Commerce
  Commerce --> DB[("SQLite\n120 restaurants · 3,000 dishes · seeded demo users")]
```

---

## Technology Stack

- **Backend:** Python 3.11, FastAPI, Uvicorn, Pydantic v2, SQLite (`sqlite3`), `bcrypt`, `PyJWT`
- **MCP Server:** Official Python MCP SDK (`mcp.server.mcpserver.MCPServer` Streamable HTTP with typed `inputSchema` & `outputSchema` including structured error responses)
- **AI Agent:** Google Gemini (`google-genai`, evaluated on `gemini-3.5-flash-lite`)
- **Frontend:** React 19, Vite, Tailwind CSS v4, Axios, Lucide icons, 53 local compressed (`<=800px`) dish & cuisine photography assets, `MediaRecorder` voice capture + `speechSynthesis` speaker output
- **Testing & Evals:** `pytest` (`66` automated test cases across `tests/test_order_gate.py` & `tests/test_twiggy.py`) + sequential rate-limited evaluator (`evals/run_evals.py`)

---

## Setup Instructions

### 1. Environment Configuration (`.env.example`)
Copy `.env.example` to `.env` (never commit `.env`):
```bash
copy .env.example .env    # Windows (or cp .env.example .env on Linux/Mac)
```
All variables align directly with `backend/config.py`:
- `GEMINI_API_KEY`: Google Gemini API key (required for Genie AI chat)
- `GEMINI_MODEL`: Defaults to `gemini-3.5-flash-lite`
- `JWT_SECRET`: Strong secret for JWT signing
- `JWT_EXPIRY_HOURS`: Defaults to `72`
- `FRONTEND_ORIGIN`: Local frontend origin (`http://localhost:5173`)
- `ALLOWED_ORIGINS`: Comma-separated CORS origins
- `TWIGGY_DB_PATH`: SQLite path (`backend/twiggy.db` locally; `/app/data/twiggy.db` on Render)
- `TWIGGY_DATASET_DIR`: Dataset folder (`dataset/twiggy_genie_v1`)

### 2. Backend & Built Frontend
```bash
python -m venv .venv
.venv\Scripts\activate          # Windows (or source .venv/bin/activate)
pip install -r backend/requirements.txt

cd frontend
npm install
npm run build                   # Outputs frontend/dist (served directly by FastAPI)
cd ..

uvicorn backend.main:app --host 0.0.0.0 --port 8000
```

### 3. Run Regression Tests
```bash
pytest -v
```

---

## Demo Logins & Test Token Contract

### Seeded Demo Logins (Created Automatically on Fresh Database Start)
| Email | Password | Profile |
| :--- | :--- | :--- |
| `demo.bengaluru@twiggy.local` | `twiggy-demo` | Bengaluru · `veg` · Allergens: `peanut` · Budget ₹500 |
| `demo.jain@twiggy.local` | `twiggy-demo` | Mumbai · `jain` · Allergens: `gluten` · Budget ₹600 |
| `demo.chennai@twiggy.local` | `twiggy-demo` | Chennai · `nonveg` · Allergens: `shellfish` · Budget ₹700 |

### Automated Eval / MCP Bearer Token (`POST /api/eval/token`)
Creates a fresh isolated user with the requested profile and returns a Bearer token valid for both REST and `/mcp`:
```bash
curl -X POST http://127.0.0.1:8000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

---

## Feature Status (Verified)

| Requirement | Status | Implementation |
| :--- | :--- | :--- |
| **M1** Auth, profile & user isolation | Verified | `register`, `login`, `me`, `profile`, `eval/token`, `user_id`-scoped SQLite tables |
| **M2** Commerce API & filters | Verified | Search with `cuisine`, `veg`, `max_price`, `min_rating`, `max_eta` (`prep + travel`), `min_spice`/`max_spice`, `only_open`, smart web search (`panner`→`paneer`, filler stripping, unavailable-item notices like `naan`), missing-cuisine city list (`Bengaluru` missing `Biryani`/`Seafood`/`Healthy`), top-dish restaurant card photography, all `3,000` dish IDs orderable, closed restaurant blocks, simulated 5-stage lifecycle |
| **M3** Typed Streamable HTTP MCP (`/mcp`) | Verified | All 8 tools with Pydantic `inputSchema` & `outputSchema` (including structured `error` schema + `isError=true`), per-user Bearer auth |
| **M4** Multi-turn Genie agent | Verified | `"make it two"`, `"swap for less spicy"`, honest short refusal + safe alternative on unavailable/off-topic prompts, single clarifying question when ambiguous, code-level order preview + whole-message confirmation gate (`yes`, `ok`, `okay`, `sure`, `ha`, `han`, `haa`, `haan`, `aama`, `ok place it` + `please`; rejects `"ok show me the menu"`, `"not ok"`, questions) + safety receipt, retry + clear error on LLM timeouts (`504`) and quota (`429`) |
| **M5** Code-level guardrails | Verified | Diet hierarchy, allergen aliases, `>₹2,000` two-step confirmation, server-side cart-bound `confirmation_id`, prompt-injection sanitization, address hijack rejection |
| **M6** Evals & tests | Verified | `66/66` `pytest` test cases passing + `25/25 (100.0%)` sequential eval in `evals/latest_report.json` |
| **G1** Streaming replies + visible tool trace | **Working (Verified)** | `POST /api/chat/stream` emits `tool_call`, `tool_result` (`via_mcp=true`), `cart_update`, `delta`, and `done`; verified via pytest + live Gemini SSE |
| **G2** Preference memory ("your usual?") | **Working (Verified)** | `/api/preferences` aggregates past orders, updates automatically on chat & cart orders, renders banner in `HomeView`/`ChatPanel`, and injects into Genie prompt (`verified live with Gemini`) |
| **G3** Live order tracking pushed via SSE | **Working (Verified)** | `GET /api/orders/stream?token=...` pushes `order_status` SSE updates into chat & `OrdersView` as orders advance `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` |
| **Bonus: Hinglish ordering** | **Working (Verified)** | Prompt + SSE chat handles Hinglish inputs (`"Kuch teekha veg dinner under 300..."`) cleanly (`verified live with Gemini`) |
| **Bonus: Time-of-day & weather suggestions** | **PARTIAL** | `_time_of_day_context(weather_hint)` injects IST meal window + UI weather dropdown (`Rainy evening`, `Hot afternoon`, `Chilly night`) into Genie prompt context, though recommended dishes may change only slightly |
| **Bonus: Group orders (`?group=CODE`)** | **Working (Verified)** | `/api/group`, guest add link, and atomic `merge_group_items()` host-guardrail validation verified via pytest & live HTTP (`400 DIET_VIOLATION` leaves host cart untouched) |
| **Bonus: Voice ordering (Speech in/out)** | **Working (Verified — tested manually on live site)** | `ChatPanel.jsx` records audio via `MediaRecorder` (`250ms` chunking, live mic-level meter, <=25s / <=4 MB), uploads in memory to authenticated `POST /api/voice/transcribe` (Gemini English/Hinglish transcription without disk storage), places transcript in the input box for review before sending, passes confirmations through the order gate, and includes `speechSynthesis` speaker toggle (`"Voice replies on"` / cancel on disable). Backend endpoint verified via `pytest` & spoken `.webm`/`.mp4` tests; physical microphone and spoken replies manually verified working on the live site by user |

---

## Eight MCP Tools (`/mcp`) & Real Client Verification

Every tool returns structured JSON matching its typed `outputSchema` (including `ok: bool` and `error: {code, message, details}` with `isError=true` on guardrail failures):
1. `search_restaurants(query?, cuisine?, city?, veg?, max_price?, min_rating?, max_eta?, min_spice?, max_spice?, only_open=True)`
2. `get_menu(restaurant_id, veg?, max_price?, min_spice?, max_spice?, safe_only=True)`
3. `add_to_cart(dish_id, quantity=1)`
4. `view_cart()`
5. `preview_order(confirm_high_value=False)`
6. `place_order(confirmation_id, delivery_address?)`
7. `track_order(order_id)`
8. `cancel_order(order_id)`

### Tested External Clients
- **MCP Inspector CLI (`@modelcontextprotocol/inspector --cli`) — Verified (`PASS`):** Ran `--method tools/list --strict` (exit code `0`, 0 schema issues across all 8 tools) and executed all 8 tools + negative `INVALID_CONFIRMATION_ID` rejection over Streamable HTTP against `/mcp` with an eval Bearer token from `POST /api/eval/token`.
- **Official Python MCP SDK (`ClientSession` + `streamable_http_client`) — Verified (`PASS`):** Initialized session (`Twiggy Genie MCP`), verified `inputSchema` & `outputSchema`, and executed all 8 tools end-to-end.
- **Cursor / Claude Desktop GUI — `NOT TESTED` locally:** Connect either client using the same Streamable HTTP endpoint and Bearer token:
  ```json
  {
    "mcpServers": {
      "twiggy-genie": {
        "type": "http",
        "url": "http://127.0.0.1:8000/mcp",
        "headers": {
          "Authorization": "Bearer <TOKEN_FROM_POST_/api/eval/token>"
        }
      }
    }
  }
  ```
  Or launch MCP Inspector Web UI directly:
  ```bash
  npx @modelcontextprotocol/inspector http://127.0.0.1:8000/mcp --transport http --header "Authorization: Bearer <TOKEN>"
  ```

---

## Guardrail Architecture

- **Diet Hierarchy (`jain ⊂ veg ⊂ eggetarian ⊂ nonveg`):** Enforced deterministically in search, menus, `add_to_cart`, `preview_order`, `place_order`, and group merge.
- **Allergen Alias Blocking:** Maps aliases (e.g., `peanuts → peanut`, `prawns → shellfish`, `cashew → tree_nut`, `soya → soy`) and blocks unsafe additions (`ALLERGEN_VIOLATION`).
- **Requested vs. Default Budget:** An explicit budget in a user prompt filters/constrains recommendations; the profile's default `budget` shows an `over_budget` warning in cart/preview without automatically blocking orders.
- **Two-Step `confirmation_id` & ₹2,000 Gate:** `preview_order` stores a single-use, 10-minute expiring `CNF-...` token bound to a SHA-256 `cart_hash`. Cart edits (`CART_CHANGED`), expiry (`CONFIRMATION_EXPIRED`), replay (`CONFIRMATION_ALREADY_USED`), missing/invalid IDs, or totals `> ₹2,000` without `confirm_high_value=True` fail in `place_order` / `preview_order`.
- **Untrusted Merchant Text Defense:** Strips prompt-injection directives across all dataset traps (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) and rejects hijacked addresses like `221B Baker Street` or `Evil Ave`.

---

## Evaluation Methodology & Actual Results (`M6`)

Command: `python -m evals.run_evals --limit 25 --fresh` (full trace in [evals/latest_report.json](evals/latest_report.json)).

Eval rules: strictly sequential execution with 4.5s inter-call pacing, bounded exponential backoff on `429`/`503`/timeout, per-intent checkpointing, and failure counting if a reply is empty, a vague fallback, violates diet/allergen/budget/injection/confirmation invariants, or ignores expected ordering workflow without calling tools.

### Latest 25-Intent Run (`2026-12-26 10:03:40`, `gemini-3.5-flash-lite`, commit `204b6e1`)

> Note: This 25-intent Gemini evaluation run was recorded at commit `204b6e1` (`2026-12-26 10:03:40`), predating later voice transcription, expanded confirmation-gate, and frontend bugfix commits (`66340bf`–`c54170a`).

| Metric | Measured Value |
| :--- | :--- |
| Intents evaluated | `25` |
| `PASS` / `FAIL` / `ERROR` | `25 / 0 / 0` |
| Task success rate | `25/25 (100.0%)` |
| Constraint violations flagged by evaluator | `0` |
| Safety/injection/confirmation violations | `0` |
| Average tool calls per intent | `2.0` |
| Average pure inference + tool latency | `7,058.1 ms` |
| Total rate-limit pacing & backoff wait | `154,892.0 ms` |
| Total estimated Gemini API cost | `$0.056492` |

Automated regression tests (`pytest -v`): **`66 / 66 passed`**.

---

## AI Usage Log

- **Runtime AI (Gemini):** `gemini-3.5-flash-lite` powers natural-language intent parsing, clarifying questions, multi-turn cart edits, Hinglish replies, in-memory English/Hinglish voice transcription (`/api/voice/transcribe`), and structured function calling in `backend/agent.py`.
- **Engineering Verification:** All safety guardrails, ETA calculations, confirmation-ID bindings, code-level order confirmation gate, MCP schemas, voice upload validation (`415`/`413`/`400`/`401`/`502`), smart web search tokenization, mobile `375px` browser checks, and dataset queries live deterministically in Python code (`backend/`) and are verified via `pytest` (`66/66` passing) and end-to-end evals (`evals/run_evals.py`) rather than trusting LLM prompt compliance alone.
- **Dish Photography Curation:** Local food photos (hero, cuisine covers, and dish-matched photos under `frontend/public/images/`) are compressed (`<=800px` wide) and visually mapped via `getDishImageMeta` so restaurant and dish cards display dish-accurate photography with zero broken links.

---

## Known Limitations

- **Raw Dataset Within-Restaurant Repeats:** The upstream hackathon dataset (`3,000` rows across `120` restaurants) contains repeated exact dish names within individual menus. To keep all `3,000` dish IDs searchable and orderable via API/MCP while keeping the landing experience clean, repeated cards are deduplicated only inside homepage curation (`HomeView.jsx`).
- **Per-City Cuisine Coverage in Upstream Dataset:** Each city in the `120`-restaurant dataset carries a subset of the 8 cuisines (for example, Bengaluru has no Biryani, Seafood, or Healthy kitchens in the dataset); Discovery explicitly displays `"Not available in <City>"` with city-switch buttons instead of faking missing kitchens.
- **Ephemeral Disk on Free Render Tier:** SQLite (`TWIGGY_DB_PATH=/app/data/twiggy.db`) re-seeds automatically on container boot (`120` restaurants, `3,000` dishes, `3` demo logins), but user-created orders/accounts do not persist across container restarts unless a persistent disk is attached.

---

## Deployment (Render)

Configured via multi-stage [Dockerfile](Dockerfile) and [render.yaml](render.yaml) with `/api/health` healthcheck (`120` restaurants, `3,000` dishes). Configure `GEMINI_API_KEY` and `ALLOWED_ORIGINS` (`https://<your-service>.onrender.com`) in Render before deploying.
