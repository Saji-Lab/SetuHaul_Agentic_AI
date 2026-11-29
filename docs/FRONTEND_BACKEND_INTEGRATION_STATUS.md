# SetuHaul — Frontend/Backend Integration Status

> Snapshot of the **actual** state of this repository (branch `feature/ux-backend-integration`, uncommitted working tree), derived from reading source and running the existing unit tests. No secrets, tokens or `.env` values appear here.
>
> **Status legend**
> - ✅ **Implemented & tested** — covered by automated tests that were run for this document.
> - 🟡 **Implemented, not end-to-end tested** — code exists on both sides (or the backend side) but no browser→Cognito→API→DB→agent run has been evidenced.
> - 🎭 **Mocked/simulated** — runs on in-browser mock data; nothing reaches the backend.
> - ⛔ **Pending/blocked**

---

## 1. Architecture overview and request flow

```
Browser (Next.js 16 app, React, TS, Tailwind)
 ├─ Operations / Carrier / Analytics / Driver (non-chat) pages
 │     └─ services/mocks/*  +  shared in-tab domain store (sessionStorage)      🎭 no network
 └─ Driver → AI Assistant (chat) page — only live integration
       ├─ 1. POST https://cognito-idp.<region>.amazonaws.com/  (InitiateAuth, USER_AUTH -> PASSWORD challenge)
       │        → Cognito ACCESS token kept in sessionStorage (`setuhaul.cognito-access.v1`)
       └─ 2. fetch("/backend-api/…", Authorization: Bearer <access token>)
                 │  Next.js rewrite  /backend-api/:path*  →  ${NEXT_PUBLIC_API_BASE_URL}/:path*
                 ▼
            FastAPI (app.py, http://127.0.0.1:8000, no CORS — hence the rewrite)
              • security/cognito.py   verify JWT (JWKS, issuer, token_use=access, client_id)
              • security/dependencies.py   cognito `sub` → `app_users` row → role + driver_id
              • require_roles("DRIVER") → repositories/chat_repository.py (SQLite)
              • on message POST: agents/driver_exception_agent.py  (LangChain, **in-process**)
                     └─ agents/model_router.py → OpenRouter: DeepSeek primary, Claude fallback
              ▼
            SQLite  database/setuhaul_freight_operations.db
```

Key facts:
- The Driver Exception agent currently runs **inside the FastAPI process** (`run_driver_exception_agent` called from `send_driver_chat_message`, `app.py`). **There is no code path from the backend to AgentCore Runtime** (`grep` finds no `invoke_agent_runtime`/AgentCore client call in `app.py` or `agents/`). The `SetuHaulAgentCore/` project is a separate deployable that has not been wired in (see §9).
- If the agent call fails, the driver message is still persisted and the API returns `agent_status: "unavailable"` (never a fabricated reply).
- Deterministic agents (ETA, scheduling, approvals, etc.) are plain Python services and stay outside AgentCore, as intended.

## 2. Current frontend authentication flow

There are **two independent mechanisms** (see §4):

| | Demo session login | Cognito login (chat only) |
|---|---|---|
| Where | `/driver/login` → `components/driver/login-form.tsx` | Inline form inside `components/driver/live-chat-view.tsx` |
| Credentials | Hard-coded demo Driver ID + any password ≥ 4 chars; no network call | Real Cognito username/password |
| Implementation | `lib/driver-session.ts` → `driverSession.signIn()` sets a flag in sessionStorage | `lib/api/cognito-auth.ts` → `InitiateAuth` (`USER_PASSWORD_AUTH`) |
| Stored | signed-in flag + mock state (`setuhaul.driver-session.v2`) | **Access token only**, tab-scoped sessionStorage, with expiry (30 s skew) |
| Gates | `DriverShell`: redirects to `/driver/login` if flag unset | Chat component only |

Notes:
- ID/refresh tokens are **not** stored; there is **no refresh-token flow** — when the access token expires (default ~1 h) the user is silently signed out of chat and must re-enter credentials.
- MFA / other challenges are explicitly unsupported (`ChallengeName` → error message).
- `apiFetch` (`lib/api/client.ts`) attaches `Authorization: Bearer`; any 401 clears the token (`signOut()`).
- Operations and Carrier portals have **no authentication at all** on the frontend.
- Status: 🟡 implemented; **no evidence of an executed live login in this review.**

