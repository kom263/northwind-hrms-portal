import { NextResponse } from "next/server";
import { askPolicyAssistant, getAiStatus } from "@/lib/ai";
import { policyAskSchema } from "@/lib/validation";
import {
  handleZodError,
  jsonError,
  requireActiveSession,
} from "@/lib/api-helpers";

export async function POST(request: Request) {
  const auth = await requireActiveSession();
  if ("response" in auth) return auth.response;

  const status = getAiStatus();
  if (!status.enabled) {
    return NextResponse.json(
      {
        error:
          "Policy Assistant is disabled because no LLM API key is configured on the server.",
        aiDisabled: true,
      },
      { status: 503 }
    );
  }

  try {
    const body = await request.json();
    const parsed = policyAskSchema.safeParse(body);
    if (!parsed.success) return handleZodError(parsed.error);

    const result = await askPolicyAssistant(parsed.data.question);
    return NextResponse.json(result);
  } catch (err) {
    return jsonError(
      err instanceof Error ? err.message : "Failed to query Policy Assistant.",
      500
    );
  }
}
