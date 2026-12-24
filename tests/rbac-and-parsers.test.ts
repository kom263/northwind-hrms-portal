import { describe, it, expect } from "vitest";
import {
  canApproveOrRejectLeave,
  canEditEmployee,
  canMarkAttendance,
  canViewEmployee,
  SessionUser,
} from "../src/lib/auth";
import {
  loadJobDescriptionAndResumes,
  loadPolicySections,
} from "../src/lib/ai";

const hrUser: SessionUser = {
  id: "hr-1",
  employeeCode: "NW-001",
  name: "Maya Chen",
  email: "hr@northwindlabs.io",
  role: "hr_admin",
  department: "People & HR",
  title: "VP of People",
  managerId: null,
  isActive: true,
  joinDate: "2022-03-15",
};

const managerUser: SessionUser = {
  id: "mgr-1",
  employeeCode: "NW-003",
  name: "Liam O'Connor",
  email: "manager@northwindlabs.io",
  role: "manager",
  department: "Engineering",
  title: "Engineering Manager",
  managerId: "hr-1",
  isActive: true,
  joinDate: "2022-06-01",
};

const employeeA: SessionUser = {
  id: "emp-a",
  employeeCode: "NW-007",
  name: "Priya Nair",
  email: "employee@northwindlabs.io",
  role: "employee",
  department: "Engineering",
  title: "Senior Software Engineer",
  managerId: "mgr-1",
  isActive: true,
  joinDate: "2023-09-01",
};

const employeeB: SessionUser = {
  id: "emp-b",
  employeeCode: "NW-015",
  name: "Amara Okafor",
  email: "amara.okafor@northwindlabs.io",
  role: "employee",
  department: "Product",
  title: "Senior Product Manager",
  managerId: "mgr-other",
  isActive: true,
  joinDate: "2023-10-16",
};

describe("Server-side RBAC Authorization Rules", () => {
  it("blocks an employee from viewing or editing another employee's record", () => {
    expect(canViewEmployee(employeeA, employeeA)).toBe(true);
    expect(canViewEmployee(employeeA, employeeB)).toBe(false);
    expect(canEditEmployee(employeeA, employeeA)).toBe(true);
    expect(canEditEmployee(employeeA, employeeB)).toBe(false);
  });

  it("allows managers to view and approve leave for their own team only", () => {
    expect(canViewEmployee(managerUser, employeeA)).toBe(true);
    expect(canViewEmployee(managerUser, employeeB)).toBe(false);

    expect(canApproveOrRejectLeave(managerUser, employeeA)).toBe(true);
    expect(canApproveOrRejectLeave(managerUser, employeeB)).toBe(false);
    // Cannot self-approve
    expect(canApproveOrRejectLeave(managerUser, managerUser)).toBe(false);
  });

  it("grants HR admin full access across employees while blocking self-approval of leave", () => {
    expect(canViewEmployee(hrUser, employeeB)).toBe(true);
    expect(canEditEmployee(hrUser, employeeB)).toBe(true);
    expect(canApproveOrRejectLeave(hrUser, employeeB)).toBe(true);
    expect(canMarkAttendance(hrUser, employeeB)).toBe(true);
    expect(canApproveOrRejectLeave(hrUser, hrUser)).toBe(false);
  });
});

describe("Document Parsers (Plain Rules)", () => {
  it("extracts sections from data/policy.pdf", async () => {
    const sections = await loadPolicySections();
    expect(sections.length).toBeGreaterThanOrEqual(6);
    expect(sections[0].title).toMatch(/Section 1/i);
  });

  it("loads job description requirements and 5 resumes from data/", async () => {
    const { jobTitle, requirements, resumes } =
      await loadJobDescriptionAndResumes();
    expect(jobTitle).toContain("Senior Full-Stack Engineer");
    expect(requirements).toHaveLength(6);
    expect(resumes).toHaveLength(5);
  });
});
