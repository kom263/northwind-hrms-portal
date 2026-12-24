import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { canEditEmployee, canViewEmployee } from "@/lib/auth";
import { computeLeaveBalances } from "@/lib/leave-engine";
import {
  updateEmployeeHRSchema,
  updateEmployeeSelfSchema,
} from "@/lib/validation";
import {
  handleZodError,
  jsonError,
  requireActiveSession,
} from "@/lib/api-helpers";

async function wouldCreateManagerCycle(
  employeeId: string,
  newManagerId: string | null
): Promise<boolean> {
  if (!newManagerId) return false;
  if (newManagerId === employeeId) return true;

  let cursor: string | null = newManagerId;
  const visited = new Set<string>([employeeId]);
  while (cursor) {
    if (visited.has(cursor)) return true;
    visited.add(cursor);
    const mgr: { managerId: string | null } | null =
      await prisma.employee.findUnique({
        where: { id: cursor },
        select: { managerId: true },
      });
    cursor = mgr?.managerId ?? null;
  }
  return false;
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireActiveSession();
  if ("response" in auth) return auth.response;

  const { id } = await params;
  const target = await prisma.employee.findUnique({
    where: { id },
    select: {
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
      manager: { select: { id: true, name: true, email: true } },
      reports: {
        select: { id: true, name: true, title: true, isActive: true },
      },
      leaveRequests: {
        orderBy: { createdAt: "desc" },
      },
    },
  });

  if (!target) {
    return jsonError("Employee not found.", 404);
  }

  if (!canViewEmployee(auth.user, target)) {
    return jsonError(
      "Forbidden: you do not have permission to view this employee's record.",
      403
    );
  }

  const currentYear = new Date().getUTCFullYear();
  const balances = computeLeaveBalances(
    target.joinDate,
    target.leaveRequests,
    currentYear
  );

  return NextResponse.json({
    employee: {
      ...target,
      joinDate: target.joinDate.toISOString().slice(0, 10),
    },
    balances,
  });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireActiveSession();
  if ("response" in auth) return auth.response;

  const { id } = await params;
  const target = await prisma.employee.findUnique({
    where: { id },
    select: { id: true, email: true, managerId: true },
  });

  if (!target) {
    return jsonError("Employee not found.", 404);
  }

  if (!canEditEmployee(auth.user, target)) {
    return jsonError(
      "Forbidden: you can only edit your own profile.",
      403
    );
  }

  try {
    const body = await request.json();

    if (auth.user.role === "hr_admin") {
      const parsed = updateEmployeeHRSchema.safeParse(body);
      if (!parsed.success) return handleZodError(parsed.error);
      const data = parsed.data;

      if (data.email && data.email.toLowerCase() !== target.email) {
        const dup = await prisma.employee.findUnique({
          where: { email: data.email.toLowerCase() },
        });
        if (dup) return jsonError("Email is already in use.", 400);
      }

      if (data.managerId !== undefined) {
        if (data.managerId) {
          const mgr = await prisma.employee.findUnique({
            where: { id: data.managerId },
            select: { id: true, isActive: true },
          });
          if (!mgr || !mgr.isActive) {
            return jsonError(
              "Assigned manager does not exist or is inactive.",
              400
            );
          }
          if (await wouldCreateManagerCycle(id, data.managerId)) {
            return jsonError(
              "Invalid manager assignment: creates a circular reporting hierarchy.",
              400
            );
          }
        }
      }

      // Prevent HR from accidentally deactivating themselves
      if (data.isActive === false && id === auth.user.id) {
        return jsonError("You cannot deactivate your own account.", 400);
      }

      // Require reassigning active direct reports before deactivating or demoting a manager
      if (data.isActive === false || data.role === "employee") {
        const activeReportsCount = await prisma.employee.count({
          where: { managerId: id, isActive: true },
        });
        if (activeReportsCount > 0) {
          return jsonError(
            `Cannot ${
              data.isActive === false ? "deactivate" : "demote"
            } this employee while ${activeReportsCount} active direct report(s) are assigned. Please reassign their manager first.`,
            400
          );
        }
      }

      const updated = await prisma.employee.update({
        where: { id },
        data: {
          ...(data.name !== undefined ? { name: data.name } : {}),
          ...(data.email !== undefined
            ? { email: data.email.toLowerCase() }
            : {}),
          ...(data.role !== undefined ? { role: data.role } : {}),
          ...(data.department !== undefined
            ? { department: data.department }
            : {}),
          ...(data.title !== undefined ? { title: data.title } : {}),
          ...(data.phone !== undefined ? { phone: data.phone } : {}),
          ...(data.location !== undefined ? { location: data.location } : {}),
          ...(data.joinDate !== undefined
            ? { joinDate: new Date(`${data.joinDate}T00:00:00.000Z`) }
            : {}),
          ...(data.managerId !== undefined
            ? { managerId: data.managerId || null }
            : {}),
          ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
        },
        select: {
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
          manager: { select: { id: true, name: true, email: true } },
        },
      });

      return NextResponse.json({
        employee: {
          ...updated,
          joinDate: updated.joinDate.toISOString().slice(0, 10),
        },
      });
    }

    // Non-HR self-edit: forbid privileged fields
    const privilegedKeys = [
      "role",
      "managerId",
      "joinDate",
      "isActive",
      "email",
      "department",
      "title",
    ];
    for (const key of privilegedKeys) {
      if (key in body) {
        return jsonError(
          `Forbidden: only HR admins can modify '${key}'.`,
          403
        );
      }
    }

    const parsed = updateEmployeeSelfSchema.safeParse(body);
    if (!parsed.success) return handleZodError(parsed.error);

    const updated = await prisma.employee.update({
      where: { id },
      data: {
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.phone !== undefined
          ? { phone: parsed.data.phone }
          : {}),
        ...(parsed.data.location !== undefined
          ? { location: parsed.data.location }
          : {}),
      },
      select: {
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
        manager: { select: { id: true, name: true, email: true } },
      },
    });

    return NextResponse.json({
      employee: {
        ...updated,
        joinDate: updated.joinDate.toISOString().slice(0, 10),
      },
    });
  } catch {
    return jsonError("Unable to update employee.", 400);
  }
}
