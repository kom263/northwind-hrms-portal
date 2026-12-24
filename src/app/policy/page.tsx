"use client";

import React, { useState } from "react";
import { AiStatusInfo, AppShell } from "@/components/AppShell";
import { Bot, Send, AlertTriangle, BookOpen, Cpu } from "lucide-react";

interface PolicyQAItem {
  question: string;
  answer: string;
  citations: Array<{ sectionId: string; title: string; excerpt: string }>;
  provider?: string;
  model?: string;
}

const SAMPLE_QUESTIONS = [
  "What days are mandatory on-site under the hybrid schedule?",
  "When is a medical note required for sick leave?",
  "How much is the home office stipend and monthly internet allowance?",
  "Does Northwind Labs reimburse gym memberships?",
];

function PolicyContent({ aiStatus }: { aiStatus: AiStatusInfo }) {
  const [question, setQuestion] = useState("");
  const [history, setHistory] = useState<PolicyQAItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function askQuestion(q: string) {
    const trimmed = q.trim();
    if (!trimmed) return;
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/ai/policy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: trimmed }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Unable to get response from Policy Assistant.");
        return;
      }
      setHistory((prev) => [
        {
          question: trimmed,
          answer: json.answer,
          citations: json.citations || [],
          provider: json.provider,
          model: json.model,
        },
        ...prev,
      ]);
      setQuestion("");
    } catch {
      setError("Network error calling Policy Assistant.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          HR Policy Assistant
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Answers employee questions strictly from{" "}
          <code className="text-xs bg-slate-200 px-1.5 py-0.5 rounded">
            data/policy.pdf
          </code>
          , cites sections used, and replies &ldquo;I don&apos;t know&rdquo; when
          not covered.
        </p>
      </div>

      {/* Transparency banner: LLM vs Plain Rules */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-wrap items-start gap-3 text-xs text-slate-600">
        <Cpu className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
        <div>
          <strong className="text-slate-900">Architecture split:</strong>{" "}
          <span className="font-medium text-slate-800">Plain rules</span> parse
          the attached PDF via <code className="font-mono">pdf-parse</code> and
          split it into named sections; a{" "}
          <span className="font-medium text-slate-800">real LLM</span> answers
          questions strictly from those sections and returns section citations.
        </div>
      </div>

      {!aiStatus.enabled && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-3 text-amber-900 text-xs">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
          <div>
            <div className="font-bold text-sm">
              AI Policy Assistant is Currently Disabled
            </div>
            <p className="mt-1">
              No LLM API key (<code>OPENAI_API_KEY</code>,{" "}
              <code>GEMINI_API_KEY</code>, or <code>ANTHROPIC_API_KEY</code>) is
              configured in <code>.env</code>. All core HRMS modules continue to
              operate normally.
            </p>
          </div>
        </div>
      )}

      {/* Ask Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          askQuestion(question);
        }}
        className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-4"
      >
        <div className="flex gap-2">
          <input
            type="text"
            value={question}
            disabled={!aiStatus.enabled || loading}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={
              aiStatus.enabled
                ? "Ask a question about Northwind Labs HR policy..."
                : "Disabled — add an LLM API key in .env to ask questions"
            }
            className="flex-1 px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-100"
          />
          <button
            type="submit"
            disabled={!aiStatus.enabled || loading || question.trim().length < 3}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            {loading ? "Asking..." : "Ask"}
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {SAMPLE_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={!aiStatus.enabled || loading}
              onClick={() => {
                setQuestion(q);
                askQuestion(q);
              }}
              className="text-xs px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-700 transition cursor-pointer"
            >
              {q}
            </button>
          ))}
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs">
            {error}
          </div>
        )}
      </form>

      {/* Answers */}
      <div className="space-y-4">
        {history.map((item, idx) => (
          <div
            key={idx}
            className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="text-sm font-semibold text-slate-900">
                Q: {item.question}
              </div>
              {item.provider && (
                <span className="text-[11px] px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-mono shrink-0">
                  {item.provider}/{item.model}
                </span>
              )}
            </div>

            <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-800">
              <Bot className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
              <p>{item.answer}</p>
            </div>

            {item.citations.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-500 uppercase flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5" />
                  Cited Policy Sections
                </div>
                <div className="grid sm:grid-cols-2 gap-2">
                  {item.citations.map((c) => (
                    <div
                      key={c.sectionId}
                      className="p-3 rounded-lg bg-indigo-50/60 border border-indigo-100 text-xs"
                    >
                      <div className="font-semibold text-indigo-900">
                        {c.title}
                      </div>
                      <p className="text-slate-600 mt-1 line-clamp-3">
                        {c.excerpt}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function PolicyPage() {
  return (
    <AppShell>
      {({ aiStatus }) => <PolicyContent aiStatus={aiStatus} />}
    </AppShell>
  );
}
