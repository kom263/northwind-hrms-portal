import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";

export const SESSION_COOKIE_NAME = "nw_hrms_session";

export type Role = "hr_admin" | "manager" | "employee";

export interface SessionUser {
  id: string;
  employeeCode: string;
  name: string;
  email: string;
  role: Role;
  department: string;
  title: string;
  managerId: string | null;
  isActive: boolean;
  joinDate: string;
}

const INSECURE_KNOWN_SECRETS = new Set([
  "northwind-local-dev-session-secret-change-me",
  "replace-with-a-random-32-char-secret",
  "changeme",
  "secret",
  "default-secret",
]);

export function validateSessionSecret(rawSecret?: string): string {
  const secret = rawSecret?.trim() || "";
  if (!secret || secret.length < 32 || INSECURE_KNOWN_SECRETS.has(secret)) {
    throw new Error(
      "SESSION_SECRET must be set to a random, non-default secret of at least 32 characters. Run `npm run db:setup` or generate one with `node -e \"console.log(require('crypto').randomBytes(48).toString('hex'))\"`."
    );
  }
  return secret;
}

function getJwtSecret(): Uint8Array {
  return new TextEncoder().encode(
    validateSessionSecret(process.env.SESSION_SECRET)
  );
}

export async function signSessionToken(userId: string): Promise<string> {
  return new SignJWT({ sub: userId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(getJwtSecret());
}

export async function verifySessionToken(
  token: string
): Promise<{ userId: string } | null> {
  const secret = getJwtSecret();
  try {
    const { payload } = await jwtVerify(token, secret);
    if (typeof payload.sub !== "string" || !payload.sub) return null;
    return { userId: payload.sub };
  } catch {
    return null;
  }
}

/**
 * Resolves the authenticated, active user from the HTTP-only cookie.
 * Always re-checks `isActive` against SQLite so deactivated employees
 * are immediately blocked even if they hold an older cookie.
 */
export async function getSessionUser(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const verified = await verifySessionToken(token);
  if (!verified) return null;

  const employee = await prisma.employee.findUnique({
    where: { id: verified.userId },
    select: {
      id: true,
      employeeCode: true,
      name: true,
      email: true,
      role: true,
      department: true,
      title: true,
      managerId: true,
      isActive: true,
      joinDate: true,
    },
  });

  if (!employee || !employee.isActive) {
    return null;
  }

  return {
    id: employee.id,
    employeeCode: employee.employeeCode,
    name: employee.name,
    email: employee.email,
    role: employee.role as Role,
    department: employee.department,
    title: employee.title,
    managerId: employee.managerId,
    isActive: employee.isActive,
    joinDate: employee.joinDate.toISOString().slice(0, 10),
  };
}

/**
 * Server-side RBAC helpers (single source of truth for API authorization).
 */
export function canViewEmployee(
  actor: SessionUser,
  target: { id: string; managerId: string | null }
): boolean {
  if (actor.role === "hr_admin") return true;
  if (actor.id === target.id) return true;
  if (actor.role === "manager" && target.managerId === actor.id) return true;
  return false;
}

export function canEditEmployee(
  actor: SessionUser,
  target: { id: string }
): boolean {
  if (actor.role === "hr_admin") return true;
  return actor.id === target.id;
}

export function canApproveOrRejectLeave(
  actor: SessionUser,
  leaveOwner: { id: string; managerId: string | null }
): boolean {
  // Nobody can approve/reject their own leave request
  if (actor.id === leaveOwner.id) return false;
  if (actor.role === "hr_admin") return true;
  if (actor.role === "manager" && leaveOwner.managerId === actor.id) {
    return true;
  }
  return false;
}

export function canViewAttendance(
  actor: SessionUser,
  target: { id: string; managerId: string | null }
): boolean {
  return canViewEmployee(actor, target);
}

export function canMarkAttendance(
  actor: SessionUser,
  target: { id: string; managerId: string | null }
): boolean {
  if (actor.role === "hr_admin") return true;
  if (actor.role === "manager" && target.managerId === actor.id) return true;
  if (actor.id === target.id) return true;
  return false;
}
