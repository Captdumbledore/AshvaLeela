# Application Screenshot Inventory

This folder contains **21 genuine screenshots** captured from the running **AshvaLeela** full-stack application across desktop and mobile viewports.

> **Security & Privacy Check:** All 21 captures were visually inspected. No database credentials, `.env` secrets, JWT bearer tokens, plaintext passwords, or real personal user data are exposed. (Captures use demo accounts `Rohan Kulkarni` / `rohan@gmail.com` and `Admin` / `admin@gmail.in`, plus masked password dots and UI placeholders.)

---

## Complete Inventory (21 / 21 Captured)

### 1. Authentication & User Profile
| File | Route / Context | Verified Content | Link |
| :--- | :--- | :--- | :--- |
| `login_page.jpeg` | `/login` (Sign In tab · Desktop) | Editorial sign-in split view, email (`admin@gmail.in`) & masked password dots, AshvaLeela branding, `PASS #AL-4092` preview | [View](./login_page.jpeg) |
| `Create_Account.jpeg` | `/login?mode=register` (Desktop) | Customer sign-up form with full name, mobile number, email, and password minimum-length placeholders | [View](./Create_Account.jpeg) |
| `Profile_page.jpeg` | `/profile` (View state · Desktop) | Monogram avatar (`RK`), `Member` badge, Full Name, Mobile Number, Read-only Email & Role, Member Since, Log Out | [View](./Profile_page.jpeg) |
| `Edit_Profile.jpeg` | `/profile` (Edit state · Desktop) | Admin profile edit view with editable Full Name & Mobile Number, locked Read-only Email Address, Member Since | [View](./Edit_Profile.jpeg) |

### 2. Event Discovery & Categories
| File | Route / Context | Verified Content | Link |
| :--- | :--- | :--- | :--- |
| `Discover.jpeg` | `/` (Hero carousel · Desktop) | Full-bleed featured event showcase (`Ballet Dance`, `Theater & Arts`), INR starting price (`₹2,000`), Book Tickets CTA | [View](./Discover.jpeg) |
| `Discover_2.jpeg` | `/` (Catalog section · Desktop) | Featured & Trending grid (`Ballet Dance`, `Yuva Music Festival`, `Arjith Singh Music Night`), category chips, search, sort | [View](./Discover_2.jpeg) |
| `Discover_3.jpeg` | `/` (Categories & schedule · Mobile) | Mobile `Browse Categories` tiles, `Upcoming Events` confirmed schedule (`Ballet Dance`), and fixed bottom navigation | [View](./Discover_3.jpeg) |
| `Categories.jpeg` | `/categories?category=LIVE_MUSIC` (Desktop) | Dedicated category explorer with category cards, live event counts, and filtered Live Music event grid | [View](./Categories.jpeg) |

### 3. Event Details, Tier Selection & Assigned Seating
| File | Route / Context | Verified Content | Link |
| :--- | :--- | :--- | :--- |
| `Event_Description.jpeg` | `/events/:id` (Header & summary · Desktop) | `Ballet Dance` (`AL-2026-0004`), venue, duration (`200 mins`), doors open, `91 / 93 seats`, seat legend, Booking Summary (`₹1,30,000`) | [View](./Event_Description.jpeg) |
| `Event_Description_Booking.jpeg` | `/events/:id` (Tier seat map · Desktop) | Interactive seat map (`STAGE · FRONT OF HOUSE`) for `General Admission` (`Rows A – I`, `₹2,000`), seats `B8` & `B9` selected (`₹4,000`) | [View](./Event_Description_Booking.jpeg) |
| `Select_Seats.jpeg` | `/events/:id` (Multi-tier seating · Desktop) | Tier-grouped interactive seat map (`Economy` `Rows U – Z` + `VIP` `Rows AA – AB`), 4 seats selected, sticky Booking Summary (`₹2,16,000`) | [View](./Select_Seats.jpeg) |

### 4. Digital Passes, Booking History & User Cancellation
| File | Route / Context | Verified Content | Link |
| :--- | :--- | :--- | :--- |
| `Digital_Pass.jpeg` | `/bookings/:id` (Mobile) | Confirmed booking pass (`REF #AL-B55EF7AA`, `Ballet Dance`), scannable QR entry pass, itemized seat snapshots (`J4`, `J5`), `Total Amount ₹1,30,000` | [View](./Digital_Pass.jpeg) |
| `My_Bookings.jpeg` | `/bookings` (Desktop) | Filterable booking history (`All` / `Upcoming` / `Cancelled`), seat lists, `View Pass`, `Cancel Booking`, and `Refund recorded` status | [View](./My_Bookings.jpeg) |
| `Cancel-Bookings_User.jpeg` | `/bookings` (Cancel dialog · Mobile) | Mobile confirmation modal (`AL-40375FDD`, `Yuva Music Festival`) with `Cancellation Amount Recorded ₹5,000` and optional reason field | [View](./Cancel-Bookings_User.jpeg) |
| `Cancelled_Bookings_and_Booking_Records.jpeg` | `/bookings` (Cancelled filter · Mobile) | Mobile `Cancelled` filter view preserving cancelled records (`Sid Sriram Music Night`, `Refund recorded: ₹2,00,000`, `Yuva Music Festival`) | [View](./Cancelled_Bookings_and_Booking_Records.jpeg) |

### 5. Organizer Admin & Safety Controls
| File | Route / Context | Verified Content | Link |
| :--- | :--- | :--- | :--- |
| `Admin_Dashboard.jpeg` | `/admin` (Desktop) | KPI metrics (`Tickets Sold (30d) 11`, `Gross Revenue ₹2,13,000`, `Active Events 5`, `Avg. Seat Occupancy 1.3%`), search & event table | [View](./Admin_Dashboard.jpeg) |
| `Create_Event.jpeg` | `/admin/events/new` (Step 1 · Desktop) | Event metadata form (title, optional event code, category, venue, city, date/time, doors open time) | [View](./Create_Event.jpeg) |
| `Create_Event_2.jpeg` | `/admin/events/new` (Poster upload · Desktop) | Event poster uploader (`JPG, JPEG, PNG, WebP · Max 5 MB`), `Feature this event in discovery`, and description | [View](./Create_Event_2.jpeg) |
| `Create_Event_3.jpeg` | `/admin/events/new` (Tiers & publish · Desktop) | Multi-tier pricing/capacity builder (`Total: 50 seats`), Assigned Seating option, `Save as Draft` / `Publish Event` | [View](./Create_Event_3.jpeg) |
| `Event_Cancellation.jpeg` | `/events/:id` (Cancelled event · Desktop) | Admin-cancelled event (`Yuva Music Festival`, `AL-2026-0001`) showing `Cancelled` badge and closed booking notice | [View](./Event_Cancellation.jpeg) |
| `Delete_Event_Admin.jpeg` | `/admin` (Delete modal · Desktop) | Protected delete confirmation for `Indian Premiere League` (`AL-2026-0003`) enforcing historical booking preservation (`409` conflict guard) | [View](./Delete_Event_Admin.jpeg) |

See [README.md](../../README.md#application-screenshots) for the embedded gallery in the main project documentation.
