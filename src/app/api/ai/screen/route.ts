import { NextResponse } from "next/server";
import { getAiStatus, screenResumes } from "@/lib/ai";
import { jsonError, requireActiveSession } from "@/lib/api-helpers";

export async function POST() {
  const auth = await requireActiveSession();
  if ("response" in auth) return auth.response;

  if (auth.user.role !== "hr_admin") {
    return jsonError(
      "Forbidden: only HR admins can run resume screening.",
      403
    );
  }

  const status = getAiStatus();
  if (!status.enabled) {
    return NextResponse.json(
      {
        error:
          "Resume Screening is disabled because no LLM API key is configured on the server.",
        aiDisabled: true,
      },
      { status: 503 }
    );
  }

  try {
    const result = await screenResumes();
    return NextResponse.json(result);
  } catch (err) {
    return jsonError(
      err instanceof Error ? err.message : "Failed to run resume screening.",
      500
    );
  }
}
