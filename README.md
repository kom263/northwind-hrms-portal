# Northwind Labs - AI-Powered HRMS Portal

An internal HR Management System built for **Northwind Labs** (40-person company) with strict server-side Role-Based Access Control (RBAC), deterministic leave-balance & holiday calculations, persistent SQLite storage, and LLM-powered Policy Assistant & Resume Screening with graceful no-API-key fallback.

---

## Quick Start (3 Commands on Mac, Windows & Linux)

Requires **Node.js 20+** and **npm** (no pre-existing `.env` file needed; `npm run db:setup` safely generates a local `.env` with `DATABASE_URL` and a cryptographically random `SESSION_SECRET`).

```bash
npm install
npm run db:setup
npm run dev
```

Open **http://localhost:3000** in your browser.

> **Optional AI Configuration:** Add `OPENAI_API_KEY`, `GEMINI_API_KEY`, or `ANTHROPIC_API_KEY` to `.env` (auto-created by `npm run db:setup`) and restart `npm run dev`. Without an API key, the portal runs normally with AI features clearly marked disabled.
>
> **Security Note:** Never commit `.env` or use predictable placeholder secrets in `SESSION_SECRET`. The server refuses to sign or verify sessions if `SESSION_SECRET` is missing, shorter than 32 characters, or matches a known default.

### Automated Tests

```bash
npm test
```

---

## Demo Logins (All 3 Roles)

Password for all seeded accounts: **`Northwind2026!`**

| Role | Name | Email | Access Scope |
| :--- | :--- | :--- | :--- |
| **HR Admin** | Maya Chen | `hr@northwindlabs.io` | Full org access, add/edit/deactivate employees, assign managers, all attendance & leaves, AI Resume Screening. |
| **Manager** | Liam O'Connor | `manager@northwindlabs.io` | Own profile + Engineering direct reports only (view team, approve/reject team leave). |
| **Employee** | Priya Nair | `employee@northwindlabs.io` | Own profile (contact info only), own attendance, own leave requests, Policy Assistant. |
| **Deactivated** | Owen Carter | `former.emp@northwindlabs.io` | Login blocked (`403`); historical attendance & leave records preserved. |

---

## Leave Rules & Unclear-Rule Decisions (Section 3)

1. **Casual Leave Accrual Timing**:
   - *Decision*: Credited **1 day on the 1st of each month** (12 days/year, no carry-forward). Employees may apply up to their **accrued-to-date** balance (rather than borrowing against future unaccrued months). On January 1, unused casual leave resets to `0` and month 1 begins with `1` day.
2. **Sick Leave Entitlement & Carry-Forward**:
   - *Decision*: Credited **8 days on January 1** each year with **no carry-forward** into the next calendar year.
3. **Mid-Year Joiner Pro-Ration**:
   - *Decision*: Joining on or before the **15th** of a month counts the joining month; joining after the 15th begins accrual on the 1st of the following month.
   - **Casual Leave**: `1 day/month` starting from the eligible joining month (`annualCap = 12 - startMonth + 1`).
   - **Sick Leave**: `Math.round((remainingMonths / 12) * 8)` (e.g., July 6 joiner -> 6 months remaining -> 4 days; October 1 joiner -> 3 months remaining -> 2 days).
4. **Weekends, Holidays & Zero-Day Requests**:
   - Saturdays, Sundays, and dates in `data/holidays.json` are excluded from chargeable working days. Requests spanning only weekends/holidays (`0` working days) are rejected with a clear validation message.
5. **Cross-Year Requests**:
   - *Decision*: Leave requests cannot span across December 31 into January 1; employees submit separate requests per calendar year so annual caps and no-carry-forward accounting stay unambiguous.
6. **Self-Approval & Cancellation**:
   - *Decision*: Managers and HR Admins **cannot approve their own leave**. Employees can cancel `pending` requests anytime, and `approved` requests only before `startDate` (`HR Admin` can cancel any non-final request).
7. **Self-Editable Profile Fields & Manager Reassignment**:
   - *Decision*: Non-HR employees may edit only `name`, `phone`, and `location` on their own record; attempting to modify `role`, `managerId`, `joinDate`, `isActive`, or another employee's record is rejected server-side with `403 Forbidden`. HR cannot deactivate or demote a manager while active direct reports remain assigned to them.
8. **Attendance Marking Scope**:
   - *Decision*: Employees may mark/update their own attendance for non-future valid dates (`<= today`), Managers may mark for their direct reports, and HR Admins may mark for any active employee. Invalid calendar dates and future dates are rejected (`400`).

---

## AI vs. Plain Deterministic Rules (Section 4)

| Feature | Plain Rules (Deterministic Code) | Real LLM Call |
| :--- | :--- | :--- |
| **Core HRMS & Leave** | All RBAC checks (`src/lib/auth.ts`), leave accrual, weekend/holiday exclusion, overlap detection, balance reservation, and SQLite transactions (`src/lib/leave-engine.ts`). | None |
| **Policy Assistant** | PDF text extraction via `pdf-parse` and heading-based splitting (`loadPolicySections` in `src/lib/ai.ts`). | Answering employee questions strictly from extracted sections, returning cited sections or `"I don't know"`. |
| **Resume Screening** | Parsing JD requirements and reading `.pdf`, `.docx`, `.txt`, and `.md` resumes (`extractDocumentText`), plus verbatim substring verification (`verifyScreeningMatch`) rejecting missing or unverified quotes. | Evaluating each `(resume, requirement)` pair (`Supported` / `Not Supported`) and extracting verbatim supporting quotes. |

---

## Replacing Seed & AI Input Files

To load your own assessment attachments, place them in `data/` and re-run `npm run seed`:
- `data/employees.json` - employee roster
- `data/holidays.json` - holiday calendar (`YYYY-MM-DD`, `name`)
- `data/policy.pdf` - HR policy PDF
- `data/job_description.txt` - role & numbered requirements (also supports `.md`, `.pdf`, `.docx`)
- `data/resumes/*` - candidate resumes (supports `.pdf`, `.docx`, `.txt`, `.md`)
