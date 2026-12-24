import { describe, it, expect } from "vitest";
import {
  calculateCasualEntitlement,
  calculateSickEntitlement,
  computeLeaveBalances,
  countLeaveWorkingDays,
  validateLeaveRequest,
} from "../src/lib/leave-engine";

const HOLIDAYS_2026 = [
  "2026-01-01",
  "2026-01-19",
  "2026-05-25", // Memorial Day (Monday)
  "2026-07-03", // Independence Day Observed (Friday)
  "2026-09-07", // Labor Day (Monday)
  "2026-12-25", // Christmas Day (Friday)
];

describe("Leave Rules Engine (Section 3)", () => {
  it("1. Casual leave: credits 1 day per month up to 12/year with no carry-forward", () => {
    // Full-year employee joined in 2024
    const mar = calculateCasualEntitlement(
      "2024-03-01",
      2026,
      new Date("2026-03-20T00:00:00Z")
    );
    expect(mar.entitled).toBe(3);
    expect(mar.annualCap).toBe(12);

    const dec = calculateCasualEntitlement(
      "2024-03-01",
      2026,
      new Date("2026-12-24T00:00:00Z")
    );
    expect(dec.entitled).toBe(12);

    // No carry-forward: on Jan 5, 2027, only 1 day for 2027 (even if 0 used in 2026)
    const balances2027 = computeLeaveBalances(
      "2024-03-01",
      [],
      2027,
      new Date("2027-01-05T00:00:00Z")
    );
    expect(balances2027.casual.entitled).toBe(1);
    expect(balances2027.casual.available).toBe(1);
  });

  it("2. Sick leave: credits 8 days on 1 January for existing employees", () => {
    const jan1 = calculateSickEntitlement(
      "2023-09-01",
      2026,
      new Date("2026-01-01T00:00:00Z")
    );
    expect(jan1.entitled).toBe(8);
    expect(jan1.annualCap).toBe(8);
  });

  it("3. Excludes weekends and supplied holidays when counting leave days across a holiday weekend", () => {
    // Fri July 3 (Holiday) + Sat July 4 + Sun July 5 + Mon July 6 (Working) + Tue July 7 (Working)
    const breakdown = countLeaveWorkingDays(
      "2026-07-02", // Thu
      "2026-07-07", // Tue
      HOLIDAYS_2026
    );
    expect(breakdown.skippedHolidays).toEqual(["2026-07-03"]);
    expect(breakdown.skippedWeekends).toEqual(["2026-07-04", "2026-07-05"]);
    expect(breakdown.countedDates).toEqual([
      "2026-07-02",
      "2026-07-06",
      "2026-07-07",
    ]);
    expect(breakdown.workingDays).toBe(3);
  });

  it("4. Rejects a leave request that spans only weekends and holidays (0 chargeable days)", () => {
    // Fri Dec 25 (Christmas) through Sun Dec 27
    const res = validateLeaveRequest({
      joinDate: "2024-01-01",
      type: "casual",
      startDate: "2026-12-25",
      endDate: "2026-12-27",
      holidayDates: HOLIDAYS_2026,
      existingRequests: [],
      asOfDate: new Date("2026-12-20T00:00:00Z"),
    });
    expect(res.valid).toBe(false);
    expect(res.error).toMatch(/0 chargeable leave days/i);
  });

  it("5. Blocks overlapping pending or approved requests, but allows re-applying over rejected/cancelled", () => {
    const existing = [
      {
        id: "r1",
        type: "casual",
        startDate: "2026-08-10",
        endDate: "2026-08-12",
        workingDays: 3,
        status: "approved",
      },
      {
        id: "r2",
        type: "casual",
        startDate: "2026-08-18",
        endDate: "2026-08-19",
        workingDays: 2,
        status: "pending",
      },
      {
        id: "r3",
        type: "casual",
        startDate: "2026-09-01",
        endDate: "2026-09-02",
        workingDays: 2,
        status: "cancelled",
      },
    ];

    const overlapApproved = validateLeaveRequest({
      joinDate: "2024-01-01",
      type: "sick",
      startDate: "2026-08-12",
      endDate: "2026-08-13",
      holidayDates: HOLIDAYS_2026,
      existingRequests: existing,
      asOfDate: new Date("2026-08-01T00:00:00Z"),
    });
    expect(overlapApproved.valid).toBe(false);
    expect(overlapApproved.error).toMatch(/overlap.*approved/i);

    const overlapPending = validateLeaveRequest({
      joinDate: "2024-01-01",
      type: "casual",
      startDate: "2026-08-17",
      endDate: "2026-08-18",
      holidayDates: HOLIDAYS_2026,
      existingRequests: existing,
      asOfDate: new Date("2026-08-01T00:00:00Z"),
    });
    expect(overlapPending.valid).toBe(false);
    expect(overlapPending.error).toMatch(/overlap.*pending/i);

    const reApplyOverCancelled = validateLeaveRequest({
      joinDate: "2024-01-01",
      type: "casual",
      startDate: "2026-09-01",
      endDate: "2026-09-02",
      holidayDates: HOLIDAYS_2026,
      existingRequests: existing,
      asOfDate: new Date("2026-09-01T00:00:00Z"),
    });
    expect(reApplyOverCancelled.valid).toBe(true);
  });

  it("6. Pending requests reserve balance and block requests exceeding remaining available days", () => {
    // As of April 2026: 4 casual days accrued. 2 approved, 1 pending -> 1 available.
    const existing = [
      {
        id: "r1",
        type: "casual",
        startDate: "2026-02-02",
        endDate: "2026-02-03",
        workingDays: 2,
        status: "approved",
      },
      {
        id: "r2",
        type: "casual",
        startDate: "2026-04-06",
        endDate: "2026-04-06",
        workingDays: 1,
        status: "pending",
      },
    ];

    const overLimit = validateLeaveRequest({
      joinDate: "2024-01-01",
      type: "casual",
      startDate: "2026-04-20",
      endDate: "2026-04-21", // 2 days > 1 available
      holidayDates: HOLIDAYS_2026,
      existingRequests: existing,
      asOfDate: new Date("2026-04-10T00:00:00Z"),
    });
    expect(overLimit.valid).toBe(false);
    expect(overLimit.error).toMatch(/insufficient casual leave balance/i);
  });

  it("7. Mid-year joiners receive pro-rated casual and sick leave balances", () => {
    // Joined July 6, 2026 -> 6 remaining months (Jul-Dec):
    // Casual as of Oct 2026: Jul, Aug, Sep, Oct = 4 days (annual cap 6)
    // Sick for 2026: round(6/12 * 8) = 4 days
    const bal = computeLeaveBalances(
      "2026-07-06",
      [],
      2026,
      new Date("2026-10-15T00:00:00Z")
    );
    expect(bal.casual.entitled).toBe(4);
    expect(bal.casual.annualCap).toBe(6);
    expect(bal.sick.entitled).toBe(4);

    // Joined Oct 1, 2026 -> 3 remaining months (Oct-Dec):
    // Casual as of Dec 2026 = 3; Sick = round(3/12 * 8) = 2
    const lateJoiner = computeLeaveBalances(
      "2026-10-01",
      [],
      2026,
      new Date("2026-12-20T00:00:00Z")
    );
    expect(lateJoiner.casual.entitled).toBe(3);
    expect(lateJoiner.sick.entitled).toBe(2);
  });

  it("8. Cancelling or rejecting a request returns days back to available balance", () => {
    const asOf = new Date("2026-05-10T00:00:00Z"); // 5 casual accrued
    const pendingList = [
      {
        id: "r1",
        type: "casual",
        startDate: "2026-05-18",
        endDate: "2026-05-20",
        workingDays: 3,
        status: "pending",
      },
    ];

    const beforeCancel = computeLeaveBalances("2024-01-01", pendingList, 2026, asOf);
    expect(beforeCancel.casual.pending).toBe(3);
    expect(beforeCancel.casual.available).toBe(2);

    const afterCancel = computeLeaveBalances(
      "2024-01-01",
      [{ ...pendingList[0], status: "cancelled" }],
      2026,
      asOf
    );
    expect(afterCancel.casual.pending).toBe(0);
    expect(afterCancel.casual.available).toBe(5);

    const afterReject = computeLeaveBalances(
      "2024-01-01",
      [{ ...pendingList[0], status: "rejected" }],
      2026,
      asOf
    );
    expect(afterReject.casual.pending).toBe(0);
    expect(afterReject.casual.available).toBe(5);
  });
});
