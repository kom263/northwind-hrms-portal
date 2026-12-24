import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { createEmployeeSchema } from "@/lib/validation";
import {
  handleZodError,
  jsonError,
  requireActiveSession,
} from "@/lib/api-helpers";

const safeEmployeeSelect = {
  id: true,
  employeeCode: true,
  name: true,
  email: true,
  role: true,
  department: true,
  title: true,
  phone: true,
  location: true,
  joinDate: true,
  isActive: true,
  managerId: true,
  manager: {
    select: { id: true, name: true, email: true },
  },
  _count: {
    select: { reports: true },
  },
};

export async function GET(request: Request) {
  const auth = await requireActiveSession();
  if ("response" in auth) return auth.response;

  const { user } = auth;
  const { searchParams } = new URL(request.url);
  const search = searchParams.get("search")?.trim() || "";
  const activeParam = searchParams.get("active");

  const where: Record<string, unknown> = {};

  // Server-side RBAC scoping
  if (user.role === "employee") {
    where.id = user.id;
  } else if (user.role === "manager") {
    where.OR = [{ id: user.id }, { managerId: user.id }];
  }

  if (activeParam === "true") where.isActive = true;
  if (activeParam === "false") where.isActive = false;

  if (search) {
    where.AND = [
      {
        OR: [
          { name: { contains: search } },
          { email: { contains: search } },
          { department: { contains: search } },
          { title: { contains: search } },
          { employeeCode: { contains: search } },
        ],
      },
    ];
  }

  const employees = await prisma.employee.findMany({
    where,
    select: safeEmployeeSelect,
    orderBy: [{ isActive: "desc" }, { employeeCode: "asc" }],
  });

  return NextResponse.json({
    employees: employees.map((e) => ({
      ...e,
      joinDate: e.joinDate.toISOString().slice(0, 10),
    })),
  });
}

export async function POST(request: Request) {
  const auth = await requireActiveSession();
  if ("response" in auth) return auth.response;
  if (auth.user.role !== "hr_admin") {
    return jsonError("Only HR admins can add employees.", 403);
  }

  try {
    const body = await request.json();
    const parsed = createEmployeeSchema.safeParse(body);
    if (!parsed.success) return handleZodError(parsed.error);

    const data = parsed.data;
    const email = data.email.toLowerCase();

    const existingEmail = await prisma.employee.findUnique({ where: { email } });
    if (existingEmail) {
      return jsonError("An employee with this email already exists.", 400);
    }

    if (data.managerId) {
      const mgr = await prisma.employee.findUnique({
        where: { id: data.managerId },
        select: { id: true, isActive: true },
      });
      if (!mgr || !mgr.isActive) {
        return jsonError("Selected manager does not exist or is inactive.", 400);
      }
    }

    let employeeCode = data.employeeCode;
    if (!employeeCode) {
      const total = await prisma.employee.count();
      employeeCode = `NW-${String(total + 1).padStart(3, "0")}`;
      while (
        await prisma.employee.findUnique({ where: { employeeCode } })
      ) {
        employeeCode = `NW-${String(Math.floor(100 + Math.random() * 900))}`;
      }
    } else {
      const existingCode = await prisma.employee.findUnique({
        where: { employeeCode },
      });
      if (existingCode) {
        return jsonError("Employee code already exists.", 400);
      }
    }

    const passwordHash = await bcrypt.hash(
      data.password || "Northwind2026!",
      10
    );

    const created = await prisma.employee.create({
      data: {
        employeeCode,
        name: data.name,
        email,
        passwordHash,
        role: data.role,
        department: data.department,
        title: data.title,
        phone: data.phone ?? null,
        location: data.location ?? null,
        joinDate: new Date(`${data.joinDate}T00:00:00.000Z`),
        managerId: data.managerId || null,
        isActive: true,
      },
      select: safeEmployeeSelect,
    });

    return NextResponse.json(
      {
        employee: {
          ...created,
          joinDate: created.joinDate.toISOString().slice(0, 10),
        },
      },
      { status: 201 }
    );
  } catch {
    return jsonError("Unable to create employee.", 400);
  }
}
