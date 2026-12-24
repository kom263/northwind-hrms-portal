"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, Mail, ShieldAlert, ArrowRight } from "lucide-react";

const DEMO_ACCOUNTS = [
  {
    label: "HR Admin",
    name: "Maya Chen",
    email: "hr@northwindlabs.io",
    desc: "Full access, employee management, AI Resume Screening",
    badge: "bg-indigo-100 text-indigo-800",
  },
  {
    label: "Manager",
    name: "Liam O'Connor",
    email: "manager@northwindlabs.io",
    desc: "Sees & approves leave for Engineering direct reports only",
    badge: "bg-amber-100 text-amber-800",
  },
  {
    label: "Employee",
    name: "Priya Nair",
    email: "employee@northwindlabs.io",
    desc: "Own profile, attendance, leave & Policy Assistant only",
    badge: "bg-emerald-100 text-emerald-800",
  },
];

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function submitCredentials(targetEmail: string, targetPassword: string) {
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: targetEmail, password: targetPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Sign in failed.");
        return;
      }
      router.replace("/");
    } catch {
      setError("Network error while signing in.");
    } finally {
      setSubmitting(false);
    }
  }

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    submitCredentials(email, password);
  }

  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
      <div className="w-full max-w-4xl grid md:grid-cols-2 bg-white rounded-2xl shadow-xl overflow-hidden border border-slate-200">
        <div className="p-8 flex flex-col justify-center">
          <div className="flex items-center gap-2.5 mb-6">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 flex items-center justify-center text-white font-bold">
              NW
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">
                Northwind Labs HRMS
              </h1>
              <p className="text-xs text-slate-500">
                People Operations & AI Portal
              </p>
            </div>
          </div>

          <form onSubmit={handleFormSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Work Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@northwindlabs.io"
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            {error && (
              <div className="flex items-start gap-2 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <span>{submitting ? "Signing in..." : "Sign In"}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>

        <div className="bg-slate-50 p-8 border-t md:border-t-0 md:border-l border-slate-200 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-1">
              Demo Logins (All 3 Roles)
            </h2>
            <p className="text-xs text-slate-500 mb-4">
              Password for all seeded accounts:{" "}
              <code className="px-1.5 py-0.5 bg-slate-200 rounded text-slate-800 font-mono">
                Northwind2026!
              </code>
            </p>

            <div className="space-y-2.5">
              {DEMO_ACCOUNTS.map((acct) => (
                <button
                  key={acct.email}
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setEmail(acct.email);
                    setPassword("Northwind2026!");
                    submitCredentials(acct.email, "Northwind2026!");
                  }}
                  className="w-full text-left p-3 rounded-xl bg-white border border-slate-200 hover:border-indigo-400 hover:shadow-sm transition cursor-pointer"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-900">
                      {acct.name}
                    </span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${acct.badge}`}
                    >
                      {acct.label}
                    </span>
                  </div>
                  <div className="text-xs text-indigo-600 font-mono mt-0.5">
                    {acct.email}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1">
                    {acct.desc}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-200 text-[11px] text-slate-500">
            Test deactivated block:{" "}
            <button
              type="button"
              onClick={() => {
                setEmail("former.emp@northwindlabs.io");
                setPassword("Northwind2026!");
                submitCredentials("former.emp@northwindlabs.io", "Northwind2026!");
              }}
              className="underline text-rose-600 hover:text-rose-700 cursor-pointer"
            >
              former.emp@northwindlabs.io
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