## 3. Current chat authentication flow

1. `driver/(app)/chat/page.tsx` (server) loads mock bootstrap data, renders `DriverChatSwitch`.
2. `DriverChatSwitch`: if `NEXT_PUBLIC_API_BASE_URL`, `NEXT_PUBLIC_COGNITO_REGION` and `NEXT_PUBLIC_COGNITO_APP_CLIENT_ID` are all set → `LiveDriverChat`; otherwise → the simulated `DriverChat` (mock engine). Note this is evaluated in the client component, so env vars are inlined at build/dev-server start — **restart `next dev` after changing `.env.local`**.
3. `LiveDriverChat` has phases `checking → signed-out | loading → ready | error`. Without a valid token it shows a Cognito sign-in form.
4. After sign-in: `GET /driver/chat/shipments` → pick a shipment → `POST /driver/chat/shipments/{id}/conversation` → `GET …/conversations/{thread}/messages` → `POST …/messages` (`message_text` + client-generated `external_message_id` for idempotent retries).
5. Backend per request: verify JWT → look up `app_users` by `sub` → require `ACTIVE` + role `DRIVER` → use **server-side** `driver_id` (never from the client) for all chat queries.

## 4. Why two separate login experiences currently appear

The frontend was built first as a fully simulated demo, with its own mock login at `/driver/login` that guards every `/driver/*` page via `DriverShell`. Live chat was then added as a *self-contained* island (`live-chat-view.tsx`) with its own Cognito form, deliberately leaving the demo session untouched ("otherwise the existing simulated demo, unchanged").

Result: a driver first passes the **demo** login (fake ID `DRV…`/any password), then on the AI Assistant page is asked to sign in **again** with real Cognito credentials. The two sessions are unrelated — the demo "driver" shown in the UI is not the Cognito identity that the backend authorizes.

Recommended resolution (not implemented): make `/driver/login` call `signIn()` from `cognito-auth.ts`, make `DriverShell` gate on `getAccessToken()`, remove the inline form from chat, and (later) source profile/shipments from the API.

## 5. Frontend pages still using mock data

Everything except the live chat. All `services/*.ts` entry points resolve to `services/mocks/*` (e.g. `driverService = mockDriverService`), and `lib/live-shipments.ts` / `use-live-data.ts` merely overlay a browser-side shared store on mock seeds. `apiFetch`/`driverChatApi` are referenced **only** by `live-chat-view.tsx`.

| Area | Routes | Status |
|---|---|---|
| Driver login | `/driver/login` | 🎭 |
| Driver dashboard, shipments, shipment detail, exceptions (incl. exception report + ETA update forms) | `/driver/dashboard`, `/driver/shipments[/id]`, `/driver/exceptions` | 🎭 |
| Driver chat (when Cognito env vars absent) | `/driver/chat` | 🎭 |
| Driver chat (env vars present) | `/driver/chat` | 🟡 live |
| Operations | `/operations/dashboard`, `shipments[/id]`, `shipments/inbound`, `exceptions[/id]`, `approvals[/id]`, `appointments`, `facilities[/docks]`, `fleet/scheduling`, `fleet-scheduling`, `agents[/id]`, `agent-tasks/[id]` | 🎭 |
| Analytics | `/operations/analytics` | 🎭 |
| Carrier | `/carrier/dashboard`, `shipments`, `drivers` | 🎭 |

Consequence: a driver exception reported through the **demo** form creates records only in the browser's sessionStorage; Operations sees them only in that same tab, not via the backend.

## 6. Backend APIs available and integration status

Verified from `@app.get/post` decorators in `app.py`. "Frontend" = a frontend caller exists. Auth/roles read from `Depends(...)`.

