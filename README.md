# MonLedger

Stack: **Next.js** (frontend) · **Express** (API) · **PostgreSQL**.

## Prerequisites

- **Node.js** 20+ and npm
- **PostgreSQL** 14+ running locally (default setup assumes `localhost:5432`)

## Setup

### 1. Install dependencies

```bash
npm install
```

### 2. Environment

```bash
cp .env.example .env
```

On **Windows (Command Prompt)**: `copy .env.example .env`  
On **Windows (PowerShell)**: `Copy-Item .env.example .env`

Edit `.env` at least for:

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Postgres connection (default `postgres://localhost:5432/monledger`) |
| `SESSION_SECRET` | Long random string (API also maps this to NextAuth `AUTH_SECRET`) |
| `PORT` | API port (default **4000**) |
| `API_URL` | Frontend → API origin (default `http://127.0.0.1:4000`) |

Optional: `APP_KEY_PATH` / `APP_CERT_PATH` for HTTPS on the API; `FX_URL` / `GENAI_URL` if you override defaults.

Do not commit `.env`.

### 3. Database

PostgreSQL must be installed and the server running before init. Default URL is `postgres://localhost:5432/monledger` (user/password depend on how you installed Postgres).

**macOS (Homebrew):**

```bash
brew install postgresql@16
brew services start postgresql@16
```

**Windows:**

1. Install PostgreSQL from the [official Windows installer](https://www.postgresql.org/download/windows/) (or use [EDB](https://www.enterprisedb.com/downloads/postgres-postgresql-downloads)).  
2. During setup, note the **postgres** superuser password and keep the default port **5432**.  
3. Ensure the service is running: **Services** → `postgresql-x64-…` → Start (or reboot after install).  
4. Optional: add Postgres `bin` to PATH (e.g. `C:\Program Files\PostgreSQL\16\bin`) so `psql` works in a terminal.  
5. If peer/trust auth is not used, set `DATABASE_URL` with your Windows Postgres user and password, for example:

```text
DATABASE_URL=postgres://postgres:YOUR_PASSWORD@localhost:5432/monledger
```

Put that line in `.env`, or set it for one shell session:

```bat
REM Command Prompt
set DATABASE_URL=postgres://postgres:YOUR_PASSWORD@localhost:5432/monledger
npm run init-database
```

```powershell
# PowerShell
$env:DATABASE_URL = "postgres://postgres:YOUR_PASSWORD@localhost:5432/monledger"
npm run init-database
```

**Initialize MonLedger DB** (first time, all platforms):

```bash
npm run init-database
```

What this does:

1. Connects using `DATABASE_URL`, or `postgres://localhost:5432/monledger` if unset  
2. Creates the `monledger` database if it does not exist  
3. Writes `DATABASE_URL` into `.env` when that key is missing  
4. Applies `backend/utils/database/schema.sql` (users, wallets, categories, transactions, goals, category_rules)  
5. Prompts for **premium** and **basic** usernames/passwords and inserts those two users  

Example prompts:

```text
Premium username: …
Premium password: …
Basic username: …
Basic password: …
```

**macOS / Linux** — custom URL for one run:

```bash
export DATABASE_URL=postgres://USER:PASSWORD@HOST:5432/monledger
npm run init-database
```

**Notes**

- Treat init as a **first-time** setup. Re-running on an existing schema/users can fail on conflicts; drop/recreate the DB only if you intend to wipe data.  
- Schema assumes a fresh database (see project convention).  
- On Windows, if init fails with a connection error, confirm the Postgres service is running and that `DATABASE_URL` includes the password you set at install time.

### 4. Run

API only:

```bash
npm run dev:api
```

Frontend only:

```bash
npm run dev:web
```

Both (API in background + Next):

```bash
npm run dev
```

- Web: [http://localhost:3000](http://localhost:3000)  
- API: [http://127.0.0.1:4000](http://127.0.0.1:4000) (or your `PORT`)

Sign in with a user created during `init-database`.

## Features

- **Ledger** — double-entry transactions, wallets, categories, goals  
- **OCR autofill** — Tesseract.js (EN/ZH) on the server; first run may download language data (not stored in git)  
- **Assistant** — Advice (placeholders + server Facts) and Numbers (intent → SQL replies)  
- **GenAI** — configure per-user key/model under Settings (HKU GenAI)

## Scripts

| Script | Description |
|---|---|
| `npm run init-database` | Create DB, apply schema, seed two users |
| `npm run dev:api` | Express API |
| `npm run dev:web` | Next.js frontend |
| `npm run dev` | API + frontend |
| `npm run build` / `npm start` | Production frontend build/serve |
| `npm run lint` | ESLint |

## Project layout

```text
backend/     Express API, OCR, assistant, DB access
frontend/    Next.js UI
shared/      Shared Zod schemas and ledger helpers
```
