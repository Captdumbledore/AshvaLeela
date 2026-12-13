# AshvaLeela — Event Ticket Booking System

AshvaLeela is a full-stack Event Ticket Booking System built for the Incubyte engineering assessment. It combines a layered monolithic **FastAPI + PostgreSQL 16 + SQLAlchemy 2.0** backend with a **React + TypeScript + Tailwind CSS v3** single-page application generated from the AshvaLeela Google Stitch design system.

The system handles concurrent ticket bookings and cancellations safely using PostgreSQL transactions, pessimistic row-level locks (`SELECT ... FOR UPDATE`), database integrity constraints, composite foreign keys, and idempotency keys.

---

## Architecture Overview

### Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Backend API** | Python 3.12, FastAPI, Pydantic v2, pydantic-settings, Uvicorn |
| **Database & ORM** | PostgreSQL 16, SQLAlchemy 2.0, psycopg v3, Alembic |
| **Authentication & CLI** | PyJWT (HS256), `pwdlib[argon2]`, Typer |
| **Backend Testing & Lint** | Pytest, httpx, Ruff |
| **Frontend SPA** | React, TypeScript, React Router DOM, Tailwind CSS v3, Vite |
| **Frontend Testing** | Vitest, React Testing Library, jsdom |

### Backend Layered Architecture (`backend/`)

The backend follows a strict layered monolithic structure with explicit transaction ownership in the service layer:

```text
backend/
├── alembic/                 # Alembic migration environment & revisions (head: ff2519c14708)
├── app/
│   ├── api/                 # FastAPI routers & auth/RBAC dependencies (auth, events, bookings, admin)
│   ├── core/                # Settings, SQLAlchemy engine/SessionLocal, JWT/Argon2 security, AppError handlers
│   ├── models/              # ORM entities (User, Event, TicketTier, Seat, Booking, BookingItem) + PG constraints
│   ├── repositories/        # SQLAlchemy queries, pessimistic locks (FOR UPDATE + populate_existing)
│   ├── schemas/             # Pydantic request/response contracts (INR decimal conversion at API edge)
│   ├── services/            # Transactional workflows, lock ordering, idempotency, status sync, local upload_service.py
│   ├── cli.py               # Typer admin CLI (`create-admin`)
│   └── main.py              # FastAPI app, CORS middleware, `/uploads` static mount, `/api/health`
└── tests/
    ├── unit/                # Pure domain/security unit tests
    ├── integration/         # End-to-end API & PostgreSQL constraint tests
    └── concurrency/         # Multi-threaded PostgreSQL race & lock-order deadlock tests
```

### Frontend Architecture (`frontend/`)

```text
frontend/
├── public/
│   ├── images/              # 7 AshvaLeela Stitch visual assets (crest logo and event photography)
│   └── favicon*.png / .ico  # AshvaLeela browser tab favicons & Apple touch icon
└── src/
    ├── api/
    │   ├── client.ts        # Fetch & XHR upload client (`VITE_API_BASE_URL` or `/api` Vite proxy)
    │   └── types.ts         # TypeScript contracts mirroring backend Pydantic schemas
    ├── auth/                # AuthContext (JWT storage, `/api/auth/me` hydration, profile sync), ProtectedRoute, AdminRoute
    ├── components/          # Shared UI primitives, AppHeader, AppFooter, MobileBottomNav, plus admin/, booking/, and bookings/ widgets
    ├── pages/               # Customer pages (DiscoveryPage, CategoriesPage, EventDetailsPage, BookingsPage, BookingDetailPage, ProfilePage), AuthPage, AdminDashboardPage, AdminEventFormPage
    ├── utils/               # INR formatting/parsing (`formatINR`), city/category helpers, timezone-safe dates, pure-TS QR SVG generator (`qrCode.ts`)
    └── tests/               # Vitest + React Testing Library integration & utility suites
```

### Core Domain & Concurrency Guarantees

