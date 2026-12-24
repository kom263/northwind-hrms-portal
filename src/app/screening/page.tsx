"use client";

import React, { useEffect, useState } from "react";
import { AiStatusInfo, AppShell, ClientUser } from "@/components/AppShell";
import {
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Play,
  Cpu,
  ShieldAlert,
  Quote,
} from "lucide-react";

interface ScreeningMatch {
  requirement: string;
  supported: boolean;
  status?: "Supported" | "Not Supported" | "Insufficient Evidence";
  quote: string | null;
  quoteVerifiedInResume: boolean;
  explanation: string;
}

interface ScreenedCandidate {
  fileName: string;
  candidateName: string;
  resumeText?: string;
  matchedCount: number;
  totalRequirements: number;
  matches: ScreeningMatch[];
}

interface ScreeningResult {
  jobTitle: string;
  requirements: string[];
  candidates: ScreenedCandidate[];
  provider: string;
  model: string;
}

function ScreeningContent({
  user,
  aiStatus,
}: {
  user: ClientUser;
  aiStatus: AiStatusInfo;
}) {
  const [docMeta, setDocMeta] = useState<{
    jobTitle: string;
    requirementsCount: number;
    resumeCount: number;
  } | null>(null);
  const [result, setResult] = useState<ScreeningResult | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/ai/status", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setDocMeta(d.documents || null))
      .catch(() => {});
  }, []);

  if (user.role !== "hr_admin") {
    return (
      <div className="p-6 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-center gap-3 text-sm">
        <ShieldAlert className="w-5 h-5 shrink-0" />
        <span>
          Forbidden: Resume Screening is restricted to HR Admins only.
        </span>
      </div>
    );
  }

  async function runScreening() {
    setError(null);
    setRunning(true);
    try {
      const res = await fetch("/api/ai/screen", { method: "POST" });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to screen resumes.");
        return;
      }
      setResult(json);
    } catch {
      setError("Network error running resume screening.");
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            AI Resume Screening
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Evaluates{" "}
            <code className="text-xs bg-slate-200 px-1.5 py-0.5 rounded">
              data/job_description.txt
            </code>{" "}
            against all 5 resumes in{" "}
            <code className="text-xs bg-slate-200 px-1.5 py-0.5 rounded">
              data/resumes/
            </code>{" "}
            with verbatim supporting quotes.
          </p>
        </div>

        <button
          onClick={runScreening}
          disabled={!aiStatus.enabled || running}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
        >
          <Play className="w-3.5 h-3.5" />
          {running ? "Screening 5 Resumes..." : "Run Resume Screening"}
        </button>
      </div>

      {/* Transparency banner */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-wrap items-start justify-between gap-3 text-xs text-slate-600">
        <div className="flex items-start gap-2.5">
          <Cpu className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
          <div>
            <strong className="text-slate-900">Architecture split:</strong>{" "}
            <span className="font-medium text-slate-800">Plain rules</span>{" "}
            extract the JD requirements, read the 5 resumes, and verify that
            returned quotes match verbatim text in each resume; a{" "}
            <span className="font-medium text-slate-800">real LLM</span>{" "}
            evaluates each requirement and extracts supporting lines.
          </div>
        </div>
        {docMeta && (
          <div className="font-mono text-[11px] bg-slate-100 px-2.5 py-1 rounded text-slate-700">
            {docMeta.requirementsCount} requirements • {docMeta.resumeCount}{" "}
            resumes loaded
          </div>
        )}
      </div>

      {!aiStatus.enabled && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-3 text-amber-900 text-xs">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
          <div>
            <div className="font-bold text-sm">
              Resume Screening is Currently Disabled
            </div>
            <p className="mt-1">
              Add an LLM API key (<code>OPENAI_API_KEY</code>,{" "}
              <code>GEMINI_API_KEY</code>, or <code>ANTHROPIC_API_KEY</code>) to{" "}
              <code>.env</code> to enable screening.
            </p>
          </div>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs">
          {error}
        </div>
      )}

      {result && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-slate-900">
              {result.jobTitle}
            </h2>
            <span className="text-xs font-mono px-2.5 py-1 rounded bg-indigo-50 text-indigo-700">
              Evaluated by {result.provider}/{result.model}
            </span>
          </div>

          {result.candidates.map((cand) => (
            <div
              key={cand.fileName}
              className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden"
            >
              <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-bold text-slate-900">
                    {cand.candidateName}
                  </div>
                  <div className="text-xs text-slate-500 font-mono">
                    {cand.fileName}
                  </div>
                </div>
                <div className="px-3 py-1 rounded-full bg-indigo-100 text-indigo-800 text-xs font-bold">
                  {cand.matchedCount} / {cand.totalRequirements} Requirements
                  Supported
                </div>
              </div>

              <div className="divide-y divide-slate-100">
                {cand.matches.map((m, i) => (
                  <div key={i} className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="text-sm font-medium text-slate-900">
                        {i + 1}. {m.requirement}
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold shrink-0 ${
                          m.supported
                            ? "bg-emerald-100 text-emerald-800"
                            : m.status === "Insufficient Evidence"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-rose-100 text-rose-800"
                        }`}
                      >
                        {m.supported ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" /> Supported
                          </>
                        ) : (
                          <>
                            <XCircle className="w-3.5 h-3.5" />{" "}
                            {m.status || "Not Supported"}
                          </>
                        )}
                      </span>
                    </div>

                    {m.quote && (
                      <div className="flex items-start gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
                        <Quote className="w-3.5 h-3.5 text-indigo-500 shrink-0 mt-0.5" />
                        <div className="flex-1">
                          <span className="italic">&ldquo;{m.quote}&rdquo;</span>
                          <span
                            className={`ml-2 inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                              m.quoteVerifiedInResume
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-amber-100 text-amber-800"
                            }`}
                          >
                            {m.quoteVerifiedInResume
                              ? "Verbatim verified"
                              : "Quote unverified"}
                          </span>
                        </div>
                      </div>
                    )}

                    {m.explanation && (
                      <p className="text-xs text-slate-500">{m.explanation}</p>
                    )}
                  </div>
                ))}
              </div>

              {cand.resumeText && (
                <details className="border-t border-slate-200 bg-slate-50/70 px-5 py-3 text-xs">
                  <summary className="cursor-pointer font-semibold text-slate-600 hover:text-slate-900">
                    View Extracted Resume Text ({cand.fileName})
                  </summary>
                  <pre className="mt-2 whitespace-pre-wrap font-mono text-[11px] text-slate-700 bg-white p-3 rounded border border-slate-200 max-h-64 overflow-y-auto">
                    {cand.resumeText}
                  </pre>
                </details>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function ScreeningPage() {
  return (
    <AppShell>
      {({ user, aiStatus }) => (
        <ScreeningContent user={user} aiStatus={aiStatus} />
      )}
    </AppShell>
  );
}
