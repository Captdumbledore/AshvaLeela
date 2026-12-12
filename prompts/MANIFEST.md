# AI Prompt & Session Manifest

Per the Incubyte assessment requirements, AI conversation histories must be preserved in `/prompts/` in their **original, unedited export formats** — without summarizing, converting, or rewriting them.

This manifest catalogs every AI session used during the AshvaLeela project, its current export status, and any manual exports still required before final submission.

---

## Session Inventory

| # | Tool / Platform | Session / Resource | Status | Location / Target Export | Completeness & Handling Notes |
| :---: | :--- | :--- | :---: | :--- | :--- |
| 1 | **Google Antigravity** | Primary Development Coordinator (`ac69f645-44a7-4bdb-831b-e0c5314c15e6`) | **LOCAL RAW LOGS PRESENT (NOT YET COPIED TO REPO)** | `<APP_DATA_DIR>/antigravity/brain/ac69f645-44a7-4bdb-831b-e0c5314c15e6/.system_generated/logs/` (`transcript.jsonl`, `transcript_full.jsonl`) | Observed at `1,020` lines / `1,836,944` bytes (`transcript.jsonl`) and `3,061,435` bytes (`transcript_full.jsonl`) prior to final documentation commits; **still growing** until all submission steps conclude. Export into `prompts/` only after completion and privacy review (see note below). |
| 2 | **Google Antigravity** | Browser Visual Reviewer Subagent (`274e6045-ad98-4751-b646-13f4d80411db`) | **LOCAL RAW LOGS PRESENT (NOT YET COPIED TO REPO)** | `<APP_DATA_DIR>/antigravity/brain/274e6045-ad98-4751-b646-13f4d80411db/.system_generated/logs/` (`transcript.jsonl`, `transcript_full.jsonl`) | Observed at `4` lines / `3,431` bytes (`transcript.jsonl`) and `3,418` bytes (`transcript_full.jsonl`). Delegated during Phase 5A layout review; finished idle. |
| 3 | **ChatGPT** | Engineering Architecture, API Contract Revisions & Phase Audit Conversations | **MISSING — MANUAL EXPORT REQUIRED** | Add verbatim ChatGPT exports directly under `prompts/` (e.g., `prompts/chatgpt-*.html`, `.md`, or `.json` from ChatGPT's native export) | Required to cover architecture specification refinements, security/concurrency review prompts, and phase-by-phase engineering approvals. Do **not** summarize or paraphrase these sessions. |
| 4 | **Google Stitch** | Design Project `"Event Ticket Booking Platform"` (`projects/18210644419074434852`) | **METADATA PRESENT IN STITCH MCP; CHAT TRANSCRIPT NOT EXPORTED** | Stitch Project `projects/18210644419074434852` (20 responsive screen instances + 1 design system node; created `2026-12-11T16:38:55Z`) | The Stitch MCP server exposes generated screen HTML/metadata, **not** the conversational prompt history entered in the Stitch web editor. Generated HTML/metadata alone is **incomplete** as a prompt log; export the original Stitch prompt history manually if Stitch provides one, and never treat HTML artifacts as chat transcripts. |

> **Unrelated Local Sessions Excluded:** Antigravity brain directory `f91a4f33-de3b-4934-8d01-ad785ad0f2f3` (`2026-09-26`) belongs to an unrelated prior workspace and is **not** part of AshvaLeela.

---

## Privacy & Integrity Guidance Before Copying Logs into `prompts/`

1. **Preserve Original Formats:** Copy native ChatGPT export files and Antigravity `.jsonl` logs verbatim without converting them to custom summaries.
2. **Wait Until Final Turn:** Because Antigravity writes to `ac69f645-44a7-4bdb-831b-e0c5314c15e6` on every turn, copy the finalized `.jsonl` logs only right before creating the final submission commit/bundle.
3. **Check for Local PII / Unintended Filesystem Output:** Early workspace inspection turns in the raw local `.jsonl` log reflect local Windows OS paths and directory listings on the host machine. Before committing raw `.jsonl` logs to a public GitHub repository, audit them for any unintended local filenames, host usernames, tokens, or personal information rather than committing host data blindly.
