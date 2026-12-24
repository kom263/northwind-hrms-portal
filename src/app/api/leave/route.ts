import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { canViewEmployee } from "@/lib/auth";
import {
  computeLeaveBalances,
  validateLeaveRequest,
} from "@/lib/leave-engine";
import { createLeaveSchema } from "@/lib/validation";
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
  const year = Number(
    searchParams.get("year") || new Date().getUTCFullYear()
  );
  const scope = searchParams.get("scope") || "default";
  const explicitEmployeeId = searchParams.get("employeeId")?.trim() || null;
  const targetEmployeeId = explicitEmployeeId || user.id;

  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    return jsonError("Invalid year parameter.", 400);
  }

  // Validate target employee access for balance calculation
  const targetEmployee = await prisma.employee.findUnique({
    where: { id: targetEmployeeId },
    select: { id: true, managerId: true, joinDate: true, name: true },
  });
  if (!targetEmployee) {
    return jsonError("Employee not found.", 404);
  }
  if (!canViewEmployee(user, targetEmployee)) {
    return jsonError(
      "Forbidden: you cannot view another employee's leave data.",
      403
    );
  }

  const targetLeaves = await prisma.leaveRequest.findMany({
    where: { employeeId: targetEmployee.id },
    select: {
      id: true,
      type: true,
      startDate: true,
      endDate: true,
      workingDays: true,
      status: true,
    },
  });
  const balances = computeLeaveBalances(
    targetEmployee.joinDate,
    targetLeaves,
    year
  );

  // Scope list of returned leave requests by explicit employeeId filter or role
  let requestWhere: Record<string, unknown>;
  if (explicitEmployeeId) {
    requestWhere = { employeeId: targetEmployee.id };
  } else if (scope === "mine") {
    requestWhere = { employeeId: user.id };
  } else if (user.role === "hr_admin") {
    requestWhere = {};
  } else if (user.role === "manager") {
    requestWhere = {
      OR: [{ employeeId: user.id }, { employee: { managerId: user.id } }],
    };
  } else {
    requestWhere = { employeeId: user.id };
  }

  const requests = await prisma.leaveRequest.findMany({
    where: requestWhere,
    include: {
      employee: {
        select: {
          id: true,
          employeeCode: true,
          name: true,
          department: true,
          title: true,
          managerId: true,
        },
      },
      reviewedBy: {
        select: { id: true, name: true },
      },
    },
    orderBy: [{ createdAt: "desc" }],
  });

  const holidays = await prisma.holiday.findMany({
    orderBy: { date: "asc" },
  });

  return NextResponse.json({
    year,
    balances,
    requests,
    holidays,
  });
}

export async function POST(request: Request) {
  const auth = await requireActiveSession();
  if ("response" in auth) return auth.response;

  try {
    const body = await request.json();
    const parsed = createLeaveSchema.safeParse(body);
    if (!parsed.success) return handleZodError(parsed.error);

    const { type, startDate, endDate, reason } = parsed.data;

    const result = await prisma.$transaction(async (tx) => {
      const employee = await tx.employee.findUnique({
        where: { id: auth.user.id },
        select: { id: true, joinDate: true, isActive: true },
      });
      if (!employee || !employee.isActive) {
        return { error: "Account is inactive.", status: 403 as const };
      }

      const [holidays, existingRequests] = await Promise.all([
        tx.holiday.findMany({ select: { date: true } }),
        tx.leaveRequest.findMany({
          where: { employeeId: auth.user.id },
          select: {
            id: true,
            type: true,
            startDate: true,
            endDate: true,
            workingDays: true,
            status: true,
          },
        }),
      ]);

      const validation = validateLeaveRequest({
        joinDate: employee.joinDate,
        type,
        startDate,
        endDate,
        holidayDates: holidays.map((h) => h.date),
        existingRequests,
      });

      if (!validation.valid || !validation.breakdown) {
        return {
          error: validation.error || "Invalid leave request.",
          status: 400 as const,
        };
      }

      const created = await tx.leaveRequest.create({
        data: {
          employeeId: auth.user.id,
          type,
          startDate,
          endDate,
          workingDays: validation.breakdown.workingDays,
          reason,
          status: "pending",
        },
        include: {
          employee: {
            select: {
              id: true,
              employeeCode: true,
              name: true,
              department: true,
              title: true,
              managerId: true,
            },
          },
        },
      });

      return {
        created,
        breakdown: validation.breakdown,
        status: 201 as const,
      };
    });

    if ("error" in result && result.error) {
      return jsonError(result.error, result.status);
    }

    return NextResponse.json(
      {
        request: result.created,
        breakdown: result.breakdown,
      },
      { status: 201 }
    );
  } catch {
    return jsonError("Unable to submit leave request.", 400);
  }
}
