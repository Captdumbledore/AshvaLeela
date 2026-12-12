# AshvaLeela — Test & Verification Report

This report records the **latest final regression and readiness audit** executed against the current AshvaLeela workspace (including post-Phase-5D feature additions, local poster uploads, draft publishing, category exploration, profile management, and cancellation-cascade fixes).

---

## Execution Environment

| Component | Version / Configuration |
| :--- | :--- |
| **Python** | `3.12.10` (virtual environment at `backend/.venv`) |
| **PostgreSQL** | `16.6` running locally on `127.0.0.1:5432` (`ashvaleela` & `ashvaleela_test`) |
| **Node.js / npm** | `v26.15.0` / `npm 11.21.3` |
| **Backend Test Runner** | `pytest` (`addopts = -v --strict-markers`) |
| **Frontend Test Runner** | `vitest run` (`jsdom` + React Testing Library) |

---

## Latest Audit Run Summary

| Check | Working Directory | Exact Command | Outcome |
| :--- | :--- | :--- | :--- |
| **Backend Full Test Suite** | `backend/` | `.\.venv\Scripts\pytest.exe` | **PASSED** (`83 passed, 1 warning in 5.76s`, 0 failed, 0 skipped) |
| **Backend Linter** | `backend/` | `.\.venv\Scripts\ruff.exe check .` | **PASSED** (`All checks passed!`) |
| **Backend Formatter Check** | `backend/` | `.\.venv\Scripts\ruff.exe format --check .` | **PASSED** (`62 files already formatted`) |
| **Alembic Migration Head** | `backend/` | `.\.venv\Scripts\alembic.exe current` | **VERIFIED** (`ff2519c14708 (head)` on both dev `DATABASE_URL` and test `TEST_DATABASE_URL` databases) |
| **Frontend Test Suite** | `frontend/` | `npm test` (`vitest run`) | **PASSED** (`18 test files passed, 82 tests passed in 10.55s`) |
| **Frontend Typecheck & Build** | `frontend/` | `npm run build` (`tsc -b && vite build`) | **PASSED** (`0` TS errors, `67 modules transformed`, built `dist/` in `836ms`) |

