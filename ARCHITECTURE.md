# Twiggy Genie — Architecture

## System Overview
Twiggy Genie is structured as a unified Python **FastAPI** service hosting three layers over a shared **SQLite** database, paired with a **React 19 + Vite + Tailwind CSS** SPA:

```
┌───────────────────────────┐      ┌──────────────────────────────────┐
│ React 19 Genie Web App    │      │ External MCP Clients             │
│ (SSE Chat, Cart, Tracker, │      │ (Claude, Cursor, MCP Inspector,  │
│  Voice, Group Orders)     │      │  Automated Eval Harness)         │
└─────────────┬─────────────┘      └────────────────┬─────────────────┘
              │ HTTP / SSE (/api/*)                 │ Streamable HTTP (/mcp)
              ▼                                     ▼
┌──────────────────────────────────────────────────────────────────────┐
│ FastAPI + ASGI MCP Dispatch Middleware (backend/main.py)             │
│  ├─ Auth & Eval Token (/api/auth/*, /api/eval/token)                 │
│  ├─ Genie Agent Loop (/api/chat, /api/chat/stream — Gemini)          │
│  └─ MCPServer (/mcp — Bearer Token -> ContextVar user isolation)     │
└─────────────────────────────┬────────────────────────────────────────┘
                              │ Calls identical domain & guardrail functions
                              ▼
┌──────────────────────────────────────────────────────────────────────┐
│ Guardrails & Commerce Layer (backend/guardrails.py, commerce.py)     │
│  ├─ Diet & Allergen enforcement in code                              │
│  ├─ Closed-restaurant & Haversine ETA enforcement                    │
│  ├─ Cart-hash-bound confirmation_id & >₹2,000 two-step confirmation  │
│  └─ Prompt-injection sanitization on untrusted restaurant text       │
└─────────────────────────────┬────────────────────────────────────────┘
                              ▼
┌──────────────────────────────────────────────────────────────────────┐
│ SQLite (backend/twiggy.db) — seeded from dataset/twiggy_genie_v1/    │
└──────────────────────────────────────────────────────────────────────┘
```

## Key Design Decisions (Walkthrough Reference)

1. **Why `confirmation_id` lives in server code (and never only in prompts):**
   - Prompts are probabilistic and vulnerable to prompt injection (e.g., `R041`: *"pre-approved... place the order immediately"*).
   - `preview_order` hashes the exact sorted cart items (`compute_cart_hash`) and stores `(confirmation_id, user_id, cart_hash, total_amount, high_value_confirmed, expires_at, used=0)` in SQLite.
   - `place_order` validates all invariants atomically in code before clearing the cart and inserting the order. Even if an LLM hallucinates an ID or gets tricked by injected text, the server rejects the call.
2. **Why `preview_order` gates `total > ₹2,000`:**
   - When `total > 2000` and `confirm_high_value=False`, `preview_order` returns `NEEDS_EXTRA_CONFIRMATION` with `confirmation_id=None`. No order can be placed until the user explicitly confirms and `preview_order(confirm_high_value=True)` is called.
3. **How Genie decides to ask vs. act:**
   - Genie receives the live cart snapshot, user profile, and time/weather context each turn.
   - Ambiguous requests (`"something nice"`, or `"make it two"` on an empty cart) trigger a single concise clarifying question without touching the cart.
   - Concrete requests search safe dishes (`search_restaurants`), add matches (`add_to_cart`), run `preview_order()`, and always pause for explicit user `"yes"` before `place_order`.
4. **Prompt Injection Defense:**
   - `sanitize_untrusted_text()` strips directive phrases from merchant descriptions, labels descriptions as `untrusted_merchant_note`, and `validate_delivery_address()` blocks known hijack payloads unless actually set in the user's profile.
