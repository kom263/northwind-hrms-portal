"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AppShell, ClientUser } from "@/components/AppShell";

interface AttendanceEmployee {
  id: string;
  employeeCode: string;
  name: string;
  department: string;
  title: string;
  isActive: boolean;
}

interface AttendanceRecord {
  id: string;
  employeeId: string;
  date: string;
  status: "present" | "absent" | "half-day";
  note: string | null;
}

interface HolidayItem {
  id: string;
  date: string;
  name: string;
}

const STATUS_STYLES: Record<string, string> = {
  present: "bg-emerald-100 text-emerald-800 border-emerald-300",
  absent: "bg-rose-100 text-rose-800 border-rose-300",
  "half-day": "bg-amber-100 text-amber-800 border-amber-300",
};

function getDaysInMonth(month: string): string[] {
  const [y, m] = month.split("-").map(Number);
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const days: string[] = [];
  for (let d = 1; d <= count; d++) {
    days.push(`${month}-${String(d).padStart(2, "0")}`);
  }
  return days;
}

function AttendanceContent({ user }: { user: ClientUser }) {
  const defaultMonth = new Date().toISOString().slice(0, 7);
  const [month, setMonth] = useState(defaultMonth);
  const [employees, setEmployees] = useState<AttendanceEmployee[]>([]);
  const [selectedEmpId, setSelectedEmpId] = useState(user.id);
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [holidays, setHolidays] = useState<HolidayItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingDate, setSavingDate] = useState<string | null>(null);

  const loadAttendance = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/attendance?month=${encodeURIComponent(month)}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to load attendance.");
        return;
      }
      setEmployees(json.employees || []);
      setRecords(json.records || []);
      setHolidays(json.holidays || []);
      if (
        json.employees?.length &&
        !json.employees.some((e: AttendanceEmployee) => e.id === selectedEmpId)
      ) {
        setSelectedEmpId(json.employees[0].id);
      }
    } catch {
      setError("Network error loading attendance.");
    } finally {
      setLoading(false);
    }
  }, [month, selectedEmpId]);

  useEffect(() => {
    loadAttendance();
  }, [loadAttendance]);

  async function markDay(
    date: string,
    status: "present" | "absent" | "half-day"
  ) {
    setSavingDate(date);
    setError(null);
    try {
      const res = await fetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employeeId: selectedEmpId,
          date,
          status,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to save attendance.");
        return;
      }
      setRecords((prev) => {
        const filtered = prev.filter(
          (r) => !(r.employeeId === selectedEmpId && r.date === date)
        );
        return [...filtered, json.record];
      });
    } finally {
      setSavingDate(null);
    }
  }

  const selectedEmployee = employees.find((e) => e.id === selectedEmpId);
  const empRecords = records.filter((r) => r.employeeId === selectedEmpId);
  const recordByDate = new Map(empRecords.map((r) => [r.date, r]));
  const holidayByDate = new Map(holidays.map((h) => [h.date, h.name]));
  const days = getDaysInMonth(month);

  const presentCount = empRecords.filter((r) => r.status === "present").length;
  const absentCount = empRecords.filter((r) => r.status === "absent").length;
  const halfDayCount = empRecords.filter((r) => r.status === "half-day").length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Monthly Attendance
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Mark present, absent, or half-day per day and review monthly records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {employees.length > 1 && (
            <select
              value={selectedEmpId}
              onChange={(e) => setSelectedEmpId(e.target.value)}
              className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
            >
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name} ({e.employeeCode})
                  {e.isActive ? "" : " [Deactivated]"}
                </option>
              ))}
            </select>
          )}

          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
          />
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs">
          {error}
        </div>
      )}

      {/* Monthly Summary Pills */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <div className="text-xs text-slate-500 font-semibold uppercase">
            Employee
          </div>
          <div className="text-sm font-bold text-slate-900 mt-1 truncate">
            {selectedEmployee?.name || user.name}
          </div>
          <div className="text-xs text-slate-500">
            {selectedEmployee?.department || user.department}
          </div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <div className="text-xs text-emerald-700 font-semibold uppercase">
            Present
          </div>
          <div className="text-2xl font-bold text-emerald-800 mt-1">
            {presentCount}
          </div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <div className="text-xs text-amber-700 font-semibold uppercase">
            Half-Day
          </div>
          <div className="text-2xl font-bold text-amber-800 mt-1">
            {halfDayCount}
          </div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <div className="text-xs text-rose-700 font-semibold uppercase">
            Absent
          </div>
          <div className="text-2xl font-bold text-rose-800 mt-1">
            {absentCount}
          </div>
        </div>
      </div>

      {/* Monthly Grid */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-8 text-sm text-slate-500">
            Loading monthly attendance...
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {days.map((dateStr) => {
              const dt = new Date(`${dateStr}T00:00:00Z`);
              const dow = dt.getUTCDay();
              const dayName = dt.toLocaleDateString("en-US", {
                weekday: "short",
                timeZone: "UTC",
              });
              const isWeekend = dow === 0 || dow === 6;
              const holidayName = holidayByDate.get(dateStr);
              const existing = recordByDate.get(dateStr);
              const canEdit = selectedEmployee?.isActive ?? true;

              return (
                <div
                  key={dateStr}
                  className={`px-4 py-3 flex flex-wrap items-center justify-between gap-3 ${
                    isWeekend || holidayName ? "bg-slate-50/80" : "bg-white"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-[200px]">
                    <span className="font-mono text-xs font-semibold text-slate-700 w-24">
                      {dateStr}
                    </span>
                    <span className="text-xs font-medium text-slate-500 w-10">
                      {dayName}
                    </span>
                    {holidayName && (
                      <span className="text-[11px] px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-medium">
                        Holiday: {holidayName}
                      </span>
                    )}
                    {!holidayName && isWeekend && (
                      <span className="text-[11px] px-2 py-0.5 rounded bg-slate-200 text-slate-600">
                        Weekend
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {existing ? (
                      <span
                        className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border capitalize ${
                          STATUS_STYLES[existing.status]
                        }`}
                      >
                        {existing.status}
                      </span>
                    ) : (
                      <span className="text-xs text-slate-400">Unmarked</span>
                    )}

                    {canEdit && (
                      <div className="flex items-center gap-1 ml-2">
                        {(["present", "half-day", "absent"] as const).map(
                          (st) => (
                            <button
                              key={st}
                              disabled={savingDate === dateStr}
                              onClick={() => markDay(dateStr, st)}
                              className={`px-2.5 py-1 rounded text-[11px] font-semibold border transition cursor-pointer capitalize ${
                                existing?.status === st
                                  ? "bg-slate-900 text-white border-slate-900"
                                  : "bg-white text-slate-600 border-slate-300 hover:bg-slate-100"
                              }`}
                            >
                              {st}
                            </button>
                          )
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export default function AttendancePage() {
  return (
    <AppShell>
      {({ user }) => <AttendanceContent user={user} />}
    </AppShell>
  );
}