| Endpoint | Auth / role | Frontend | Automated tests (run for this doc) | Status |
|---|---|---|---|---|
| `GET /health` | none | — | — | 🟡 |
| `GET /driver/chat/shipments` | Bearer, DRIVER | `driverChatApi.listShipments` | `test_chat_api.py` ✅ (mocked services) | 🟡 not E2E |
| `POST /driver/chat/shipments/{id}/conversation` | DRIVER | `openConversation` | `test_chat_api.py` ✅ | 🟡 |
| `GET /driver/chat/conversations/{thread}/messages` | DRIVER | `getMessages` | `test_chat_api.py` ✅ | 🟡 |
| `POST /driver/chat/conversations/{thread}/messages` | DRIVER; saves msg, runs agent, saves reply, idempotent | `sendMessage` | `test_chat_api.py` ✅ | 🟡 (agent+LLM path never exercised E2E here) |
| `GET /shipments/{id}` | shipment access | none | `test_resource_authorization.py` ✅ | not integrated |
| `GET /shipments/{id}/exceptions`, `GET /shipments/{id}/eta-history` | shipment access | none | auth tests ✅ | not integrated |
| `POST /shipments/{id}/eta` | driver_action access | none (demo ETA form is mock) | `test_eta_api.py` | not integrated |
| `POST /exceptions`, `GET /exceptions/{id}` | DRIVER/COORDINATOR/ADMIN | none (demo exception form is mock) | auth tests ✅ | not integrated |
| `GET /operations/facilities/{id}`, `GET /operations/shipments/{id}` | facility/shipment access | none | auth tests ✅ | not integrated |
| `POST /scheduling/recommendations`, `POST /appointments/requests` | COORDINATOR/ADMIN | none | service tests | not integrated |
| `GET /approvals`, `GET /approvals/{id}`, `POST /approvals/{id}/review`, `POST /approvals/{id}/execute` | COORDINATOR/ADMIN (+ approval access) | none | `test_approval_api.py` ✅ | not integrated |

**Test evidence gathered for this document** (read-only runs, `pytest -p no:cacheprovider`, `vitest run`):
- Backend: `test_chat_api`, `test_approval_api`, `test_resource_authorization`, `test_driver_exception_tools`, `test_cognito`, `test_dependencies` → **91 passed**.
- Backend: `tests/test_chat_repository.py` → **22 failed** with `sqlite3.OperationalError: no such table: shipments / chat_threads`. Cause observed: the fixture backs up the real DB file, and `database/setuhaul_freight_operations.db` in this worktree is **0 bytes** (gitignored; no tables). This is an environment gap, **not** evidence of a logic bug, but it also means the chat repository has **not been verified here** and the real-DB path cannot be run from this worktree.
- Frontend: `vitest` → 8 files / **110 tests passed** (domain reducer/store/selectors; none cover the live chat or Cognito code).
- Not run / no evidence: `next build`, `eslint`, any browser session, any Cognito sign-in, any OpenRouter call.

Schema note: `database/migrations/` contains only `001_application_workflow.sql` and `002_application_users.sql`. No migration in the repo creates `shipments`, `drivers`, `chat_threads` or chat-message tables that `chat_repository.py` queries; they must exist in the (untracked) DB file. Provisioning a DB from the repo alone is therefore not reproducible today.

## 7. Cognito configuration requirements

Never commit values; `.env`/`.env.*` are gitignored (`!.env.example` allowed; `frontend/.env.local.example` exists).

**Backend** (loaded via `python-dotenv` in `app.py`; `security/cognito.py` fails closed with HTTP 503 if missing):
- `COGNITO_REGION` (`ap-southeast-2`)
- `COGNITO_USER_POOL_ID`
- `COGNITO_APP_CLIENT_ID`

**Frontend** (`frontend/.env.local`, all three required to enable live chat):
- `NEXT_PUBLIC_API_BASE_URL` (`http://127.0.0.1:8000`)
- `NEXT_PUBLIC_COGNITO_REGION` (`ap-southeast-2`)
- `NEXT_PUBLIC_COGNITO_APP_CLIENT_ID`

**Cognito side**
- App client must have `ALLOW_USER_AUTH` (choice-based sign-in) enabled with PASSWORD as an allowed first factor (the frontend uses `InitiateAuth` with `USER_AUTH` + `PREFERRED_CHALLENGE=PASSWORD`) and must be a **public client without a client secret**.
- Backend validates: RS256 signature via the pool JWKS, issuer, `token_use == "access"`, `client_id == COGNITO_APP_CLIENT_ID`, presence of `sub`. The frontend must therefore send the **access** token (it does), not the ID token.
- Browser calls `cognito-idp.ap-southeast-2.amazonaws.com` directly (CORS is supported by Cognito for InitiateAuth).
- Users must not require MFA/new-password challenges, or the current UI cannot complete sign-in.

