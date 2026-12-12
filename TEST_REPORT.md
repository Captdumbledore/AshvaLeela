# AshvaLeela — Test & Verification Report

This report records the **latest submission-audit verification run** executed against the frozen Phase 5D codebase (commit `419c39f`, prior to documentation commits).

---

## Execution Environment

| Component | Version / Configuration |
| :--- | :--- |
| **Python** | `3.12.10` (virtual environment at `backend/.venv`) |
| **PostgreSQL** | `16.6` running locally on `127.0.0.1:5432` (`ashvaleela` & `ashvaleela_test`) |
| **Node.js / npm** | `v26.15.0` / `npm 11.21.3` |
| **Backend Test Runner** | `pytest` (`addopts = -v --strict-markers`) |
| **Frontend Test Runner** | `vitest run` (jsdom + React Testing Library) |

---

## Latest Audit Run Summary

| Check | Working Directory | Exact Command | Outcome |
| :--- | :--- | :--- | :--- |
| **Backend Full Test Suite** | `backend/` | `.\.venv\Scripts\pytest.exe` | **PASSED** (`69 passed, 1 warning in 4.30s`) |
| **Backend Linter** | `backend/` | `.\.venv\Scripts\ruff.exe check .` | **PASSED** (`All checks passed!`) |
| **Backend Formatter Check** | `backend/` | `.\.venv\Scripts\ruff.exe format --check .` | **PASSED** (`58 files already formatted`) |
| **Alembic Migration Head** | `backend/` | `.\.venv\Scripts\alembic.exe current` | **VERIFIED** (`ff2519c14708 (head)`) |
| **Frontend Test Suite** | `frontend/` | `npm test` (`vitest run`) | **PASSED** (`12 test files passed, 56 tests passed in 9.61s`) |
| **Frontend Typecheck & Build** | `frontend/` | `npm run build` (`tsc -b && vite build`) | **PASSED** (`60 modules transformed` in `850ms`) |

---

## Backend Test Breakdown (`69 passed`)

All 69 backend tests executed cleanly against live PostgreSQL (`ashvaleela_test`) with zero skipped or xfailed tests.

### 1. Concurrency & Locking Tests (`13 passed`)

Run using independent threads and separate PostgreSQL sessions to force genuine row-lock contention and serialize/conflict behavior:

| Test File | Passed | Scenarios Verified |
| :--- | :---: | :--- |
| `tests/concurrency/test_concurrent_bookings.py` | 9 | Last GA seat race (`1` success / `1` conflict); same assigned seat race; parallel distinct assigned seats; same `Idempotency-Key` concurrent retry (single booking created); `Idempotency-Key` reuse with mismatched payload (`409`); reversed seat-list order deadlock avoidance; simultaneous booking & cancellation; duplicate concurrent cancellation; `populate_existing=True` identity-map refresh on `FOR UPDATE` |
| `tests/concurrency/test_concurrent_events.py` | 3 | Concurrent `POST /api/events/{id}/add-seats` without lost updates; concurrent event creation with auto-generated unique `event_code`; concurrent creation with identical explicit `event_code` (`1` succeeds / `1` returns `409`) |
| `tests/concurrency/test_concurrent_registration.py` | 1 | Concurrent user registration with mixed-case variations of the same email (`1` succeeds / `1` returns `409` via `uq_users_lower_email`) |

### 2. Integration & Database Constraint Tests (`48 passed`)

