import { z } from "zod";
import { parseIsoDateUTC } from "@/lib/leave-engine";

export const ISO_DATE = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format")
  .refine((val) => {
    try {
      parseIsoDateUTC(val);
      return true;
    } catch {
      return false;
    }
  }, "Date must be a valid calendar date");

export const loginSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});

export const createEmployeeSchema = z.object({
  employeeCode: z
    .string()
    .trim()
    .min(2, "Employee code is required")
    .max(20)
    .optional(),
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(100),
  email: z.string().trim().email("Valid email address is required"),
  password: z
    .string()
    .min(6, "Password must be at least 6 characters")
    .optional(),
  role: z.enum(["hr_admin", "manager", "employee"]).default("employee"),
  department: z.string().trim().min(2, "Department is required").max(80),
  title: z.string().trim().min(2, "Job title is required").max(100),
  phone: z.string().trim().max(30).optional().nullable(),
  location: z.string().trim().max(80).optional().nullable(),
  joinDate: ISO_DATE,
  managerId: z.string().trim().optional().nullable(),
});

export const updateEmployeeHRSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  email: z.string().trim().email().optional(),
  role: z.enum(["hr_admin", "manager", "employee"]).optional(),
  department: z.string().trim().min(2).max(80).optional(),
  title: z.string().trim().min(2).max(100).optional(),
  phone: z.string().trim().max(30).optional().nullable(),
  location: z.string().trim().max(80).optional().nullable(),
  joinDate: ISO_DATE.optional(),
  managerId: z.string().trim().optional().nullable(),
  isActive: z.boolean().optional(),
});

export const updateEmployeeSelfSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(100).optional(),
  phone: z.string().trim().max(30).optional().nullable(),
  location: z.string().trim().max(80).optional().nullable(),
});

export const markAttendanceSchema = z.object({
  employeeId: z.string().trim().min(1, "Employee ID is required"),
  date: ISO_DATE,
  status: z.enum(["present", "absent", "half-day"]),
  note: z.string().trim().max(250).optional().nullable(),
});

export const createLeaveSchema = z.object({
  type: z.enum(["casual", "sick"]),
  startDate: ISO_DATE,
  endDate: ISO_DATE,
  reason: z
    .string()
    .trim()
    .min(3, "Please provide a brief reason (at least 3 characters)")
    .max(500),
});

export const reviewLeaveSchema = z.object({
  reviewNote: z.string().trim().max(300).optional().nullable(),
});

export const policyAskSchema = z.object({
  question: z
    .string()
    .trim()
    .min(3, "Question must be at least 3 characters")
    .max(500),
});