**LLM (backend)**: `OPENROUTER_API_KEY`, `OPENROUTER_PRIMARY_MODEL` (DeepSeek), `OPENROUTER_FALLBACK_MODEL` (Claude); optional `OPENROUTER_BASE_URL` (HTTPS enforced). `FallbackChatModel` tries primary then fallback; `max_retries=0`, 30 s timeout.

## 8. Driver identity mapping and authorization requirements

- Identity chain: **Cognito `sub`** (verified JWT) → `app_users.cognito_sub` → `app_users` row with `app_role` (`DRIVER|COORDINATOR|ADMIN`), `user_status` (must be `ACTIVE`) and, for drivers, **`driver_id`** (required for DRIVER, forbidden otherwise — enforced in `create_app_user`).
- Failure modes: no token/invalid → 401; Cognito user not in `app_users` → 403 "not registered"; inactive → 403; DRIVER without `driver_id` → 403 "no driver mapping".
- Chat authorization is by `driver_id` from the server: a driver can open/read/send only for shipments **assigned to them** and in an **eligible status**; reassigned drivers, completed shipments and closed conversations are rejected (404/403/409). Message sends are idempotent via `external_message_id`.
- The agent receives `driver_id`/`thread_id` via runtime context, never from model output; tools re-validate.
- **Requirement for a working E2E run:** a Cognito user whose `sub` is inserted into `app_users` (role `DRIVER`, status `ACTIVE`, `driver_id` such as one with an eligible shipment) — note `test_chat_repository` expects seed drivers `DRV001`/`DRV003` and shipment `SHP1017` to exist.
- Gap: the demo driver identity in the UI (mock profile/driver ID) is not tied to the Cognito-mapped `driver_id`; the UI does not display the authenticated identity from the backend. There is no `/me` endpoint.
- Gap: Operations/Carrier have no frontend login; COORDINATOR/ADMIN endpoints exist but are unused.

## 9. AgentCore deployment status and quota blocker

- Only the conversational **Exception Resolution Agent** is intended for Amazon Bedrock AgentCore Runtime; deterministic agents stay in the backend.
- `SetuHaulAgentCore/` (CodeZip runtime named `agent`, `PYTHON_3_14`, entrypoint `app/agent/main.py`) contains a `BedrockAgentCoreApp` with the driver-exception system prompt, OpenRouter DeepSeek/Claude config, and an OpenRouter key read from a secret (`OPENROUTER_SECRET_ARN`). Its `README.md` is still the stock "hello world" template.
- **Status: NOT deployed.** Deployment is blocked by the AWS account's **`maxAgents` quota** (reported by the team; there is no deployment log or CloudFormation output in the repo to cite, and AWS credentials were unavailable to this session to re-check).
- **Not integrated:** the FastAPI backend does not call AgentCore. Today, chat replies are produced by the **local in-process LangChain agent with tools** (`get_shipment_context`, `record_driver_exception`). The AgentCore `main.py` prompt/tools may diverge from this local agent (the AgentCore variant has no DB tools and instructs the model *not* to claim an exception was recorded); behaviour parity must be decided before cut-over.
- Next steps once unblocked: request a `maxAgents` quota increase (Service Quotas / AWS Support) → `agentcore deploy` → add a backend client (`bedrock-agentcore` `invoke_agent_runtime`) behind a feature flag with fallback to the local agent → pass trusted `driver_id`/`thread_id` context server-side only → grant the backend role `bedrock-agentcore:InvokeAgentRuntime`.

## 10. Local startup instructions