- **Monetary Representation:** All prices, totals, and cancellation refund records are stored and computed in integer **paise** in PostgreSQL and rendered in **INR (`₹`)** in the UI. Payment gateway settlement is intentionally deferred; `refund_amount_paise` records the snapshot refund value on cancellation.
- **Ticketing Modes:** Events support `GENERAL_ADMISSION` tiers (tracked via `available_seats` / `total_capacity` counters, compatible with Admin `+10 Seats`) and `ASSIGNED_SEATING` tiers (backed by materialized `Seat` rows with unique `seat_code` per event).
- **Inventory-Derived Statuses:** Only `DRAFT`, `ON_SALE`, and `CANCELLED` are manually controlled. `SELLING_FAST` and `SOLD_OUT` are derived atomically from aggregate tier availability.
- **Global Lock Ordering:** Multi-row booking and cancellation transactions acquire `FOR UPDATE` locks in strict order to prevent deadlocks:
  1. `Event`
  2. `Booking` (when cancelling)
  3. `TicketTier` (`ORDER BY id`)
  4. `Seat` (`ORDER BY id`)
- **Database Integrity Constraints:** Composite foreign keys prevent cross-event or cross-tier references between `Seat`, `TicketTier`, `Booking`, and `BookingItem`. Historical bookings are protected with `ON DELETE RESTRICT`. Active seat bookings enforce uniqueness on `seat_id` where `is_active = true`. Case-insensitive email uniqueness is enforced via a PostgreSQL unique index on `lower(email)`.
- **Idempotency & Cancellation Policy:** `POST /api/events/{id}/book` supports an `Idempotency-Key` header scoped by `(user_id, event_id, idempotency_key)` with canonical payload hashing (conflicts return HTTP `409`). Any authenticated booking owner may cancel their own `CONFIRMED` booking anytime before `event_date` (admins manage and cancel whole events via `PUT /api/events/{id}`, not other users' individual bookings).

---

## API Overview

All API routes are served under `/api` (plus `GET /api/health` liveness/DB probe):

| Group | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| **Health** | `GET /api/health` | Public | API & PostgreSQL connectivity probe |
| **Auth** | `POST /api/auth/register` | Public | Register a `CUSTOMER` account (case-insensitive unique email) |
| **Auth** | `POST /api/auth/login` | Public | Authenticate and issue JWT bearer token |
| **Auth** | `GET /api/auth/me` | Authenticated | Return current user profile & backend-verified role |
| **Auth** | `PATCH /api/auth/me` | Authenticated | Update authenticated user's editable profile (`full_name`, `phone`); keeps `email` and `role` immutable |
| **Events** | `GET /api/events` | Authenticated | List events (supports category, status, city, featured filters) |
| **Events** | `GET /api/events/search` | Authenticated | Search, filter, and sort events |
| **Events** | `GET /api/events/{id}` | Authenticated | Retrieve event details and ticket tiers |
| **Events** | `GET /api/events/{id}/seats` | Authenticated | Retrieve assigned seat map and availability by tier |
| **Bookings** | `POST /api/events/{id}/book` | Authenticated | Book GA or assigned seats as the authenticated user with optional `Idempotency-Key` |
| **Bookings** | `GET /api/bookings/me` | Authenticated | List current user's booking history |
| **Bookings** | `GET /api/bookings/{id}` | Owner only | Retrieve booking details and `qr_token` (strictly restricted to booking owner) |
| **Bookings** | `POST /api/bookings/{id}/cancel` | Owner only | Cancel owner's `CONFIRMED` booking before event start & restore inventory |
| **Admin** | `GET /api/admin/dashboard` | Admin | KPI summary + admin event management table |
| **Admin** | `POST /api/events` | Admin | Create event, tiers, auto/custom `event_code`, and assigned seats |
| **Admin** | `PUT /api/events/{id}` | Admin | Update event metadata or manual status (`DRAFT` / `ON_SALE` / `CANCELLED`; event cancellation cascades to confirmed bookings) |
| **Admin** | `DELETE /api/events/{id}` | Admin | Delete event (`409` if bookings exist) |
| **Admin** | `POST /api/events/{id}/add-seats` | Admin | Add inventory (`+10` or custom count) to a `GENERAL_ADMISSION` tier |
| **Admin** | `POST /api/admin/uploads/event-image` | Admin | Upload event poster (`JPG`, `JPEG`, `PNG`, `WebP`, up to `5 MB`) to local `uploads/events/` served via `/uploads` |

---

## Environment Configuration

Copy the tracked example files before running locally. Do not commit `.env` files.

### Backend (`backend/.env.example`)

Create `backend/.env` from `backend/.env.example`:

| Variable | Example / Default Value | Purpose |
| :--- | :--- | :--- |
| `APP_NAME` | `AshvaLeela API` | FastAPI application title |
| `ENVIRONMENT` | `development` | Runtime environment identifier |
| `DEBUG` | `true` | FastAPI debug flag (`false` default in code) |
| `CORS_ORIGINS` | `["http://localhost:5173","http://127.0.0.1:5173"]` | Allowed frontend origins |
| `DATABASE_URL` | `postgresql+psycopg://ashvaleela:ashvaleela_dev_pw@127.0.0.1:5432/ashvaleela` | Primary PostgreSQL connection URL |
| `TEST_DATABASE_URL` | `postgresql+psycopg://ashvaleela:ashvaleela_dev_pw@127.0.0.1:5432/ashvaleela_test` | Isolated PostgreSQL test database URL |
| `JWT_SECRET_KEY` | `replace-with-secure-random-secret-at-least-32-chars` | HS256 signing key (generate a strong random secret locally) |
| `JWT_ALGORITHM` | `HS256` | JWT signing algorithm |
| `JWT_ACCESS_TOKEN_EXPIRE_MINUTES` | `60` | Access token lifetime in minutes |

### Frontend (`frontend/.env.example`)

Create `frontend/.env` from `frontend/.env.example` only if overriding the Vite dev proxy:

| Variable | Example Value | Purpose |
| :--- | :--- | :--- |
| `VITE_API_BASE_URL` | *(empty by default)* | Optional base URL when API is not served via Vite's `/api` -> `http://127.0.0.1:8000` proxy |

---

## Local Setup & Running the Application

### Prerequisites

- **Python** `>= 3.12`
- **PostgreSQL** `16+`
- **Node.js** & **npm** (verified on Node `v26.15.0` / npm `11.21.3`)

### 1. PostgreSQL Database Setup

Ensure PostgreSQL 16 is running on `127.0.0.1:5432`, then create the application role and both databases (`ashvaleela` and `ashvaleela_test`) matching your `backend/.env` credentials:

```sql
CREATE USER ashvaleela WITH PASSWORD 'ashvaleela_dev_pw';
CREATE DATABASE ashvaleela OWNER ashvaleela;
CREATE DATABASE ashvaleela_test OWNER ashvaleela;
```

On Windows PowerShell, optional helper scripts are provided in `backend/scripts/start_postgres.ps1` and `backend/scripts/stop_postgres.ps1`. They auto-detect `pg_ctl.exe` (via `POSTGRES_BIN_DIR`, `POSTGRES_HOME`, `PATH`, or `%LOCALAPPDATA%` / `%ProgramFiles%`) and data directory (via `PGDATA`, `<repo>/pgdata`, `<backend>/pgdata`, or the PostgreSQL install `data` directory), and support optional `PGHOST` (`127.0.0.1`), `PGPORT` (`5432`), and `PG_LOG_FILE` (`backend/postgres.log`) environment overrides.

### 2. Backend Setup, Migrations & Admin Provisioning

From `backend/`:

```powershell
# 1. Create and activate virtual environment
python -m venv .venv
.\.venv\Scripts\Activate.ps1

# 2. Install Python dependencies
pip install -r requirements.txt

# 3. Copy example env file and set your local secrets
Copy-Item .env.example .env

# 4. Apply Alembic migrations to development database
alembic upgrade head

# 5. Provision the initial ADMIN account (public registration only creates CUSTOMER accounts)
python -m app.cli create-admin --email admin@example.com --full-name "AshvaLeela Admin"

# 6. Start the FastAPI server on http://127.0.0.1:8000
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

*(On Linux/macOS, activate with `source .venv/bin/activate` and copy with `cp .env.example .env`.)*

### 3. Frontend Setup & Development Server

From `frontend/`:

```powershell
# 1. Install npm packages
npm install

# 2. Start Vite dev server on http://localhost:5173 (proxies /api -> http://127.0.0.1:8000)
npm run dev
```

Open `http://localhost:5173` in your browser.

### Demo Credentials

For evaluation and demonstration purposes:

| Role | Email | Password |
|---|---|---|
| Admin | `admin@gmail.in` | `admin123` |
| User | `rohan@gmail.com` | `12345678` |

**Note:** These credentials are provided exclusively for exploring the AshvaLeela demo. Please avoid modifying or deleting existing demo data.

---

## Testing & Verification Commands

Run backend verification from `backend/` (with `.venv` activated and PostgreSQL running):

```powershell
# Run full unit, integration, and PostgreSQL concurrency test suite
pytest

# Verify linting and formatting
ruff check .
ruff format --check .

# Verify Alembic migration revision
alembic current
```

Run frontend verification from `frontend/`:

```powershell
# Run Vitest + React Testing Library suite
npm test

# Type-check and build production bundle
npm run build
```

For full verification results from the latest audit run, see [TEST_REPORT.md](TEST_REPORT.md).

---

## Application Screenshots

All 21 screenshots below were captured from the live running **AshvaLeela** application across desktop and mobile viewports and archived under [`docs/screenshots/`](docs/screenshots/README.md).

### Authentication & User Profile

| Sign In | Create Account |
| :---: | :---: |
| ![Sign In](docs/screenshots/login_page.jpeg) | ![Create Account](docs/screenshots/Create_Account.jpeg) |

| User Profile | Edit Profile |
| :---: | :---: |
| ![User Profile](docs/screenshots/Profile_page.jpeg) | ![Edit Profile](docs/screenshots/Edit_Profile.jpeg) |

### Event Discovery & Category Exploration

| Cinematic Hero Carousel (`Discover`) | Featured & Trending Catalog |
| :---: | :---: |
| ![Discover Hero](docs/screenshots/Discover.jpeg) | ![Featured and Trending](docs/screenshots/Discover_2.jpeg) |

| Category Quick Jump & Upcoming Schedule (Mobile) | Dedicated Category Filtering (`/categories`) |
| :---: | :---: |
| ![Upcoming Schedule](docs/screenshots/Discover_3.jpeg) | ![Categories Page](docs/screenshots/Categories.jpeg) |

### Event Details, Tier Selection & Assigned Seating

| Event Details & Live Inventory | Interactive Seat Map & Tier Selection |
| :---: | :---: |
| ![Event Details](docs/screenshots/Event_Description.jpeg) | ![Seat Map Booking](docs/screenshots/Event_Description_Booking.jpeg) |

![Multi-Tier Assigned Seating Seat Map](docs/screenshots/Select_Seats.jpeg)

### Digital Passes, Booking History & Cancellation

| Booking Confirmation & QR Entry Pass (Mobile) | My Bookings & Passes |
| :---: | :---: |
| ![Digital Entry Pass](docs/screenshots/Digital_Pass.jpeg) | ![My Bookings](docs/screenshots/My_Bookings.jpeg) |

| Cancellation Confirmation Dialog (Mobile) | Preserved Cancelled Records (Mobile) |
| :---: | :---: |
| ![Cancel Booking Dialog](docs/screenshots/Cancel-Bookings_User.jpeg) | ![Cancelled Bookings and Records](docs/screenshots/Cancelled_Bookings_and_Booking_Records.jpeg) |

### Organizer Admin & Inventory Controls

![Admin Dashboard KPIs and Event Inventory](docs/screenshots/Admin_Dashboard.jpeg)

| Create Event — Details | Create Event — Poster Upload | Create Event — Tiers & Publishing |
| :---: | :---: | :---: |
| ![Create Event Details](docs/screenshots/Create_Event.jpeg) | ![Create Event Upload](docs/screenshots/Create_Event_2.jpeg) | ![Create Event Tiers](docs/screenshots/Create_Event_3.jpeg) |

| Cancelled Event Booking Guard | Protected Event Deletion (`409` Guard) |
| :---: | :---: |
| ![Cancelled Event View](docs/screenshots/Event_Cancellation.jpeg) | ![Protected Delete Modal](docs/screenshots/Delete_Event_Admin.jpeg) |

---

## My AI Usage

### Tools Used

1. **Google Stitch** (`DESIGN_V2` project `"Event Ticket Booking Platform"`)
   - Used at the start of the project to generate the **AshvaLeela** visual identity, Tailwind color/typography tokens, and responsive desktop (`1280px`) and mobile (`390px`) screen layouts for authentication, discovery, event details, booking, ticket pass with QR presentation, cancellation modal, admin dashboard, and admin event management.
2. **ChatGPT**
   - Used as an architecture and engineering review partner across phase gates: validating API contract parity with the assessment specification, stress-testing transaction boundaries, defining audit criteria before approving each phase, and formulating verification checklists.
3. **Google Antigravity** (coordinator agent + `browser` visual reviewer subagent)
   - Used as the primary agentic coding environment to inspect the Stitch MCP design project, implement the backend and frontend through strict TDD (Red–Green–Refactor), author PostgreSQL multi-threaded concurrency tests, enforce Ruff/TypeScript/Vitest gates, and perform targeted code audits.

### How AI Contributed Across the Lifecycle

- **Design-to-Code Grounding:** Instead of building ad-hoc CSS, Stitch tokens (`light-primary`, `light-surface-container`, `brand-ink`, `gold`, `Instrument Serif` / `Inter` / `JetBrains Mono`, responsive navigation rules) were extracted directly from the Stitch project and preserved in Tailwind v3 configuration and React components.
- **Test-Driven Implementation & Concurrency Hardening:** Antigravity wrote failing unit, PostgreSQL constraint, API integration, and multi-session concurrency tests before implementing services and endpoints. Multi-phase audits caught real edge cases before freeze, including adding `.execution_options(populate_existing=True)` on `FOR UPDATE` repository queries, enforcing database-level `lower(email)` uniqueness under concurrent signups, reserving explicit seat row letters before auto-generating remaining rows, and clearing stale `Idempotency-Key` values on `409` payload conflicts.
- **Verification of AI-Generated Utilities:** Rather than trusting generated code at face value, the custom pure-TypeScript QR encoder (`frontend/src/utils/qrCode.ts`) was independently verified by rasterizing generated SVGs and decoding representative backend tokens with `jsQR`.

### Git Co-Authorship & Attribution

- All repository commits carry explicit `Co-authored-by` trailers for **Google Antigravity** (`antigravity-support@google.com`) and **ChatGPT** (`support@openai.com`). These are official vendor-published contact addresses used for assessment attribution and are **not** verified GitHub co-author accounts.
- **Google Stitch** is intentionally omitted from commit `Co-authored-by` trailers because no official vendor email address has been verified for Stitch; its UI design contribution is documented here and in [`prompts/MANIFEST.md`](prompts/MANIFEST.md).

### Reflection on Impact & Trade-offs

- **What Worked Well:** Splitting development into frozen checkpoints (`Phase 0` through `Phase 5D`) with explicit read-only audits between phases prevented drift between the frozen FastAPI contract and the React UI, while maintaining strict separation between automated tests and production code.
- **Limitations & Human Oversight Required:** AI tools readily introduce speculative features (such as mock payment forms, reservation countdown timers, or client-side role checks) unless explicitly constrained. Continuous human/architectural review was required to strip unrequested Stitch UI chrome (fake card forms, 10-minute hold banners), enforce PostgreSQL as the single source of truth, keep all monetary math in integer paise, and verify raw prompt history, commit hygiene, and live UI screenshots before final submission.
