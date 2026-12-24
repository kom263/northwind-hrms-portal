import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import crypto from "crypto";
import { SignJWT } from "jose";
import {
  signSessionToken,
  validateSessionSecret,
  verifySessionToken,
} from "../src/lib/auth";
import {
  ISO_DATE,
  createEmployeeSchema,
  markAttendanceSchema,
} from "../src/lib/validation";
import {
  extractDocumentText,
  groundPolicyResponse,
  verifyScreeningMatch,
} from "../src/lib/ai";
import {
  computeLeaveBalances,
  countLeaveWorkingDays,
  validateLeaveRequest,
} from "../src/lib/leave-engine";

describe("Step 1: Session Secret & JWT Security", () => {
  const originalSecret = process.env.SESSION_SECRET;

  beforeEach(() => {
    process.env.SESSION_SECRET = crypto.randomBytes(48).toString("hex");
  });

  afterEach(() => {
    if (originalSecret === undefined) {
      delete process.env.SESSION_SECRET;
    } else {
      process.env.SESSION_SECRET = originalSecret;
    }
  });

  it("rejects missing, short, or known-default SESSION_SECRET values", () => {
    expect(() => validateSessionSecret(undefined)).toThrow(/SESSION_SECRET/i);
    expect(() => validateSessionSecret("")).toThrow(/SESSION_SECRET/i);
    expect(() => validateSessionSecret("too-short-secret")).toThrow(
      /SESSION_SECRET/i
    );
    expect(() =>
      validateSessionSecret("northwind-local-dev-session-secret-change-me")
    ).toThrow(/SESSION_SECRET/i);
    expect(() =>
      validateSessionSecret("replace-with-a-random-32-char-secret")
    ).toThrow(/SESSION_SECRET/i);
  });

  it("signs and verifies valid tokens and rejects forged or malformed JWTs", async () => {
    const validSecret = crypto.randomBytes(48).toString("hex");
    process.env.SESSION_SECRET = validSecret;

    const token = await signSessionToken("user-123");
    const verified = await verifySessionToken(token);
    expect(verified).toEqual({ userId: "user-123" });

    // Forged JWT signed with another secret must fail
    const forgedToken = await new SignJWT({ sub: "hr-admin-1" })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime("7d")
      .sign(
        new TextEncoder().encode(
          "northwind-local-dev-session-secret-change-me"
        )
      );
    expect(await verifySessionToken(forgedToken)).toBeNull();

    // Malformed JWT must fail
    expect(await verifySessionToken("not.a.valid.jwt")).toBeNull();
  });
});

describe("Step 2: Genuine ISO Calendar Date Validation", () => {
  it("rejects impossible calendar dates", () => {
    expect(ISO_DATE.safeParse("2026-02-30").success).toBe(false);
    expect(ISO_DATE.safeParse("2026-13-45").success).toBe(false);
    expect(ISO_DATE.safeParse("2026-04-31").success).toBe(false);

    expect(
      markAttendanceSchema.safeParse({
        employeeId: "emp-1",
        date: "2026-02-30",
        status: "present",
      }).success
    ).toBe(false);

    expect(
      createEmployeeSchema.safeParse({
        name: "Test User",
        email: "test@northwindlabs.io",
        department: "Engineering",
        title: "Engineer",
        joinDate: "2026-04-31",
      }).success
    ).toBe(false);
  });

  it("accepts valid leap-year and boundary calendar dates", () => {
    expect(ISO_DATE.safeParse("2024-02-29").success).toBe(true);
    expect(ISO_DATE.safeParse("2026-02-28").success).toBe(true);
    expect(ISO_DATE.safeParse("2026-12-31").success).toBe(true);
  });
});

