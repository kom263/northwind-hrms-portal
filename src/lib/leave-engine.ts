export type LeaveType = "casual" | "sick";
export type LeaveStatus = "pending" | "approved" | "rejected" | "cancelled";

export interface ExistingLeaveRecord {
  id: string;
  type: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  workingDays: number;
  status: string;
}

export interface WorkingDayBreakdown {
  workingDays: number;
  totalCalendarDays: number;
  skippedWeekends: string[];
  skippedHolidays: string[];
  countedDates: string[];
}

export interface LeaveTypeBalance {
  type: LeaveType;
  entitled: number;
  annualCap: number;
  approved: number;
  pending: number;
  available: number;
}

export interface EmployeeLeaveBalances {
  year: number;
  casual: LeaveTypeBalance;
  sick: LeaveTypeBalance;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function parseIsoDateUTC(dateStr: string): Date {
  if (!DATE_RE.test(dateStr)) {
    throw new Error(`Invalid date format "${dateStr}". Expected YYYY-MM-DD.`);
  }
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    throw new Error(`Invalid calendar date "${dateStr}".`);
  }
  return dt;
}

export function formatIsoDateUTC(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function toUtcDateOnly(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
  );
}

/**
 * Counts chargeable leave days between startDate and endDate (inclusive),
 * excluding Saturdays, Sundays, and supplied company holidays.
 */
export function countLeaveWorkingDays(
  startDate: string,
  endDate: string,
  holidayDates: Iterable<string>
): WorkingDayBreakdown {
  const start = parseIsoDateUTC(startDate);
  const end = parseIsoDateUTC(endDate);

  if (end < start) {
    throw new Error("End date cannot be earlier than start date.");
  }

  const holidaySet = new Set(holidayDates);
  const skippedWeekends: string[] = [];
  const skippedHolidays: string[] = [];
  const countedDates: string[] = [];
  let totalCalendarDays = 0;

  for (
    let cur = new Date(start.getTime());
    cur <= end;
    cur.setUTCDate(cur.getUTCDate() + 1)
  ) {
    totalCalendarDays += 1;
    const iso = formatIsoDateUTC(cur);
    const dayOfWeek = cur.getUTCDay();
    if (dayOfWeek === 0 || dayOfWeek === 6) {
      skippedWeekends.push(iso);
    } else if (holidaySet.has(iso)) {
      skippedHolidays.push(iso);
    } else {
      countedDates.push(iso);
    }
  }

  return {
    workingDays: countedDates.length,
    totalCalendarDays,
    skippedWeekends,
    skippedHolidays,
    countedDates,
  };
}

/**
 * Determines the first eligible accrual month (1-12) for mid-year joiners.
 * Rule: Joining on or before the 15th includes the joining month;
 * joining after the 15th begins accrual on the 1st of the following month.
 */
function getEffectiveStartMonthInJoinYear(joinDate: Date): number {
  const month = joinDate.getUTCMonth() + 1; // 1..12
  const day = joinDate.getUTCDate();
  return day <= 15 ? month : month + 1;
}

/**
 * Calculates Casual Leave entitlement and annual cap for `targetYear` as of `asOfDate`.
 * - 12 days/year, credited 1 per month, no carry-forward.
 * - Mid-year joiners accrue 1 day/month starting from their eligible join month.
 */
export function calculateCasualEntitlement(
  joinDateInput: Date | string,
  targetYear: number,
  asOfDateInput: Date = new Date()
): { entitled: number; annualCap: number } {
  const joinDate =
    typeof joinDateInput === "string"
      ? parseIsoDateUTC(joinDateInput)
      : toUtcDateOnly(joinDateInput);
  const asOf = toUtcDateOnly(asOfDateInput);

  const joinYear = joinDate.getUTCFullYear();
  const asOfYear = asOf.getUTCFullYear();

  if (joinYear > targetYear) {
    return { entitled: 0, annualCap: 0 };
  }

  const startMonth =
    joinYear === targetYear ? getEffectiveStartMonthInJoinYear(joinDate) : 1;
  const annualCap = Math.max(0, 12 - startMonth + 1);

  if (targetYear > asOfYear) {
    return { entitled: 0, annualCap };
  }

  const effectiveMonth = targetYear < asOfYear ? 12 : asOf.getUTCMonth() + 1;
  if (effectiveMonth < startMonth) {
    return { entitled: 0, annualCap };
  }

  const accrued = Math.min(annualCap, effectiveMonth - startMonth + 1);
  return { entitled: accrued, annualCap };
}

/**
 * Calculates Sick Leave entitlement for `targetYear` as of `asOfDate`.
 * - 8 days/year, credited on 1 January, no carry-forward.
 * - Mid-year joiners receive pro-rated sick leave rounded to nearest integer:
 *   round((remainingMonths / 12) * 8).
 */
export function calculateSickEntitlement(
  joinDateInput: Date | string,
  targetYear: number,
  asOfDateInput: Date = new Date()
): { entitled: number; annualCap: number } {
  const joinDate =
    typeof joinDateInput === "string"
      ? parseIsoDateUTC(joinDateInput)
      : toUtcDateOnly(joinDateInput);
  const asOf = toUtcDateOnly(asOfDateInput);

  const joinYear = joinDate.getUTCFullYear();
  const asOfYear = asOf.getUTCFullYear();

  if (joinYear > targetYear) {
    return { entitled: 0, annualCap: 0 };
  }

  let annualCap = 8;
  if (joinYear === targetYear) {
    const startMonth = getEffectiveStartMonthInJoinYear(joinDate);
    const remainingMonths = Math.max(0, 12 - startMonth + 1);
    annualCap = Math.round((remainingMonths / 12) * 8);
  }

  if (targetYear > asOfYear) {
    return { entitled: 0, annualCap };
  }

  if (joinYear === targetYear && asOfYear === targetYear && asOf < joinDate) {
    return { entitled: 0, annualCap };
  }

  return { entitled: annualCap, annualCap };
}

