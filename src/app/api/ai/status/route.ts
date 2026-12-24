import { NextResponse } from "next/server";
import { requireActiveSession } from "@/lib/api-helpers";
import {
  getAiStatus,
  loadJobDescriptionAndResumes,
  loadPolicySections,
} from "@/lib/ai";

export async function GET() {
  const auth = await requireActiveSession();
  if ("response" in auth) return auth.response;

  const status = getAiStatus();
  let policySectionCount = 0;
  let resumeCount = 0;
  let jobTitle = "";
  let requirementsCount = 0;

  try {
    const sections = await loadPolicySections();
    policySectionCount = sections.length;
  } catch {
    policySectionCount = 0;
  }

  try {
    const jd = await loadJobDescriptionAndResumes();
    jobTitle = jd.jobTitle;
    requirementsCount = jd.requirements.length;
    resumeCount = jd.resumes.length;
  } catch {
    resumeCount = 0;
  }

  return NextResponse.json({
    ...status,
    documents: {
      policySectionCount,
      jobTitle,
      requirementsCount,
      resumeCount,
    },
  });
}
