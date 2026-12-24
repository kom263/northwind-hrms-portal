import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { canMarkAttendance, canViewAttendance } from "@/lib/auth";
import { formatIsoDateUTC } from "@/lib/leave-engine";
import { markAttendanceSchema } from "@/lib/validation";
import {
  handleZodError,
  jsonError,
  requireActiveSession,
} from "@/lib/api-helpers";

export async function GET(request: Request) {
  const auth = await requireActiveSession();
  if ("response" in auth) return auth.response;

  const { user } = auth;
  const { searchParams } = new URL(request.url);
  const now = new Date();
  const defaultMonth = `${now.getUTCFullYear()}-${String(
    now.getUTCMonth() + 1
  ).padStart(2, "0")}`;
  const month = searchParams.get("month") || defaultMonth;
  const employeeIdParam = searchParams.get("employeeId")?.trim() || null;

  if (!/^\d{4}-\d{2}$/.test(month)) {
    return jsonError("month must be in YYYY-MM format.", 400);
  }

  if (employeeIdParam) {
    const target = await prisma.employee.findUnique({
      where: { id: employeeIdParam },
      select: { id: true, managerId: true, name: true, employeeCode: true, isActive: true },
    });
    if (!target) {
      return jsonError("Employee not found.", 404);
    }
    if (!canViewAttendance(user, target)) {
      return jsonError(
        "Forbidden: you cannot view this employee's attendance.",
        403
      );
    }
  }

  const employeeWhere = employeeIdParam
    ? { id: employeeIdParam }
    : user.role === "hr_admin"
    ? {}
    : user.role === "manager"
    ? { OR: [{ id: user.id }, { managerId: user.id }] }
    : { id: user.id };

  const employees = await prisma.employee.findMany({
    where: employeeWhere,
    select: {
      id: true,
      employeeCode: true,
      name: true,
      department: true,
      title: true,
      isActive: true,
      managerId: true,
    },
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
  });

  const records = await prisma.attendance.findMany({
    where: {
      employeeId: { in: employees.map((e) => e.id) },
      date: { startsWith: month },
    },
    orderBy: [{ date: "asc" }],
  });

  const holidays = await prisma.holiday.findMany({
    where: { date: { startsWith: month } },
    orderBy: { date: "asc" },
  });

  return NextResponse.json({
    month,
    employees,
    records,
    holidays,
  });
}

export async function POST(request: Request) {
  const auth = await requireActiveSession();
  if ("response" in auth) return auth.response;

  try {
    const body = await request.json();
    const parsed = markAttendanceSchema.safeParse(body);
    if (!parsed.success) return handleZodError(parsed.error);

    const { employeeId, date, status, note } = parsed.data;

    const target = await prisma.employee.findUnique({
      where: { id: employeeId },
      select: { id: true, managerId: true, isActive: true, joinDate: true },
    });

    if (!target) {
      return jsonError("Employee not found.", 404);
    }

    if (!canMarkAttendance(auth.user, target)) {
      return jsonError(
        "Forbidden: you do not have permission to mark attendance for this employee.",
        403
      );
    }

    if (!target.isActive) {
      return jsonError(
        "Cannot mark attendance for a deactivated employee.",
        400
      );
    }

    const joinIso = target.joinDate.toISOString().slice(0, 10);
    if (date < joinIso) {
      return jsonError(
        `Cannot mark attendance before employee's join date (${joinIso}).`,
        400
      );
    }

    const todayIso = formatIsoDateUTC(new Date());
    if (date > todayIso) {
      return jsonError(
        `Cannot mark attendance for a future date (${date}).`,
        400
      );
    }

    const record = await prisma.attendance.upsert({
      where: { employeeId_date: { employeeId, date } },
      update: {
        status,
        note: note ?? null,
        markedById: auth.user.id,
      },
      create: {
        employeeId,
        date,
        status,
        note: note ?? null,
        markedById: auth.user.id,
      },
    });

    return NextResponse.json({ record }, { status: 200 });
  } catch {
    return jsonError("Unable to mark attendance.", 400);
  }
}