> **Observed Backend Test Warning (1):**  
> `fastapi/testclient.py:1: StarletteDeprecationWarning: Using httpx with starlette.testclient is deprecated; install httpx2 instead.`  
> *(Emitted by FastAPI/Starlette's internal `TestClient` wrapper at collection/import; no test assertions or application code raised warnings.)*

---

## Backend Test Breakdown (`15 files, 83 passed`)

All 83 backend tests executed against live PostgreSQL (`ashvaleela_test`) with zero skipped or xfailed tests.

### 1. Concurrency & Locking Tests (`13 passed`)

Run using independent threads and separate PostgreSQL sessions to force genuine row-lock contention and serialize/conflict behavior:

| Test File | Passed | Scenarios Verified |
| :--- | :---: | :--- |
| `tests/concurrency/test_concurrent_bookings.py` | 9 | Last GA seat race (`1` success / `1` conflict); same assigned seat race; parallel distinct assigned seats; same `Idempotency-Key` concurrent retry (single booking created); `Idempotency-Key` reuse with mismatched payload (`409`); reversed seat-list order deadlock avoidance; simultaneous booking & cancellation; duplicate concurrent cancellation; `populate_existing=True` identity-map refresh on `FOR UPDATE` |
| `tests/concurrency/test_concurrent_events.py` | 3 | Concurrent `POST /api/events/{id}/add-seats` without lost updates; concurrent event creation with auto-generated unique `event_code`; concurrent creation with identical explicit `event_code` (`1` succeeds / `1` returns `409`) |
| `tests/concurrency/test_concurrent_registration.py` | 1 | Concurrent user registration with mixed-case variations of the same email (`1` succeeds / `1` returns `409` via `uq_users_lower_email`) |

### 2. Integration & Database Constraint Tests (`62 passed`)

| Test File | Passed | Coverage Focus |
| :--- | :---: | :--- |
| `tests/integration/test_admin_events.py` | 15 | Admin RBAC, event CRUD, partial update null/past/code checks, auto/custom `event_code`, mixed explicit/auto seat rows, GA `+10 Seats` restrictions, safe `DELETE` (`409` when bookings exist), dashboard KPIs & search, and admin event-cancellation cascade to `CONFIRMED` bookings + inventory restoration |
| `tests/integration/test_db_constraints.py` | 13 | Cross-event/cross-tier `BookingItem` composite FK rejection, `Seat`-to-`TicketTier` integrity, `ON DELETE RESTRICT` historical protection, partial active-seat unique index, integer-paise checks, `(user_id, event_id, idempotency_key)` uniqueness, `lower(email)` unique index |
| `tests/integration/test_auth.py` | 10 | Registration, forced `CUSTOMER` role (escalation protection), duplicate email (`409`), login, invalid credentials, expired/tampered JWT (`401`), `/api/auth/me` retrieval, `PATCH /api/auth/me` (`full_name` & `phone` updates while rejecting `role`/`email` mutation with `422`), admin-only route protection (`403`) |
| `tests/integration/test_bookings.py` | 9 | Customer booking (`POST /api/events/{id}/book`), ownership & admin access (`GET /api/bookings/{id}`), `GET /api/bookings/me`, `POST /api/bookings/{id}/cancel`, `401`/`404` handling, immutable price snapshots & refund calculations, injected rollback failure recovery, `ON_SALE` <-> `SELLING_FAST` transitions, multi-tier bookings |
| `tests/integration/test_event_image_upload.py` | 6 | Admin image upload (`JPG`/`JPEG`/`PNG`/`WebP`), static `/uploads` serving, admin auth enforcement, MIME/extension/content validation, 5 MB size cap, path-traversal prevention, and unsafe image URL rejection |
| `tests/integration/test_event_publish.py` | 3 | `DRAFT` visibility exclusion until published, draft-to-`ON_SALE` publishing transition & customer bookability, admin RBAC, validation preventing publishing incomplete/past drafts |
| `tests/integration/test_booking_ownership_isolation.py` | 2 | Cross-customer and admin `GET /api/bookings/me` isolation, IDOR cancellation protection, `filter=upcoming` exclusion of cancelled/past events while `all` preserves full history |
| `tests/integration/test_cli_admin.py` | 2 | `create-admin` CLI provisioning & duplicate email rejection |
| `tests/integration/test_events.py` | 2 | Authenticated event discovery, search, filtering, sorting, and seat map endpoints |

### 3. Unit Tests (`8 passed`)

| Test File | Passed | Coverage Focus |
| :--- | :---: | :--- |
| `tests/unit/test_security.py` | 4 | Argon2 password hashing/verification, JWT encoding/decoding & expiry validation |
| `tests/unit/test_event_rules.py` | 3 | Inventory status derivation (`ON_SALE`, `SELLING_FAST`, `SOLD_OUT`), `DRAFT`/`CANCELLED` preservation, unrelated `IntegrityError` handling |
| `tests/unit/test_booking_rules.py` | 1 | Canonical booking payload hashing across seat order |

---

## Frontend Test & Build Breakdown (`18 files, 82 passed`)

Executed via `npm test` (`vitest run`) and `npm run build` (`tsc -b && vite build`) in `frontend/`:

| Test File | Passed | Coverage Focus |
| :--- | :---: | :--- |
| `src/tests/format.test.ts` | 9 | Integer paise <-> INR formatting/parsing, timezone-safe `isEventBookable` & `canCancelBooking` boundary checks |
| `src/tests/api-client.test.ts` | 7 | API request headers, JWT injection, `401` session expiration handling, FastAPI error parsing, XHR image upload progress, `PATCH /api/auth/me` |
| `src/tests/admin-event-form.test.tsx` | 6 | Create `ON_SALE` (`201`), assigned seating (`rows: null`), edit `404`, past-event metadata edits vs changed past date validation, `HH:MM`/`HH:MM:SS` normalization, edit-to-create reset, row label limits, stale fetch protection |
| `src/tests/booking-flow.test.tsx` | 6 | GA tier steppers & assigned seat-map grid selection, inventory clamping, `409` non-blocking inventory refresh, `Idempotency-Key` retry vs conflict reset, duration metadata & legend |
| `src/tests/ui-primitives.test.tsx` | 6 | Status pills, category tags, buttons, cards, error/empty states |
| `src/tests/admin-dashboard.test.tsx` | 5 | KPI display, search & Clear Search, stale search race protection, `DELETE` (`200` & `409`), `+10 Seats` (`200` / `400` / `404` / `CANCELLED`), HTTP `500` retry |
| `src/tests/auth-routes.test.tsx` | 5 | Protected routes, redirect restoration after login, `CUSTOMER` blocked from `/admin`, `ADMIN` access, `?mode=register` tab routing |
| `src/tests/image-upload.test.tsx` | 5 | Admin event image upload button, preview rendering, validation/error feedback, and poster rendering in discovery/details |
| `src/tests/layout.test.tsx` | 5 | `AppHeader`, `AppFooter`, `MobileBottomNav` semantic markup, focus visibility, expanded city selector deduplication, and `/profile` header links |
| `src/tests/auth-context.test.tsx` | 4 | Auth hydration via `/api/auth/me`, login/register state, `updateProfile` sync, logout cleanup |
| `src/tests/bookings-history.test.tsx` | 4 | Booking list filtering (`Upcoming`), cancellation updating filtered list, payment-neutral `"Total Amount"`, cancellation timestamp & stale request guard |
| `src/tests/event-publish.test.tsx` | 4 | Admin Dashboard & Edit page `Publish` workflow, confirmation modal, validation blocks, customer visibility updates |
| `src/tests/profile.test.tsx` | 4 | `/profile` route protection, view & edit state for `full_name`/`phone`, immutable `email`/`role`, live header sync, no hardcoded account status, city selector hidden on `/profile`, Log Out |
| `src/tests/cinematic-discover.test.tsx` | 3 | Cinematic featured-event hero carousel, INR starting price, slide transitions, compact category shortcuts |
| `src/tests/discovery.test.tsx` | 3 | Upcoming booked schedule deduplication (excluding cancelled/past events), catalog keyword search, city filtering, independent retry |
| `src/tests/booking-isolation.test.tsx` | 2 | Multi-tab JWT sync isolation ensuring customer sessions never retain another user's bookings |
| `src/tests/categories-page.test.tsx` | 2 | Separate `/categories` browsing route, category selection highlighting, dynamic counts, clear filter |
| `src/tests/qr-code.test.ts` | 2 | Pure-TypeScript QR SVG matrix structure & quiet-zone generation *(additionally independently verified during Phase 5C review by rasterizing 8 generated QR SVGs and decoding them with `jsQR`)* |

**Production Build Output (`npm run build`):**
- TypeScript project build (`tsc -b`): **0 errors**
- Vite bundle (`vite build`): **67 modules transformed**, `dist/` generated in **836ms** (`dist/assets/index-BregtfCF.css` `40.53 kB`, `dist/assets/index-BqwZ7-X5.js` `349.03 kB`)
