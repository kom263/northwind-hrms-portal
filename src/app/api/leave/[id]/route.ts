import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { canApproveOrRejectLeave } from "@/lib/auth";
import { formatIsoDateUTC } from "@/lib/leave-engine";
import { reviewLeaveSchema } from "@/lib/validation";
import {
  handleZodError,
  jsonError,
  requireActiveSession,
} from "@/lib/api-helpers";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireActiveSession();
  if ("response" in auth) return auth.response;

  const { id } = await params;

  try {
    const body = await request.json();
    const action = body?.action;
    if (action !== "approve" && action !== "reject" && action !== "cancel") {
      return jsonError(
        "action must be one of: approve, reject, cancel.",
        400
      );
    }

    const parsedNote = reviewLeaveSchema.safeParse(body);
    if (!parsedNote.success) return handleZodError(parsedNote.error);
    const reviewNote = parsedNote.data.reviewNote ?? null;

    const result = await prisma.$transaction(async (tx) => {
      const leave = await tx.leaveRequest.findUnique({
        where: { id },
        include: {
          employee: {
            select: { id: true, name: true, managerId: true, isActive: true },
          },
        },
      });

      if (!leave) {
        return { error: "Leave request not found.", status: 404 as const };
      }

      if (action === "cancel") {
        const isOwner = leave.employeeId === auth.user.id;
        const isHR = auth.user.role === "hr_admin";
        if (!isOwner && !isHR) {
          return {
            error: "Forbidden: you can only cancel your own leave requests.",
            status: 403 as const,
          };
        }
        if (leave.status !== "pending" && leave.status !== "approved") {
          return {
            error: `Cannot cancel a leave request that is already ${leave.status}.`,
            status: 400 as const,
          };
        }
        const today = formatIsoDateUTC(new Date());
        if (leave.status === "approved" && !isHR && leave.startDate <= today) {
          return {
            error:
              "Approved leave that has already started cannot be self-cancelled; please contact HR.",
            status: 400 as const,
          };
        }

        const updated = await tx.leaveRequest.update({
          where: { id },
          data: {
            status: "cancelled",
            reviewedById: auth.user.id,
            reviewedAt: new Date(),
            ...(reviewNote ? { reviewNote } : {}),
          },
        });
        return { updated, status: 200 as const };
      }

      // Approve / Reject
      if (!canApproveOrRejectLeave(auth.user, leave.employee)) {
        return {
          error:
            "Forbidden: only HR admins or the employee's direct manager can approve or reject this request (self-approval is not allowed).",
          status: 403 as const,
        };
      }

      if (action === "approve" && !leave.employee.isActive) {
        return {
          error: "Cannot approve a leave request for a deactivated employee.",
          status: 400 as const,
        };
      }

      if (leave.status !== "pending") {
        return {
          error: `Only pending requests can be ${action}ed (current status: ${leave.status}).`,
          status: 400 as const,
        };
      }

      const updated = await tx.leaveRequest.update({
        where: { id },
        data: {
          status: action === "approve" ? "approved" : "rejected",
          reviewedById: auth.user.id,
          reviewedAt: new Date(),
          ...(reviewNote ? { reviewNote } : {}),
        },
      });
      return { updated, status: 200 as const };
    });

    if ("error" in result && result.error) {
      return jsonError(result.error, result.status);
    }

    return NextResponse.json({ request: result.updated });
  } catch {
    return jsonError("Unable to update leave request.", 400);
  }
}
