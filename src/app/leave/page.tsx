"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AppShell, ClientUser } from "@/components/AppShell";
import { countLeaveWorkingDays } from "@/lib/leave-engine";
import { CheckCircle2, XCircle, Ban, CalendarDays } from "lucide-react";

interface BalanceBox {
  entitled: number;
  annualCap: number;
  approved: number;
  pending: number;
  available: number;
}

interface LeaveRequestRow {
  id: string;
  employeeId: string;
  type: "casual" | "sick";
  startDate: string;
  endDate: string;
  workingDays: number;
  reason: string;
  status: "pending" | "approved" | "rejected" | "cancelled";
  reviewNote: string | null;
  employee: {
    id: string;
    employeeCode: string;
    name: string;
    department: string;
    title: string;
    managerId: string | null;
  };
  reviewedBy: { id: string; name: string } | null;
}

interface HolidayRow {
  id: string;
  date: string;
  name: string;
}

const STATUS_BADGES: Record<LeaveRequestRow["status"], string> = {
  pending: "bg-amber-100 text-amber-800",
  approved: "bg-emerald-100 text-emerald-800",
  rejected: "bg-rose-100 text-rose-800",
  cancelled: "bg-slate-200 text-slate-700",
};

function LeaveContent({ user }: { user: ClientUser }) {
  const [balances, setBalances] = useState<{
    year: number;
    casual: BalanceBox;
    sick: BalanceBox;
  } | null>(null);
  const [requests, setRequests] = useState<LeaveRequestRow[]>([]);
  const [holidays, setHolidays] = useState<HolidayRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const todayIso = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({
    type: "casual" as "casual" | "sick",
    startDate: todayIso,
    endDate: todayIso,
    reason: "",
  });
  const [submitting, setSubmitting] = useState(false);

  const loadLeave = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/leave", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to load leave data.");
        return;
      }
      setBalances(json.balances);
      setRequests(json.requests || []);
      setHolidays(json.holidays || []);
    } catch {
      setError("Network error loading leave data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLeave();
  }, [loadLeave]);

  // Live preview of working days excluding weekends + supplied holidays
  const preview = useMemo(() => {
    try {
      return countLeaveWorkingDays(
        form.startDate,
        form.endDate,
        holidays.map((h) => h.date)
      );
    } catch (err) {
      return {
        error: err instanceof Error ? err.message : "Invalid dates",
      };
    }
  }, [form.startDate, form.endDate, holidays]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/leave", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to submit leave request.");
        return;
      }
      setSuccess(
        `Submitted ${json.request.type} leave request for ${json.request.workingDays} working day(s). Balance reserved while pending.`
      );
      setForm({ ...form, reason: "" });
      await loadLeave();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAction(
    id: string,
    action: "approve" | "reject" | "cancel"
  ) {
    setBusyId(id);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(`/api/leave/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || `Failed to ${action} leave request.`);
        return;
      }
      setSuccess(
        `Leave request ${
          action === "approve"
            ? "approved"
            : action === "reject"
            ? "rejected (days returned)"
            : "cancelled (days returned)"
        }.`
      );
      await loadLeave();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Leave Management</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Casual (1/month, no carry-forward) • Sick (8/year Jan 1) • Weekends &
          company holidays excluded automatically.
        </p>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs">
          {error}
        </div>
      )}
      {success && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs">
          {success}
        </div>
      )}

      {/* Balance Cards */}
      {balances && (
        <div className="grid md:grid-cols-2 gap-4">
          {(["casual", "sick"] as const).map((kind) => {
            const b = balances[kind];
            return (
              <div
                key={kind}
                className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm"
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold uppercase tracking-wide text-slate-800">
                    {kind} Leave ({balances.year})
                  </span>
                  <span className="text-xs text-slate-500">
                    Annual Cap: {b.annualCap}d
                  </span>
                </div>
                <div className="mt-3 grid grid-cols-4 gap-2 text-center">
                  <div className="p-2 rounded-lg bg-slate-50">
                    <div className="text-lg font-bold text-slate-900">
                      {b.entitled}
                    </div>
                    <div className="text-[11px] text-slate-500">Entitled</div>
                  </div>
                  <div className="p-2 rounded-lg bg-emerald-50">
                    <div className="text-lg font-bold text-emerald-800">
                      {b.approved}
                    </div>
                    <div className="text-[11px] text-emerald-700">Approved</div>
                  </div>
                  <div className="p-2 rounded-lg bg-amber-50">
                    <div className="text-lg font-bold text-amber-800">
                      {b.pending}
                    </div>
                    <div className="text-[11px] text-amber-700">Reserved</div>
                  </div>
                  <div className="p-2 rounded-lg bg-indigo-50">
                    <div className="text-lg font-bold text-indigo-800">
                      {b.available}
                    </div>
                    <div className="text-[11px] text-indigo-700">Available</div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Apply Form + Holidays */}
      <div className="grid lg:grid-cols-3 gap-6">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-2 bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-4"
        >
          <h2 className="text-base font-semibold text-slate-900">
            Apply for Leave
          </h2>

          <div className="grid sm:grid-cols-3 gap-4 text-sm">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Leave Type
              </label>
              <select
                value={form.type}
                onChange={(e) =>
                  setForm({
                    ...form,
                    type: e.target.value as "casual" | "sick",
                  })
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              >
                <option value="casual">Casual Leave</option>
                <option value="sick">Sick Leave</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Start Date
              </label>
              <input
                type="date"
                required
                value={form.startDate}
                onChange={(e) =>
                  setForm({ ...form, startDate: e.target.value })
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                End Date
              </label>
              <input
                type="date"
                required
                value={form.endDate}
                onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
            {"error" in preview ? (
              <span className="text-rose-700">{preview.error}</span>
            ) : (
              <div className="flex flex-wrap gap-3">
                <span>
                  Chargeable leave days:{" "}
                  <strong className="text-indigo-700">
                    {preview.workingDays}
                  </strong>
                </span>
                <span>
                  Weekends skipped: {preview.skippedWeekends.length}
                </span>
                <span>
                  Holidays skipped: {preview.skippedHolidays.length}
                  {preview.skippedHolidays.length > 0 &&
                    ` (${preview.skippedHolidays.join(", ")})`}
                </span>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Reason
            </label>
            <input
              required
              minLength={3}
              value={form.reason}
              onChange={(e) => setForm({ ...form, reason: e.target.value })}
              placeholder="Brief reason for leave..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
          >
            {submitting ? "Submitting..." : "Submit Leave Request"}
          </button>
        </form>

        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center gap-2 mb-3">
            <CalendarDays className="w-4 h-4 text-indigo-600" />
            <h2 className="text-base font-semibold text-slate-900">
              Company Holidays
            </h2>
          </div>
          <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 text-xs">
            {holidays.map((h) => (
              <div key={h.id} className="py-2 flex justify-between gap-2">
                <span className="font-mono text-slate-600">{h.date}</span>
                <span className="text-slate-800 text-right">{h.name}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Requests Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            Leave Requests
          </h2>
        </div>
        {loading ? (
          <div className="p-8 text-sm text-slate-500">Loading requests...</div>
        ) : requests.length === 0 ? (
          <div className="p-8 text-sm text-slate-500">
            No leave requests found.
          </div>
        ) : (
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                <th className="py-3 px-4">Employee</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4">Dates & Days</th>
                <th className="py-3 px-4">Reason</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {requests.map((req) => {
                const isOwner = req.employeeId === user.id;
                const canReview =
                  req.status === "pending" &&
                  !isOwner &&
                  (user.role === "hr_admin" ||
                    (user.role === "manager" &&
                      req.employee.managerId === user.id));
                const canCancel =
                  (isOwner || user.role === "hr_admin") &&
                  (req.status === "pending" ||
                    (req.status === "approved" &&
                      (user.role === "hr_admin" || req.startDate > todayIso)));

                return (
                  <tr key={req.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">
                        {req.employee.name}
                      </div>
                      <div className="text-xs text-slate-500">
                        {req.employee.department}
                      </div>
                    </td>
                    <td className="py-3 px-4 capitalize font-medium text-slate-700">
                      {req.type}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <div className="font-mono text-slate-800">
                        {req.startDate} → {req.endDate}
                      </div>
                      <div className="text-slate-500">
                        {req.workingDays} working day
                        {req.workingDays === 1 ? "" : "s"}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 max-w-xs">
                      {req.reason}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`text-xs font-semibold px-2 py-0.5 rounded-full capitalize ${
                          STATUS_BADGES[req.status]
                        }`}
                      >
                        {req.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                      {canReview && (
                        <>
                          <button
                            disabled={busyId === req.id}
                            onClick={() => handleAction(req.id, "approve")}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                          >
                            <CheckCircle2 className="w-3 h-3" /> Approve
                          </button>
                          <button
                            disabled={busyId === req.id}
                            onClick={() => handleAction(req.id, "reject")}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                          >
                            <XCircle className="w-3 h-3" /> Reject
                          </button>
                        </>
                      )}
                      {canCancel && (
                        <button
                          disabled={busyId === req.id}
                          onClick={() => handleAction(req.id, "cancel")}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 text-slate-700 hover:bg-slate-100 text-xs font-semibold cursor-pointer"
                        >
                          <Ban className="w-3 h-3" /> Cancel
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

export default function LeavePage() {
  return (
    <AppShell>
      {({ user }) => <LeaveContent user={user} />}
    </AppShell>
  );
}
