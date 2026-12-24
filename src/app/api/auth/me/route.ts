import { NextResponse } from "next/server";
import { requireActiveSession } from "@/lib/api-helpers";

export async function GET() {
  const auth = await requireActiveSession();
  if ("response" in auth) return auth.response;
  return NextResponse.json({ user: auth.user });
}
