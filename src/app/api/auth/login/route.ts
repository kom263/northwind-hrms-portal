import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { SESSION_COOKIE_NAME, signSessionToken } from "@/lib/auth";
import { loginSchema } from "@/lib/validation";
import { handleZodError, jsonError } from "@/lib/api-helpers";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return handleZodError(parsed.error);
    }

    const email = parsed.data.email.toLowerCase();
    const employee = await prisma.employee.findUnique({
      where: { email },
    });

    if (!employee) {
      return jsonError("Invalid email or password.", 401);
    }

    const validPassword = await bcrypt.compare(
      parsed.data.password,
      employee.passwordHash
    );
    if (!validPassword) {
      return jsonError("Invalid email or password.", 401);
    }

    if (!employee.isActive) {
      return jsonError(
        "Your account has been deactivated. Please contact HR.",
        403
      );
    }

    const token = await signSessionToken(employee.id);
    const response = NextResponse.json({
      user: {
        id: employee.id,
        employeeCode: employee.employeeCode,
        name: employee.name,
        email: employee.email,
        role: employee.role,
        department: employee.department,
        title: employee.title,
        managerId: employee.managerId,
        isActive: employee.isActive,
        joinDate: employee.joinDate.toISOString().slice(0, 10),
      },
    });

    response.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
      secure: process.env.NODE_ENV === "production",
    });

    return response;
  } catch {
    return jsonError("Unable to process login request.", 400);
  }
}
