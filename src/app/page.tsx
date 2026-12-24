"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AppShell, ClientUser } from "@/components/AppShell";
import {
  Users,
  CalendarCheck,
  Clock,
  CheckCircle2,
  XCircle,
  PlaneTakeoff,
  ArrowUpRight,
} from "lucide-react";

interface DashboardData {
  role: ClientUser["role"];
  headcount: {
    orgActive: number;
    scopedActive: number;
  };
  attendanceToday: {
    date: string;
    totalScoped: number;
    present: number;
    absent: number;
    halfDay: number;
    unmarked: number;
  };
  pendingApprovalsCount: number;
  pendingApprovals: Array<{
    id: string;
    type: string;
    startDate: string;
    endDate: string;
    workingDays: number;
    reason: string;
    status: string;
    employee: {
      id: string;
      name: string;
      department: string;
      title: string;
    };
  }>;
  myBalances: {
    year: number;
    casual: {
      entitled: number;
      annualCap: number;
      approved: number;
      pending: number;
      available: number;
    };
    sick: {
      entitled: number;
      annualCap: number;
      approved: number;
      pending: number;
      available: number;
    };
  };
}

function DashboardContent({ user }: { user: ClientUser }) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/dashboard", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to load dashboard.");
        return;
      }
      setData(json);
    } catch {
      setError("Network error loading dashboard.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  async function handleReview(id: string, action: "approve" | "reject") {
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch(`/api/leave/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to update request.");
        return;
      }
      await loadDashboard();
    } finally {
      setBusyId(null);
    }
  }

  if (loading) {
    return (
      <div className="text-sm text-slate-500 py-12">Loading dashboard...</div>
    );
  }

  if (!data) {
    return (
      <div className="p-4 rounded-xl bg-rose-50 text-rose-700 text-sm">
        {error || "Unable to load dashboard."}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Welcome back, {user.name.split(" ")[0]}
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Northwind Labs Overview • {data.attendanceToday.date}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/leave"
            className="px-3.5 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 transition inline-flex items-center gap-1.5"
          >
            <PlaneTakeoff className="w-3.5 h-3.5" />
            Apply Leave
          </Link>
          <Link
            href="/policy"
            className="px-3.5 py-2 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition inline-flex items-center gap-1.5"
          >
            Ask Policy AI
            <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs">
          {error}
        </div>
      )}

      {/* Top KPI Cards */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase">
            <span>
              {user.role === "manager"
                ? "Team Headcount"
                : "Active Headcount"}
            </span>
            <Users className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-bold text-slate-900">
              {user.role === "manager"
                ? data.headcount.scopedActive
                : data.headcount.orgActive}
            </span>
            {user.role === "manager" && (
              <span className="text-xs text-slate-500">
                of {data.headcount.orgActive} org-wide
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {user.role === "employee"
              ? "Active Northwind team members"
              : "Active employees in scope"}
          </p>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase">
            <span>Today&apos;s Attendance</span>
            <CalendarCheck className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-3xl font-bold text-slate-900">
            {data.attendanceToday.present}
            <span className="text-sm font-normal text-slate-500 ml-1.5">
              / {data.attendanceToday.totalScoped} present
            </span>
          </div>
          <div className="mt-1.5 flex flex-wrap gap-2 text-[11px] text-slate-600">
            <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800">
              {data.attendanceToday.halfDay} half-day
            </span>
            <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-800">
              {data.attendanceToday.absent} absent
            </span>
            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
              {data.attendanceToday.unmarked} unmarked
            </span>
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase">
            <span>
              {user.role === "employee"
                ? "My Pending Requests"
                : "Pending Approvals"}
            </span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <div className="mt-2 text-3xl font-bold text-slate-900">
            {data.pendingApprovalsCount}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {user.role === "employee"
              ? "Awaiting manager/HR review"
              : "Requests awaiting action"}
          </p>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase">
            <span>My Leave Available</span>
            <PlaneTakeoff className="w-4 h-4 text-sky-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-4">
            <div>
              <span className="text-2xl font-bold text-slate-900">
                {data.myBalances.casual.available}
              </span>
              <span className="text-xs text-slate-500 ml-1">Casual</span>
            </div>
            <div>
              <span className="text-2xl font-bold text-slate-900">
                {data.myBalances.sick.available}
              </span>
              <span className="text-xs text-slate-500 ml-1">Sick</span>
            </div>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {data.myBalances.casual.pending + data.myBalances.sick.pending}{" "}
            day(s) reserved by pending requests
          </p>
        </div>
      </div>

      {/* Pending Approvals Queue */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {user.role === "employee"
                ? "My Pending Leave Requests"
                : "Pending Leave Approvals"}
            </h2>
            <p className="text-xs text-slate-500">
              {user.role === "manager"
                ? "Showing requests from your direct reports only"
                : user.role === "hr_admin"
                ? "Showing all pending leave requests across Northwind Labs"
                : "Your submitted requests awaiting review"}
            </p>
          </div>
          <Link
            href="/leave"
            className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
          >
            View all leave →
          </Link>
        </div>

        {data.pendingApprovals.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No pending leave requests in your queue.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {data.pendingApprovals.map((req) => {
              const canAct =
                (user.role === "hr_admin" || user.role === "manager") &&
                req.employee.id !== user.id;
              return (
                <div
                  key={req.id}
                  className="p-4 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm text-slate-900">
                        {req.employee.name}
                      </span>
                      <span className="text-xs text-slate-500">
                        {req.employee.department} • {req.employee.title}
                      </span>
                      <span className="text-[11px] font-semibold uppercase px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                        {req.type}
                      </span>
                    </div>
                    <div className="text-xs text-slate-600 mt-1">
                      <span className="font-medium">
                        {req.startDate} to {req.endDate}
                      </span>{" "}
                      ({req.workingDays} working day
                      {req.workingDays === 1 ? "" : "s"}) - {req.reason}
                    </div>
                  </div>

                  {canAct && (
                    <div className="flex items-center gap-2">
                      <button
                        disabled={busyId === req.id}
                        onClick={() => handleReview(req.id, "approve")}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Approve
                      </button>
                      <button
                        disabled={busyId === req.id}
                        onClick={() => handleReview(req.id, "reject")}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <AppShell>
      {({ user }) => <DashboardContent user={user} />}
    </AppShell>
  );
}