/**
 * Computes Casual and Sick balances for a given calendar year.
 * Pending requests reserve balance; rejected and cancelled requests do not.
 */
export function computeLeaveBalances(
  joinDateInput: Date | string,
  requests: ExistingLeaveRecord[],
  targetYear: number,
  asOfDateInput: Date = new Date()
): EmployeeLeaveBalances {
  const casualCap = calculateCasualEntitlement(
    joinDateInput,
    targetYear,
    asOfDateInput
  );
  const sickCap = calculateSickEntitlement(
    joinDateInput,
    targetYear,
    asOfDateInput
  );

  const sumDays = (type: LeaveType, status: "approved" | "pending") =>
    requests
      .filter(
        (r) =>
          r.type === type &&
          r.status === status &&
          Number(r.startDate.slice(0, 4)) === targetYear
      )
      .reduce((acc, r) => acc + r.workingDays, 0);

  const casualApproved = sumDays("casual", "approved");
  const casualPending = sumDays("casual", "pending");
  const sickApproved = sumDays("sick", "approved");
  const sickPending = sumDays("sick", "pending");

  return {
    year: targetYear,
    casual: {
      type: "casual",
      entitled: casualCap.entitled,
      annualCap: casualCap.annualCap,
      approved: casualApproved,
      pending: casualPending,
      available: Math.max(0, casualCap.entitled - casualApproved - casualPending),
    },
    sick: {
      type: "sick",
      entitled: sickCap.entitled,
      annualCap: sickCap.annualCap,
      approved: sickApproved,
      pending: sickPending,
      available: Math.max(0, sickCap.entitled - sickApproved - sickPending),
    },
  };
}

export function datesOverlap(
  aStart: string,
  aEnd: string,
  bStart: string,
  bEnd: string
): boolean {
  return aStart <= bEnd && bStart <= aEnd;
}

export interface ValidateLeaveInput {
  joinDate: Date | string;
  type: LeaveType;
  startDate: string;
  endDate: string;
  holidayDates: Iterable<string>;
  existingRequests: ExistingLeaveRecord[];
  asOfDate?: Date;
}

export interface ValidateLeaveResult {
  valid: boolean;
  error?: string;
  breakdown?: WorkingDayBreakdown;
  balances?: EmployeeLeaveBalances;
}

/**
 * Validates a leave request against all Section 3 rules:
 * 1. Valid date range & single calendar year (no cross-year carry-forward ambiguity).
 * 2. Cannot start before employee's join date.
 * 3. Weekends & holidays excluded; at least 1 chargeable working day required.
 * 4. Cannot overlap any existing pending or approved leave request.
 * 5. Cannot exceed available balance (entitled - approved - pending).
 */
export function validateLeaveRequest(
  input: ValidateLeaveInput
): ValidateLeaveResult {
  let breakdown: WorkingDayBreakdown;
  try {
    breakdown = countLeaveWorkingDays(
      input.startDate,
      input.endDate,
      input.holidayDates
    );
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : "Invalid date range.",
    };
  }

  const startYear = Number(input.startDate.slice(0, 4));
  const endYear = Number(input.endDate.slice(0, 4));
  if (startYear !== endYear) {
    return {
      valid: false,
      error:
        "Leave requests cannot span across calendar years. Please submit separate requests per year.",
    };
  }

  const joinIso =
    typeof input.joinDate === "string"
      ? input.joinDate
      : formatIsoDateUTC(toUtcDateOnly(input.joinDate));
  if (input.startDate < joinIso) {
    return {
      valid: false,
      error: `Leave start date (${input.startDate}) cannot be earlier than your join date (${joinIso}).`,
    };
  }

  if (breakdown.workingDays === 0) {
    return {
      valid: false,
      error:
        "Selected date range contains only weekends and/or company holidays (0 chargeable leave days).",
      breakdown,
    };
  }

  const overlapping = input.existingRequests.find(
    (req) =>
      (req.status === "pending" || req.status === "approved") &&
      datesOverlap(input.startDate, input.endDate, req.startDate, req.endDate)
  );
  if (overlapping) {
    return {
      valid: false,
      error: `Leave dates overlap with an existing ${overlapping.status} request (${overlapping.startDate} to ${overlapping.endDate}).`,
      breakdown,
    };
  }

  const asOf = input.asOfDate ?? new Date();
  const balances = computeLeaveBalances(
    input.joinDate,
    input.existingRequests,
    startYear,
    asOf
  );
  const typeBalance = balances[input.type];

  if (breakdown.workingDays > typeBalance.available) {
    return {
      valid: false,
      error: `Insufficient ${input.type} leave balance: requested ${breakdown.workingDays} day(s), but only ${typeBalance.available} day(s) available (${typeBalance.entitled} entitled, ${typeBalance.approved} approved, ${typeBalance.pending} pending).`,
      breakdown,
      balances,
    };
  }

  return {
    valid: true,
    breakdown,
    balances,
  };
}
