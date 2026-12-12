# AI Prompt & Session Manifest

Per the Incubyte assessment requirements, AI conversation histories for **AshvaLeela** are preserved in `prompts/` in their **original `.jsonl` formats** (without summarizing, restructuring, or converting the conversations) alongside shared external conversation references.

This manifest clearly distinguishes between **shared external conversation links**, **locally preserved submission transcript copies**, and **remaining export limitations**.

---

## 1. Shared External Conversation Links

| Tool | Session Identifier | Purpose | Shared Conversation Link | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **ChatGPT (OpenAI)** | `6b1d43dc-0eb0-83e8-a333-9e48c6eb28d4` | Engineering architecture, implementation planning, technical reviews, debugging guidance, testing strategy, and submission-readiness reviews | https://chatgpt.com/share/6b1d43dc-0eb0-83e8-a333-9e48c6eb28d4 | **Shared link** (external OpenAI URL). This is the **only ChatGPT conversation** used for the AshvaLeela assessment. No separate HTML/JSON file export is placed in `prompts/`. |

---

## 2. Repository-Preserved Antigravity Transcripts (`.jsonl`)

All six original Antigravity `.jsonl` logs were copied into `prompts/antigravity/` in native JSON Lines format. Sensitive credentials and machine-specific host paths were redacted **only in these submission copies**; the original host transcript files remain unmodified.

| Tool / Session | Session ID | Internal IDE Session Link | Purpose | Repository-Relative Path | Lines | Size (Bytes) | Snapshot Status |
| :--- | :--- | :--- | :--- | :--- | :---: | :---: | :--- |
| **Google Antigravity** (Coordinator — Compact) | `ac69f645-44a7-4bdb-831b-e0c5314c15e6` | `conversation://ac69f645-44a7-4bdb-831b-e0c5314c15e6` | Stitch MCP design inspection, TDD backend/frontend implementation, PostgreSQL concurrency engineering, phase audits, test runs, git attribution rewrite, and documentation updates | [`prompts/antigravity/coordinator/transcript.jsonl`](./antigravity/coordinator/transcript.jsonl) | 2,619 | 4,806,894 | Final pre-submission snapshot (cutoff at line 2,619) |
| **Google Antigravity** (Coordinator — Full) | `ac69f645-44a7-4bdb-831b-e0c5314c15e6` | `conversation://ac69f645-44a7-4bdb-831b-e0c5314c15e6` | Full un-truncated companion log for lines referencing `truncated_fields` | [`prompts/antigravity/coordinator/transcript_full.jsonl`](./antigravity/coordinator/transcript_full.jsonl) | 2,619 | 7,803,074 | Final pre-submission snapshot (cutoff at line 2,619) |
| **Google Antigravity** (Browser Visual Reviewer — Compact) | `274e6045-ad98-4751-b646-13f4d80411db` | `conversation://274e6045-ad98-4751-b646-13f4d80411db` | Live browser visual review of Phase 5A layout components (`AppHeader`, `AppFooter`, `MobileBottomNav`) | [`prompts/antigravity/subagent-browser-visual-274e6045/transcript.jsonl`](./antigravity/subagent-browser-visual-274e6045/transcript.jsonl) | 4 | 3,503 | Completed / closed subagent |
| **Google Antigravity** (Browser Visual Reviewer — Full) | `274e6045-ad98-4751-b646-13f4d80411db` | `conversation://274e6045-ad98-4751-b646-13f4d80411db` | Full companion log for Browser Visual Reviewer (`274e6045`) | [`prompts/antigravity/subagent-browser-visual-274e6045/transcript_full.jsonl`](./antigravity/subagent-browser-visual-274e6045/transcript_full.jsonl) | 4 | 3,490 | Completed / closed subagent |
| **Google Antigravity** (Discover & Categories Reviewer — Compact) | `f84e7354-2562-4000-b7aa-38ed4532e3a9` | `conversation://f84e7354-2562-4000-b7aa-38ed4532e3a9` | Live browser visual verification of the redesigned Discover and Categories pages | [`prompts/antigravity/subagent-browser-discover-f84e7354/transcript.jsonl`](./antigravity/subagent-browser-discover-f84e7354/transcript.jsonl) | 6 | 6,196 | Completed / closed subagent |
| **Google Antigravity** (Discover & Categories Reviewer — Full) | `f84e7354-2562-4000-b7aa-38ed4532e3a9` | `conversation://f84e7354-2562-4000-b7aa-38ed4532e3a9` | Full companion log for Discover & Categories Reviewer (`f84e7354`) | [`prompts/antigravity/subagent-browser-discover-f84e7354/transcript_full.jsonl`](./antigravity/subagent-browser-discover-f84e7354/transcript_full.jsonl) | 6 | 6,146 | Completed / closed subagent |

