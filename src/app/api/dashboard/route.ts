import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireActiveSession } from "@/lib/api-helpers";
import { computeLeaveBalances, formatIsoDateUTC } from "@/lib/leave-engine";

export async function GET() {
  const auth = await requireActiveSession();
  if ("response" in auth) return auth.response;

  const { user } = auth;
  const today = formatIsoDateUTC(new Date());
  const currentYear = new Date().getUTCFullYear();

  // Scope employees for headcount & attendance summary based on role
  const employeeScopeWhere =
    user.role === "hr_admin"
      ? { isActive: true }
      : user.role === "manager"
      ? { isActive: true, OR: [{ id: user.id }, { managerId: user.id }] }
      : { isActive: true, id: user.id };

  const scopedEmployees = await prisma.employee.findMany({
    where: employeeScopeWhere,
    select: { id: true, name: true, department: true, title: true },
  });

  const scopedIds = scopedEmployees.map((e) => e.id);
  const orgActiveHeadcount = await prisma.employee.count({
    where: { isActive: true },
  });

  const todayRecords = await prisma.attendance.findMany({
    where: {
      date: today,
      employeeId: { in: scopedIds },
    },
    select: { employeeId: true, status: true },
  });

  const attendanceSummary = {
    date: today,
    totalScoped: scopedEmployees.length,
    present: todayRecords.filter((r) => r.status === "present").length,
    absent: todayRecords.filter((r) => r.status === "absent").length,
    halfDay: todayRecords.filter((r) => r.status === "half-day").length,
    unmarked: Math.max(0, scopedEmployees.length - todayRecords.length),
  };

  // Pending approvals queue scoped by role (active employees only)
  const pendingWhere =
    user.role === "hr_admin"
      ? { status: "pending", employee: { isActive: true } }
      : user.role === "manager"
      ? {
          status: "pending",
          employee: { managerId: user.id, isActive: true },
        }
      : {
          status: "pending",
          employeeId: user.id,
        };

  const [pendingApprovalsCount, pendingApprovals] = await Promise.all([
    prisma.leaveRequest.count({ where: pendingWhere }),
    prisma.leaveRequest.findMany({
      where: pendingWhere,
      include: {
        employee: {
          select: { id: true, name: true, department: true, title: true },
        },
      },
      orderBy: { createdAt: "asc" },
      take: 15,
    }),
  ]);

  const myLeaves = await prisma.leaveRequest.findMany({
    where: { employeeId: user.id },
    select: {
      id: true,
      type: true,
      startDate: true,
      endDate: true,
      workingDays: true,
      status: true,
    },
  });

  const myBalances = computeLeaveBalances(user.joinDate, myLeaves, currentYear);

  return NextResponse.json({
    role: user.role,
    headcount: {
      orgActive: orgActiveHeadcount,
      scopedActive: scopedEmployees.length,
    },
    attendanceToday: attendanceSummary,
    pendingApprovalsCount,
    pendingApprovals,
    myBalances,
  });
}