describe("Step 3: Resume Screening Evidence & Format Verification", () => {
  const resumeText = [
    "Arjun Mehta — Senior Software Engineer",
    "- Architected customer billing dashboards using TypeScript, Next.js, and React across 5+ production releases.",
    "- Wrote 180+ automated unit and integration tests using Vitest and Playwright.",
  ].join("\n");

  it("accepts Supported only when quote exists verbatim in resume text", () => {
    const valid = verifyScreeningMatch(
      "4+ years TypeScript and React",
      {
        supported: true,
        quote:
          "Architected customer billing dashboards using TypeScript, Next.js, and React across 5+ production releases.",
        explanation: "Direct production experience listed.",
      },
      resumeText
    );
    expect(valid.supported).toBe(true);
    expect(valid.status).toBe("Supported");
    expect(valid.quoteVerifiedInResume).toBe(true);
  });

  it("rejects fabricated or missing quotes even if LLM marks supported=true", () => {
    const fabricated = verifyScreeningMatch(
      "AWS EKS experience",
      {
        supported: true,
        quote: "Operated Kubernetes clusters on AWS EKS for 5 years.",
        explanation: "Claimed by LLM.",
      },
      resumeText
    );
    expect(fabricated.supported).toBe(false);
    expect(fabricated.status).toBe("Insufficient Evidence");
    expect(fabricated.quoteVerifiedInResume).toBe(false);
    expect(fabricated.quote).toBeNull();

    const missingQuote = verifyScreeningMatch(
      "Mentoring junior engineers",
      {
        supported: true,
        quote: null,
        explanation: "Claimed without quote.",
      },
      resumeText
    );
    expect(missingQuote.supported).toBe(false);
    expect(missingQuote.status).toBe("Insufficient Evidence");
  });

  it("extracts PDF text and explicitly throws on unsupported resume extensions", async () => {
    const pdfText = await extractDocumentText(
      path.join(process.cwd(), "data", "policy.pdf")
    );
    expect(pdfText).toContain("Section 1");

    const tmpFile = path.join(os.tmpdir(), `unsupported-${Date.now()}.rtf`);
    fs.writeFileSync(tmpFile, "dummy");
    try {
      await expect(extractDocumentText(tmpFile)).rejects.toThrow(
        /Unsupported document format/i
      );
    } finally {
      fs.unlinkSync(tmpFile);
    }
  });

  it("adversarial: rejects verbatim resume quotes that are irrelevant to the requirement", () => {
    const fullResume = [
      "Diana Lind — Junior Frontend Developer",
      "Email: diana.lind@example.com | Location: Seattle, WA",
      "B.S. in Computer Science, University of Washington (2024)",
    ].join("\n");

    const irrelevant = verifyScreeningMatch(
      "Experience deploying and operating containerized applications on AWS or GCP.",
      {
        supported: true,
        quote: "Email: diana.lind@example.com | Location: Seattle, WA",
        explanation: "Candidate has a valid email.",
      },
      fullResume
    );

    expect(irrelevant.quoteVerifiedInResume).toBe(true);
    expect(irrelevant.supported).toBe(false);
    expect(irrelevant.status).toBe("Insufficient Evidence");
    expect(irrelevant.quote).toBeNull();
  });

  it("adversarial: rejects ungrounded policy answers and strips irrelevant section citations", () => {
    const sections = [
      {
        id: "Section 1",
        title: "Section 1: Work Hours and Hybrid Work Policy",
        content:
          "Standard working hours are 9:30 AM to 6:00 PM Monday through Friday. Office-based employees work on-site Tuesday, Wednesday, and Thursday.",
      },
      {
        id: "Section 4",
        title: "Section 4: Home Office and Travel Expense Reimbursement",
        content:
          "New employees receive a one-time $600 USD stipend for ergonomic desk, chair, or monitor purchases within their first 90 days.",
      },
    ];

    // Hallucinated outside fact falsely citing Section 1
    const ungrounded = groundPolicyResponse(
      "Northwind Labs matches 401(k) contributions up to 6%.",
      ["Section 1"],
      sections
    );
    expect(ungrounded.answer).toBe("I don't know");
    expect(ungrounded.citations).toEqual([]);

    // Valid answer with one spurious citation and one genuine citation
    const partialCite = groundPolicyResponse(
      "New employees receive a one-time $600 USD stipend for ergonomic desk purchases.",
      ["Section 1", "Section 4"],
      sections
    );
    expect(partialCite.answer).toContain("$600");
    expect(partialCite.citations.map((c) => c.sectionId)).toEqual(["Section 4"]);
  });
});

describe("Step 4 & Leave Edge Cases: >20 Requests, Leap Year, Approval Transition", () => {
  it("computes balances accurately across more than 20 leave requests", () => {
    // 22 approved/pending requests in 2026: 10 casual approved (1d each) + 12 sick/cancelled
    const requests = [
      ...Array.from({ length: 10 }, (_, i) => ({
        id: `c-${i}`,
        type: "casual",
        startDate: `2026-${String((i % 9) + 1).padStart(2, "0")}-10`,
        endDate: `2026-${String((i % 9) + 1).padStart(2, "0")}-10`,
        workingDays: 1,
        status: "approved",
      })),
      ...Array.from({ length: 12 }, (_, i) => ({
        id: `s-${i}`,
        type: "sick",
        startDate: `2026-${String((i % 9) + 1).padStart(2, "0")}-15`,
        endDate: `2026-${String((i % 9) + 1).padStart(2, "0")}-15`,
        workingDays: 1,
        status: i < 5 ? "approved" : "cancelled",
      })),
    ];

    expect(requests.length).toBe(22);
    const bal = computeLeaveBalances(
      "2023-01-01",
      requests,
      2026,
      new Date("2026-12-20T00:00:00Z")
    );
    expect(bal.casual.approved).toBe(10);
    expect(bal.casual.available).toBe(2);
    expect(bal.sick.approved).toBe(5);
    expect(bal.sick.available).toBe(3);
  });

  it("handles leap year Feb 29 and rejects cross-year Dec-Jan spans", () => {
    const leap = countLeaveWorkingDays("2024-02-28", "2024-03-01", []);
    expect(leap.countedDates).toEqual(["2024-02-28", "2024-02-29", "2024-03-01"]);
    expect(leap.workingDays).toBe(3);

    const crossYear = validateLeaveRequest({
      joinDate: "2023-01-01",
      type: "casual",
      startDate: "2026-12-30",
      endDate: "2027-01-04",
      holidayDates: [],
      existingRequests: [],
      asOfDate: new Date("2026-12-24T00:00:00Z"),
    });
    expect(crossYear.valid).toBe(false);
    expect(crossYear.error).toMatch(/calendar years/i);
  });

  it("does not double-deduct balance when pending request transitions to approved", () => {
    const asOf = new Date("2026-06-15T00:00:00Z"); // 6 casual
    const pending = [
      {
        id: "r1",
        type: "casual",
        startDate: "2026-06-22",
        endDate: "2026-06-23",
        workingDays: 2,
        status: "pending",
      },
    ];
    const before = computeLeaveBalances("2024-01-01", pending, 2026, asOf);
    const after = computeLeaveBalances(
      "2024-01-01",
      [{ ...pending[0], status: "approved" }],
      2026,
      asOf
    );
    expect(before.casual.available).toBe(4);
    expect(after.casual.available).toBe(4);
    expect(after.casual.pending).toBe(0);
    expect(after.casual.approved).toBe(2);
  });
});