Backend (from repo root; Python venv assumed at `.venv/`):
```powershell
python -m venv .venv ; .\.venv\Scripts\Activate.ps1
pip install -r requirements.txt            # add requirements-dev.txt for pytest
# .env (gitignored) must define COGNITO_* and OPENROUTER_* (see §7)
# database/setuhaul_freight_operations.db must exist and be populated (it is 0 bytes in this worktree)
python database/run_migrations.py           # applies 001/002 only; does not create base tables
uvicorn app:app --host 127.0.0.1 --port 8000 --reload
# check: http://127.0.0.1:8000/health   and   /docs
```
Frontend:
```powershell
cd frontend
npm install
copy .env.local.example .env.local          # then fill the 3 NEXT_PUBLIC_* values (never commit)
npm run dev                                 # http://localhost:3000  (restart after editing .env.local)
npm test                                    # vitest
```
Without the `NEXT_PUBLIC_*` variables the whole frontend (including chat) runs as the simulated demo.

## 11. End-to-end validation checklist

Nothing below has been evidenced yet. Tick only with a real observed result.

- [ ] DB file populated; `chat_*` and `app_users` tables present; `pytest` (incl. `test_chat_repository.py`) fully green against it.
- [ ] Cognito user created; `sub` inserted into `app_users` as `DRIVER`/`ACTIVE` with a `driver_id` that has an eligible shipment.
- [ ] Backend starts with `COGNITO_*`/`OPENROUTER_*`; `/health` OK.
- [ ] Frontend starts with `NEXT_PUBLIC_*`; `/driver/chat` shows the live Cognito form (not the demo chat).
- [ ] Sign-in succeeds; token present only in sessionStorage; no token in URL/logs.
- [ ] Browser Network: calls go to `/backend-api/...` (proxied), not directly to :8000; each has `Authorization` header.
- [ ] `GET /driver/chat/shipments` returns only the driver's eligible shipments.
- [ ] Opening a conversation twice returns the same `thread_id`; messages persist after reload.
- [ ] Sending a message returns `agent_status: "completed"` with a real agent reply (DeepSeek); force primary failure → Claude fallback succeeds.
- [ ] Retrying with the same `external_message_id` returns `duplicate: true` and does **not** re-run tools.
- [ ] Negative: no token → 401; token for unprovisioned user → 403; another driver's `thread_id` → 404/403; completed shipment → 409; expired token → UI returns to sign-in.
- [ ] Agent failure (bad OpenRouter key) → message saved, `agent_status: "unavailable"`, UI shows the notice.
- [ ] `record_driver_exception` creates a backend exception visible via `GET /exceptions/{id}` for COORDINATOR.
- [ ] `npm run lint` and `npm run build` pass.
- [ ] (After quota) AgentCore deployed, invoked from backend, parity with local agent confirmed.

## 12. Outstanding work, prioritized

1. **Establish a reproducible, populated database** (base schema + chat tables migration; seed data for a test driver) and get `test_chat_repository.py` green — nothing else can be verified E2E without it.
2. **Run and fix the first true E2E driver-chat pass** (checklist §11): provision Cognito user + `app_users` mapping, confirm `ALLOW_USER_AUTH` enabled with PASSWORD first factor, verify rewrite/auth/agent/fallback behaviour.
3. **Unify driver login**: use Cognito on `/driver/login`, gate `DriverShell` on the access token, remove the second sign-in, add token refresh (or hosted UI/PKCE) and a `/me` endpoint so the UI shows the real mapped driver.
4. **Integrate remaining driver flows with the backend**: shipments list/detail, ETA update (`POST /shipments/{id}/eta`), exception report (`POST /exceptions`) — replacing the browser-only mock store for driver actions.
5. **Operations-side integration & auth**: add coordinator login and wire approvals (`/approvals*`), exceptions, facilities/shipments endpoints; decide how shipment/agent/analytics lists (no list endpoints exist yet) are served.
6. **AgentCore**: resolve `maxAgents` quota, deploy, add feature-flagged backend invoker with local-agent fallback, align prompt/tools, update the template README.
7. Hardening: Cognito token handling review (sessionStorage vs httpOnly cookie), rate limiting on chat, CORS/proxy for production, CI for pytest + vitest + lint + build, update `frontend/README.md` (still the create-next-app boilerplate).

---
*Root README: none exists in this repository, so there was nothing to correct; this document is the integration reference. `frontend/README.md` is stock create-next-app text and was left unchanged in this documentation-only phase.*
