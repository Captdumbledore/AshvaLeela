# Screenshot Capture Checklist

This folder stores genuine screenshots captured from the live running **AshvaLeela** application (FastAPI backend + PostgreSQL + React/Vite frontend).

> **Important:** Do **not** place Google Stitch mockups or static HTML prototypes here. Only capture screenshots of the running full-stack application connected to a live local PostgreSQL database.

---

## Capture Prerequisites

1. Start PostgreSQL and run Alembic migrations (`alembic upgrade head`).
2. Provision an admin account (`python -m app.cli create-admin ...`).
3. Start the backend (`uvicorn app.main:app --reload`) and frontend (`npm run dev`).
4. Seed realistic sample events (e.g., at least one `GENERAL_ADMISSION` event, one `ASSIGNED_SEATING` event, and one past or `CANCELLED` event) via the Admin UI.
5. Ensure no browser DevTools tokens, passwords, or private host usernames appear in captured frames.

---

## Required Application Screenshots

| Status | Recommended Filename | Viewport | Screen & State to Capture |
| :---: | :--- | :--- | :--- |
| [ ] | `01-auth-login-register.png` | Desktop (`1280×800`) | Sign In / Create Account page (`/login`) with Stitch branding and clean form state |
| [ ] | `02-event-discovery.png` | Desktop (`1280×800`) | Event Discovery page (`/`) showing featured events, search/category filters, INR pricing, and `ON_SALE` / `SELLING_FAST` / `SOLD_OUT` / `CANCELLED` badges |
| [ ] | `03-event-details-seat-map.png` | Desktop (`1280×800`) | Event Details page (`/events/:id`) showing tier cards, interactive assigned-seating grid with Selected / Available / Unavailable legend, and sticky booking summary in `₹` |
| [ ] | `04-booking-history.png` | Desktop (`1280×800`) | Booking History page (`/bookings`) showing `CONFIRMED` and `CANCELLED` bookings, refund snapshot details, and filter tabs |
| [ ] | `05-qr-ticket-detail.png` | Desktop (`1280×800`) | Booking Detail / Pass page (`/bookings/:id`) showing the generated scannable QR pass, seat/tier summary, and `"Total Amount"` |
| [ ] | `05b-cancel-booking-modal.png` | Desktop (`1280×800`) | Cancellation confirmation dialog triggered on an upcoming `CONFIRMED` booking before event start |
| [ ] | `06-admin-dashboard.png` | Desktop (`1280×800`) | Admin Dashboard (`/admin`) showing KPI cards (tickets sold, gross revenue in `₹`, occupancy, active events), search bar, `+10 Seats` action, and delete confirmation modal / flow |
| [ ] | `07-admin-event-form.png` | Desktop (`1280×800`) | Admin Create/Edit Event page (`/admin/events/new` or `/admin/events/:id/edit`) showing ticket-tier configuration and grouped assigned-seat inventory |
| [ ] | `08-mobile-responsive.png` | Mobile (`390×844`) | Responsive mobile capture showing the header, discovery or ticket pass view, and fixed `MobileBottomNav` |

After capturing the screenshots above, update the placeholders in the root [README.md](../../README.md#application-screenshots) to embed the captured images.
