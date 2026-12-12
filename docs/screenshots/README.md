# Application Screenshot Inventory

This folder contains **21 genuine screenshots** captured from the running **AshvaLeela** full-stack application (FastAPI backend + PostgreSQL 16 + React/Vite frontend served on `http://127.0.0.1:5173`).

> **Security & Privacy Check:** All 21 captures were visually inspected. No database credentials, `.env` secrets, JWT bearer tokens, plaintext passwords, or real personal user data are exposed. (Captures use demo accounts `Rohan Kulkarni`, `rohan@gmail.com`, `Test Admin`, and masked UI placeholders.)

---

## Complete Inventory (21 / 21 Captured)

### 1. Authentication & User Profile
| File | Route / Context | Verified Content | Link |
| :--- | :--- | :--- | :--- |
| `Event_Registeration.jpeg` | `/login` (Sign In tab) | Editorial sign-in split view, email/password fields, AshvaLeela branding | [View](./Event_Registeration.jpeg) |
| `Create_Account.jpeg` | `/login?mode=register` | Customer sign-up form with full name, mobile number, email, and password | [View](./Create_Account.jpeg) |
| `Profile_page.jpeg` | `/profile` (View state) | Monogram avatar, Member badge, Full Name, Mobile Number, Read-only Email & Role, Member Since, Log Out | [View](./Profile_page.jpeg) |
| `Edit_Profile.jpeg` | `/profile` (Edit state) | Editable Full Name & Mobile Number inputs, locked Email & Role fields, Cancel / Save Changes | [View](./Edit_Profile.jpeg) |

### 2. Event Discovery & Categories
| File | Route / Context | Verified Content | Link |
| :--- | :--- | :--- | :--- |
| `Discover.jpeg` | `/` (Hero carousel) | Full-bleed featured event showcase (`Yuva Music Festival`), INR starting price (`₹1,000`), Book Tickets CTA | [View](./Discover.jpeg) |
| `Discover_2.jpeg` | `/` (Catalog section) | Featured & Trending grid, category chips, keyword search, sort dropdown, `On Sale` badges | [View](./Discover_2.jpeg) |
| `Discover_3.jpeg` | `/` (Quick categories & schedule) | Compact Browse Categories bar + Upcoming Events showing user's confirmed future bookings | [View](./Discover_3.jpeg) |
| `Categories.jpeg` | `/categories?category=LIVE_MUSIC` | Dedicated category explorer with category cards, live event counts, and filtered event grid | [View](./Categories.jpeg) |

### 3. Event Details, General Admission & Assigned Seating
| File | Route / Context | Verified Content | Link |
| :--- | :--- | :--- | :--- |
| `Event_Description.jpeg` | `/events/:id` (Header & metadata) | Event banner, `AL-2026-0001`, venue, date/time, doors open, `49 / 50 seats` inventory | [View](./Event_Description.jpeg) |
| `Event_Description_Booking.jpeg` | `/events/:id` (General Admission) | GA tier quantity stepper, `₹1,000` per ticket, Booking Summary (`₹3,000`), Confirm Booking CTA | [View](./Event_Description_Booking.jpeg) |
| `Select_Seats.jpeg` | `/events/:id` (Assigned Seating) | Tier-grouped interactive seat map (`Rows U–Y`), selected/booked states, sticky Booking Summary (`₹40,000`) | [View](./Select_Seats.jpeg) |

### 4. Digital Passes, Booking History & User Cancellation
| File | Route / Context | Verified Content | Link |
| :--- | :--- | :--- | :--- |
| `Digital_Pass.jpeg` | `/bookings/:id` | Confirmed booking pass (`AL-F1953D01`), scannable QR entry pass, itemized price snapshot, `Total Amount ₹40,000` | [View](./Digital_Pass.jpeg) |
| `My_Bookings.jpeg` | `/bookings` | Filterable booking history (`All` / `Upcoming` / `Cancelled`), seat lists, `View Pass` & `Cancel Booking` | [View](./My_Bookings.jpeg) |
| `Cancel-Bookings_User.jpeg` | `/bookings` (Cancel dialog) | Confirmation modal showing recorded cancellation amount (`₹40,000`) and optional reason field | [View](./Cancel-Bookings_User.jpeg) |
| `Cancelled_Bookings_and_Booking_Records.jpeg` | `/bookings` (Updated history) | `Cancelled` booking with `Refund recorded: ₹40,000` preserved alongside active `Confirmed` passes | [View](./Cancelled_Bookings_and_Booking_Records.jpeg) |

### 5. Organizer Admin & Safety Controls
| File | Route / Context | Verified Content | Link |
| :--- | :--- | :--- | :--- |
| `Admin_Dashboard.jpeg` | `/admin` | KPI metrics (`Tickets Sold (30d)`, `Gross Revenue ₹3,81,000`, `Active Events`, `Avg. Seat Occupancy`), event table & `+10 Seats` | [View](./Admin_Dashboard.jpeg) |
| `Create_Event.jpeg` | `/admin/events/new` (Step 1) | Event metadata form (title, optional event code, category, venue, city, date/time, doors, duration, gate) | [View](./Create_Event.jpeg) |
| `Create_Event_2.jpeg` | `/admin/events/new` (Poster upload) | Local server event poster uploader (`JPG/JPEG/PNG/WebP`, 5 MB max), feature flag, and description | [View](./Create_Event_2.jpeg) |
| `Create_Event_3.jpeg` | `/admin/events/new` (Tiers & publish) | Multi-tier pricing/capacity builder, Assigned Seating option, `Save as Draft` / `Publish Event` | [View](./Create_Event_3.jpeg) |
| `Event_Cancellation.jpeg` | `/events/:id` (Cancelled event) | Admin-cancelled event (`Ballet Dance`) showing `Cancelled` badge and closed booking notice | [View](./Event_Cancellation.jpeg) |
| `Delete_Event_Admin.jpeg` | `/admin/events/:id/edit` (Delete modal) | Protected delete confirmation enforcing historical booking preservation (`409` conflict message) | [View](./Delete_Event_Admin.jpeg) |

See [README.md](../../README.md#application-screenshots) for the embedded gallery in the main project documentation.
