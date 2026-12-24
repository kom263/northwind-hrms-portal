# Northwind Labs HRMS Portal - One-Page Engineering Note

## 1. Decisions Made Where the Brief Was Unclear
- **Casual leave accrual vs. borrowing**: Credited 1 day on the 1st of each month and capped applications at *earned-to-date* balance rather than allowing negative/borrowed balances against future months.
- **Mid-year joiner pro-ration**: Applied a 15th-of-month cutoff (`day <= 15` includes the joining month, `day > 15` starts the following month). Casual leave accrues 1/month from that month; sick leave pro-rates as `round((remainingMonths / 12) * 8)`.
- **Cross-year leave requests**: Disallowed single requests spanning Dec 31 → Jan 1 so annual no-carry-forward accounting remains exact.
- **Self-editing & self-approval**: Restricted employees to editing only `name`, `phone`, and `location` on their own profile (blocking `role`, `managerId`, `joinDate`, `isActive` on the server with `403`), and prevented managers/HR from approving their own leave.
- **Deactivated accounts**: Re-validated `isActive` against SQLite on every authenticated request (not only at login) so deactivating an employee immediately invalidates existing session cookies while preserving attendance and leave history.

## 2. AI Tools Used and For What
- **Antigravity (Gemini)**: Architecture planning, Prisma SQLite schema design, deterministic leave-engine implementation (`src/lib/leave-engine.ts`), server-side RBAC enforcement (`src/lib/auth.ts`), Next.js API routes & UI pages, Vitest test suite, and live verification.
- **In-App LLM Integration (`src/lib/ai.ts`)**: Used directly for Policy Assistant grounded Q&A (`data/policy.pdf`) and HR Resume Screening (`data/job_description.txt` + 5 resumes).

## 3. Two Things Caught & Fixed During Development
1. **`pdf-parse` v1.1.1 entry-point bundler trap**: Importing `pdf-parse` at its package root triggers its internal debug mode when bundled by Next.js (attempting to read a non-existent `./test/data/05-versions-space.pdf`). We caught this during build/runtime verification and fixed it by importing `pdf-parse/lib/pdf-parse.js` directly and adding `"pdf-parse"` to `serverExternalPackages` in `next.config.ts`.
2. **LLM quote hallucination risk in Resume Screening**: Relying solely on an LLM to "quote a supporting line" can produce slightly paraphrased or fabricated quotes. We added a deterministic post-check (`quoteVerifiedInResume`) in `src/lib/ai.ts` that normalizes whitespace and verifies the returned quote exists verbatim inside the candidate's resume text.

## 4. What I Would Do With One More Week
- **End-to-end Playwright suite**: Automate browser flows across all 3 roles plus live HTTP RBAC penetration tests (`employee` -> `GET /api/employees/[otherId]`, holiday-weekend leave submission, deactivated session invalidation).
- **Half-day leave requests & CSV/PDF upload UI**: Allow HR to upload new employee CSVs, holiday JSONs, and candidate PDFs directly in the browser instead of replacing files in `data/`.
- **Audit log & email/Slack notifications**: Persist an immutable audit table for all leave approvals, deactivations, and manager reassignments, and send notifications on pending/approved requests.