*(Note: `conversation://...` links are local Antigravity IDE session identifiers and are not resolvable externally; external reviewers should read the repository-relative `./antigravity/.../*.jsonl` files directly. Unrelated prior-workspace brain directory `f91a4f33-de3b-4934-8d01-ad785ad0f2f3` is intentionally excluded.)*

---

## 3. Redactions Applied to Submission Copies

All redactions were performed strictly on decoded JSON string fields inside `prompts/antigravity/` copies while keeping original transcripts untouched and verifying JSONL validity on every line:

| Redaction Category | Placeholder Used | Affected Files & Counts | Rationale |
| :--- | :--- | :--- | :--- |
| **Google Stitch MCP API Key** (`AQ.*` from `mcp_config.json`) | `[REDACTED_STITCH_API_KEY]` | `coordinator/transcript.jsonl` (`1`), `coordinator/transcript_full.jsonl` (`1`) | Prevent exposure of live external MCP credential in the repository |
| **Host OpenAI Key Filename Pattern** (`sk-proj-*` observed in directory listing) | `[REDACTED_OPENAI_KEY]` | `coordinator/transcript_full.jsonl` (`1`) | Remove host-level API key pattern leaked via an early workspace parent listing |
| **Compact HS256 JWT Token** (`eyJ*.eyJ*.*` in pytest traceback & negative-test fixture) | `[REDACTED_JWT_TOKEN]` | `coordinator/transcript.jsonl` (`1`), `coordinator/transcript_full.jsonl` (`2`) | Remove bearer/JWT token literals captured in terminal output or negative-test strings |
| **Local `.env` Development `JWT_SECRET_KEY`** | `JWT_SECRET_KEY=[REDACTED_DEV_JWT_SECRET]` | `coordinator/transcript.jsonl` (`2`), `coordinator/transcript_full.jsonl` (`2`) | Remove old pre-rotation local development `.env` signing key (`replace-with-secure-random-secret-at-least-32-chars` from `.env.example` left intact) |
| **Machine-Specific Host Home Path** | `<USER_HOME>` | `coordinator/transcript.jsonl` (`3,351`), `coordinator/transcript_full.jsonl` (`4,030`), `subagent-browser-discover-f84e7354/transcript.jsonl` (`7`), `subagent-browser-discover-f84e7354/transcript_full.jsonl` (`7`) | Scrub host OS user profile directory paths while keeping project-relative paths intact |

**Non-Secret Test & Public Values Preserved:**
- Local/example PostgreSQL development password `ashvaleela_dev_pw` (already documented verbatim in tracked `backend/.env.example` and `README.md`), unit/integration test passwords (`AdminPass123`, `CustomerPass123`), demo personas (`Rohan Kulkarni`, `rohan@gmail.com`, `ananya@ashvaleela.in`), and the public Git commit author (`Jisto Prakash <jisto@akrm-project.com>`) remain unmodified.

---

## 4. Git Co-Authorship & Attribution Convention

Per the Incubyte assessment requirements, all AI-assisted commits (`#1`–`#16` on `main`) carry the following `Co-authored-by` trailers preceded by two blank lines:

```text
Co-authored-by: Google Antigravity <antigravity-support@google.com>
Co-authored-by: ChatGPT <support@openai.com>
```

- **Vendor Contact Addresses:** `<antigravity-support@google.com>` and `<support@openai.com>` are official vendor-published contact addresses used here strictly for assessment attribution; they are **not** verified GitHub co-author accounts.
- **Google Stitch:** Contributed the AshvaLeela visual identity, design tokens, and responsive desktop/mobile HTML/CSS screens via Google Stitch (`DESIGN_V2` project `"Event Ticket Booking Platform"`, `projects/18210644419074434852`). No `Co-authored-by` trailer was added for Google Stitch because no official vendor email address has been verified for Stitch; its contribution is recorded transparently here and in `README.md` (`My AI Usage`).

---

## 5. Remaining History Export Limitations

1. **Google Stitch Prompt History (`projects/18210644419074434852` — `"Event Ticket Booking Platform"`):**
   - **Purpose:** UI/UX design generation (`31` screen HTML/design nodes + Tailwind/typography tokens, updated `2026-12-12T12:13:36.824642Z`).
   - **Limitation:** The Stitch MCP interface exposes generated HTML and screen metadata (`get_screen` / `download_file`), **not** the conversational prompt history entered in the Google Stitch web editor. Those prompts could not be exported programmatically via MCP and are not included as fabricated transcripts.
2. **Active Coordinator Session Appending (`ac69f645-44a7-4bdb-831b-e0c5314c15e6`):**
   - Because this coordinator conversation remains active until the final commit and GitHub push complete, the live log at `<APP_DATA_DIR>` continues appending on the final execution steps. The copies under `prompts/antigravity/coordinator/` represent a verified point-in-time snapshot captured through line `2,619` (immediately prior to the final verification, commit, and remote push).