| Test File | Passed | Coverage Focus |
| :--- | :---: | :--- |
| `tests/integration/test_admin_events.py` | 14 | Admin RBAC, event CRUD, partial update null/past/code checks, auto/custom `event_code`, mixed explicit/auto seat rows, GA `+10 Seats` restrictions, safe `DELETE` (`409` when bookings exist), dashboard KPIs & search |
| `tests/integration/test_db_constraints.py` | 13 | Cross-event/cross-tier `BookingItem` composite FK rejection, `Seat`-to-`TicketTier` integrity, `ON DELETE RESTRICT` historical protection, partial active-seat unique index, integer-paise checks, `(user_id, event_id, idempotency_key)` uniqueness |
| `tests/integration/test_bookings.py` | 9 | Customer booking (`POST /api/events/{id}/book`), ownership & admin access (`GET /api/bookings/{id}`), `GET /api/bookings/me`, `POST /api/bookings/{id}/cancel`, `401`/`404` handling, immutable price snapshots & refund calculations, injected rollback failure recovery, `ON_SALE` <-> `SELLING_FAST` transitions, multi-tier bookings |
| `tests/integration/test_auth.py` | 8 | Registration, forced `CUSTOMER` role (escalation protection), duplicate email (`409`), login, invalid credentials, expired/tampered JWT (`401`), `/api/auth/me`, admin-only route protection (`403`) |
| `tests/integration/test_cli_admin.py` | 2 | `create-admin` CLI provisioning & duplicate email rejection |
| `tests/integration/test_events.py` | 2 | Authenticated event discovery, search, filtering, sorting, and seat map endpoints |

### 3. Unit Tests (`8 passed`)

| Test File | Passed | Coverage Focus |
| :--- | :---: | :--- |
| `tests/unit/test_security.py` | 4 | Argon2 password hashing/verification, JWT encoding/decoding & expiry validation |
| `tests/unit/test_event_rules.py` | 3 | Inventory status derivation (`ON_SALE`, `SELLING_FAST`, `SOLD_OUT`), `DRAFT`/`CANCELLED` preservation, seat validation rules |
| `tests/unit/test_booking_rules.py` | 1 | Canonical booking payload hashing & booking business validations |

---

## Frontend Test & Build Breakdown (`56 passed`)

Executed via `npm test` (`vitest run`) and `npm run build` (`tsc -b && vite build`) in `frontend/`:

| Test File | Passed | Coverage Focus |
| :--- | :---: | :--- |
| `src/tests/format.test.ts` | 9 | Integer paise <-> INR formatting/parsing, timezone-safe `isEventBookable` & `canCancelBooking` boundary checks |
| `src/tests/admin-event-form.test.tsx` | 6 | Create `ON_SALE` (`201`), assigned seating (`rows: null`), edit `404`, past-event metadata edits vs changed past date validation, `HH:MM`/`HH:MM:SS` normalization, edit-to-create reset, row label limits, stale fetch protection |
| `src/tests/ui-primitives.test.tsx` | 6 | Status pills, category tags, buttons, cards, error/empty states |
| `src/tests/api-client.test.ts` | 5 | API request headers, JWT injection, `401` session expiration handling, FastAPI error parsing, login failure isolation |
| `src/tests/auth-routes.test.tsx` | 5 | Protected routes, redirect restoration after login, `CUSTOMER` blocked from `/admin`, `ADMIN` access |
| `src/tests/admin-dashboard.test.tsx` | 5 | KPI display, search & Clear Search, stale search race protection, `DELETE` (`200` & `409`), `+10 Seats` (`200` / `400` / `404` / `CANCELLED`), HTTP `500` retry |
| `src/tests/layout.test.tsx` | 4 | `AppHeader`, `AppFooter`, `MobileBottomNav` semantic markup & focus accessibility |
| `src/tests/booking-flow.test.tsx` | 4 | Tier/seat selection, `409` non-blocking inventory refresh, `Idempotency-Key` retry vs conflict reset, duration metadata & legend |
| `src/tests/bookings-history.test.tsx` | 4 | Booking list filtering (`Upcoming`), cancellation updating filtered list, payment-neutral `"Total Amount"`, cancellation timestamp & stale request guard |
| `src/tests/auth-context.test.tsx` | 3 | Auth hydration via `/api/auth/me`, login/register state, logout cleanup |
| `src/tests/discovery.test.tsx` | 3 | Event listing, search/filter queries, `CANCELLED`/`SOLD_OUT`/`DRAFT` presentation |
| `src/tests/qr-code.test.ts` | 2 | Pure-TypeScript QR SVG matrix structure & quiet-zone generation *(additionally independently verified during Phase 5C review by rasterizing 8 generated QR SVGs and decoding them with `jsQR`)* |

**Production Build Output (`npm run build`):**
- TypeScript project build (`tsc -b`): **0 errors**
- Vite bundle (`vite build`): **60 modules transformed**, `dist/` generated in **850ms**
