# SetuHaul Agentic AI

A prototype for logistics exception handling and dock-appointment coordination. SetuHaul focuses on helping drivers report shipment delays, clarify operational information, and work through feasible appointment alternatives while protecting limited warehouse capacity.

> **Project status:** Partial prototype. This repository contains frontend, backend, SQLite and conversational-agent work. Cognito browser authentication and full end-to-end integration are not yet verified. See [Known limitations](#known-limitations).

## 1. Problem being addressed

A delayed truck can affect its dock appointment, warehouse capacity, later shipments and customer operations. When several drivers need help at the same time, the system must avoid making infeasible or conflicting booking promises.

The prototype is designed around these principles:

- Structured shipment, appointment, dock, facility and check-in data are the operational source of truth.
- The conversational model interprets driver messages, asks for missing information and explains outcomes.
- Slot feasibility, prioritisation, booking and operational state changes are deterministic application responsibilities.
- When information is missing, conflicting or low-confidence—or no feasible slot exists—the case should be escalated rather than guessed.

The supplied development snapshot is test data, not a representation of live daily operating volume. It does not include a live GPS feed.

## 2. Architecture

```text
Driver PWA / Operations Control Tower
        |
        v
Next.js + React + TypeScript
Tailwind CSS + shadcn/ui
        |
        v
Python FastAPI
  |        |          |
  |        |          +--> Deterministic domain services
  |        |               (ETA, feasibility, scheduling,
  |        |                approvals and booking transitions)
  |        |
  |        +--> Conversational exception-resolution path
  |              OpenRouter model routing
  |              DeepSeek primary / Claude fallback
  |
  +--> Amazon Cognito identity validation
  |
  v
SQLite persistence
```

### Technology stack

| Layer | Technology |
|---|---|
| Frontend | Next.js, React, TypeScript |
| UI | Tailwind CSS, shadcn/ui |
| Backend | Python, FastAPI |
| Database | SQLite |
| Authentication | Amazon Cognito |
| LLM access | OpenRouter |
| Models configured in the local routing design | DeepSeek primary, Claude fallback |

**AgentCore boundary:** Amazon Bedrock AgentCore Runtime is intended to host only the conversational exception-resolution agent. Deterministic scheduling, booking and other operational services remain outside AgentCore. AgentCore Runtime is **not deployed** in the current prototype; the recorded deployment attempt was blocked by an AWS account `maxAgents` quota.

### Shipment-specific driver conversations

The chat design uses a separate conversation for each shipment, rather than one shared conversation per driver. A driver should access a shipment conversation only while that shipment is actively assigned to them and eligible for chat. Backend authorization is expected to validate driver assignment and shipment status for each read, message and action. Operations and the AI use the same shipment conversation history.

## 3. Repository layout

The project has a Next.js application under `frontend/` and a Python FastAPI backend at the repository root. Supporting database, service, test and documentation folders are maintained in the repository.

```text
SetuHaul_Agentic_AI/
├── frontend/          # Next.js driver and operations UI
├── database/          # SQLite schema, database and related assets
├── docs/              # Project and integration documentation
├── tests/             # Backend tests
├── app.py             # FastAPI application entry point
└── README.md
```

The exact contents may evolve as the prototype is developed.

## 4. Prerequisites

Install the following locally:

- Python version compatible with the backend dependency file.
- Node.js and npm versions compatible with `frontend/package-lock.json`.
- Git.
- AWS Cognito configuration for authentication work.
- An OpenRouter API key for the conversational model path.

Use the exact dependency versions pinned in the repository lock/dependency files. Do not infer or substitute versions from this README.

## 5. Local setup and run

The current project has separate frontend and backend startup steps. A verified single-command startup script and portable seeded database have not been confirmed.

### 5.1 Clone the repository

```bash
git clone https://github.com/Saji-Lab/SetuHaul_Agentic_AI.git
cd SetuHaul_Agentic_AI
```

### 5.2 Backend

Create and activate a virtual environment using the method appropriate for your operating system.

**Windows PowerShell:**

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
```

Install the backend dependencies using the dependency file present in the repository. For example, if the repository contains `requirements.txt`:

```powershell
pip install -r requirements.txt
```

Configure the required backend environment variables in your local shell or an untracked local environment file. Typical integration settings include:

```text
COGNITO_REGION
COGNITO_USER_POOL_ID
COGNITO_APP_CLIENT_ID
OPENROUTER_API_KEY
SETUHAUL_DB_PATH
```

Only set variables that are supported by the checked-out code and your local configuration. Do not commit credentials, tokens, `.env` files or API keys.

Start the API from the repository root:

```powershell
uvicorn app:app --reload --host 127.0.0.1 --port 8000
```

API documentation, when the server is running:

- http://127.0.0.1:8000/docs

### 5.3 Frontend

Open a second terminal:

```powershell
cd frontend
npm ci
npm run dev
```

Open the local URL printed by Next.js, normally:

- http://localhost:3000

Frontend environment configuration is held in `frontend/.env.local` for local development. The frontend uses settings such as the API base URL and Cognito public app-client configuration. Use the values for your own environment; do not copy secrets into source control.

Restart the Next.js development server after changing environment variables.

## 6. Data and database notes

- SQLite is the persistence layer for this prototype.
- The supplied dataset is a small development/test snapshot.
- The snapshot does not contain live GPS telemetry.
- Do not point development or test commands at a database containing data you need to preserve.
- Keep local database files and credentials out of public commits unless they are intentionally sanitized seed assets.

The initial data audit identified examples including low-confidence ETAs, records without shipment context, missing facility contact email, duplicate inbound messages, failed operational messages and pending appointment confirmations. The submission pack contains the audit queries and the associated operational treatment.

## 7. Scheduling and booking integrity

The design keeps slot feasibility and booking decisions deterministic. A slot should be checked against ETA, dock compatibility, facility rules, blocked/occupied state, unload duration and existing active appointments. A displayed option is not a reservation and should be revalidated before confirmation.

The supplied schema includes partial unique indexes intended to protect:

- One active appointment per slot.
- One current active appointment per shipment.

These schema constraints and a static duplicate query are not, by themselves, proof that concurrent booking attempts are safe. A concurrent two-writer integrity test is still required and has **not been evidenced as completed** in the current submission.

## 8. Tests and validation status

Test results recorded during development cover selected backend and frontend areas; they should not be interpreted as a complete end-to-end acceptance test.

At submission time:

- Selected backend chat/API and authorization tests had recorded passing runs.
- Frontend Vitest had a recorded run of 110 passing tests.
- Cognito-to-FastAPI-to-SQLite-to-agent browser flow was not successfully validated end-to-end.
- A completed concurrent same-slot race-test result was not available.
- A completed scenario recording ending in escalation was not available.

Run the tests using the commands and configuration in the checked-out repository. Report the actual output from your local run rather than relying on historical results in this README.

## 9. Known limitations

1. **Authentication:** Cognito browser login is not working end-to-end. The original app client was configured with a client secret, while the browser authentication request did not provide `SECRET_HASH`. A replacement public client was created, but its supported authentication flow still needs to be wired and verified.
2. **Frontend integration:** Several Driver and Operations views remain mock/demo-backed. Full frontend-to-backend integration is incomplete.
3. **AgentCore:** AgentCore Runtime is not deployed because the recorded AWS deployment attempt was blocked by the account `maxAgents` quota. The current conversational path runs locally through FastAPI/OpenRouter.
4. **Scenario evidence:** The scenario sequence and escalation runbook are prepared, but a completed recording/run was not available.
5. **Booking integrity evidence:** Database uniqueness indexes are present in the supplied schema, but a concurrent two-writer test has not been evidenced as completed.
6. **Reproducibility:** A verified one-command startup and portable seeded database setup have not been confirmed.
7. **Operational data:** The supplied snapshot is small and has no live GPS feed. Production-scale behaviour and operational benefit have not been measured.

## 10. Security notes

- Never commit `.env`, `.env.local`, credentials, passwords, JWTs, API keys, AWS access keys or private database files.
- Use public Cognito app-client configuration in the browser; never expose a client secret in frontend code.
- Keep server-side credentials in local environment configuration or an appropriate secret manager.
- Use sanitized test data in a public repository.
- Rotate any credential that may have been exposed.

## 11. Submission evidence

The accompanying FDE submission pack documents:

- Problem definition and data-audit findings with SQL queries.
- The 13-decision register, including proposed policies and evidence boundaries.
- Architecture and current prototype status.
- A prepared scenario runbook with a no-feasible-slot escalation case.
- Database invariants and the outstanding concurrency-test requirement.
- A client readout covering policy, limits and risks.

Repository: https://github.com/Saji-Lab/SetuHaul_Agentic_AI

---

**Status:** Learning/prototype implementation. Not production-ready. Authentication, full integration, AgentCore hosting, scenario execution and concurrency integrity evidence remain incomplete.
