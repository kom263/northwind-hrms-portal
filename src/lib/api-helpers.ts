import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { getSessionUser, SessionUser } from "@/lib/auth";

export function jsonError(message: string, status = 400, details?: unknown) {
  return NextResponse.json(
    { error: message, ...(details ? { details } : {}) },
    { status }
  );
}

export function handleZodError(err: ZodError) {
  const first = err.errors[0];
  const field = first?.path?.join(".") || "input";
  return jsonError(`${field}: ${first?.message ?? "Invalid input"}`, 400, err.errors);
}

export async function requireActiveSession(): Promise<
  { user: SessionUser } | { response: NextResponse }
> {
  const user = await getSessionUser();
  if (!user) {
    return {
      response: jsonError("Authentication required. Please sign in.", 401),
    };
  }
  return { user };
}
