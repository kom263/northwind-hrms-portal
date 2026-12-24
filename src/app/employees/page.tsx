"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AppShell, ClientUser } from "@/components/AppShell";
import { Search, UserPlus, Edit3, UserX, UserCheck, X } from "lucide-react";

interface EmployeeRow {
  id: string;
  employeeCode: string;
  name: string;
  email: string;
  role: "hr_admin" | "manager" | "employee";
  department: string;
  title: string;
  phone: string | null;
  location: string | null;
  joinDate: string;
  isActive: boolean;
  managerId: string | null;
  manager: { id: string; name: string; email: string } | null;
  _count?: { reports: number };
}

function EmployeesContent({ user }: { user: ClientUser }) {
  const [employees, setEmployees] = useState<EmployeeRow[]>([]);
  const [allActiveEmployees, setAllActiveEmployees] = useState<EmployeeRow[]>([]);
  const [search, setSearch] = useState("");
  const [activeFilter, setActiveFilter] = useState<"all" | "true" | "false">("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<EmployeeRow | null>(null);
  const [form, setForm] = useState({
    name: "",
    email: "",
    role: "employee" as EmployeeRow["role"],
    department: "Engineering",
    title: "",
    phone: "",
    location: "",
    joinDate: new Date().toISOString().slice(0, 10),
    managerId: "",
  });

  const isHR = user.role === "hr_admin";

  const loadActiveChoices = useCallback(async () => {
    if (!isHR) return;
    try {
      const res = await fetch("/api/employees?active=true", {
        cache: "no-store",
      });
      if (res.ok) {
        const json = await res.json();
        setAllActiveEmployees(json.employees || []);
      }
    } catch {}
  }, [isHR]);

  const loadEmployees = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      if (activeFilter !== "all") params.set("active", activeFilter);
      const res = await fetch(`/api/employees?${params.toString()}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to load employees.");
        return;
      }
      setEmployees(json.employees || []);
    } catch {
      setError("Network error loading employees.");
    } finally {
      setLoading(false);
    }
  }, [search, activeFilter]);

  useEffect(() => {
    loadEmployees();
  }, [loadEmployees]);

  useEffect(() => {
    loadActiveChoices();
  }, [loadActiveChoices]);

  function openAddModal() {
    setEditing(null);
    setForm({
      name: "",
      email: "",
      role: "employee",
      department: "Engineering",
      title: "",
      phone: "",
      location: "",
      joinDate: new Date().toISOString().slice(0, 10),
      managerId: "",
    });
    setModalOpen(true);
  }

  function openEditModal(emp: EmployeeRow) {
    setEditing(emp);
    setForm({
      name: emp.name,
      email: emp.email,
      role: emp.role,
      department: emp.department,
      title: emp.title,
      phone: emp.phone || "",
      location: emp.location || "",
      joinDate: emp.joinDate,
      managerId: emp.managerId || "",
    });
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    try {
      if (editing) {
        const payload = isHR
          ? {
              name: form.name,
              email: form.email,
              role: form.role,
              department: form.department,
              title: form.title,
              phone: form.phone || null,
              location: form.location || null,
              joinDate: form.joinDate,
              managerId: form.managerId || null,
            }
          : {
              name: form.name,
              phone: form.phone || null,
              location: form.location || null,
            };

        const res = await fetch(`/api/employees/${editing.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const json = await res.json();
        if (!res.ok) {
          setError(json.error || "Failed to update employee.");
          return;
        }
        setSuccess(`Updated ${json.employee.name}.`);
      } else {
        const res = await fetch("/api/employees", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...form,
            phone: form.phone || null,
            location: form.location || null,
            managerId: form.managerId || null,
          }),
        });
        const json = await res.json();
        if (!res.ok) {
          setError(json.error || "Failed to create employee.");
          return;
        }
        setSuccess(
          `Added ${json.employee.name} (${json.employee.employeeCode}). Default password: Northwind2026!`
        );
      }

      setModalOpen(false);
      await Promise.all([loadEmployees(), loadActiveChoices()]);
    } catch {
      setError("Network error saving employee.");
    }
  }

  async function toggleActive(emp: EmployeeRow) {
    setError(null);
    setSuccess(null);
    const res = await fetch(`/api/employees/${emp.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !emp.isActive }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Failed to update status.");
      return;
    }
    setSuccess(
      `${emp.name} has been ${
        json.employee.isActive ? "reactivated" : "deactivated (history preserved)"
      }.`
    );
    await Promise.all([loadEmployees(), loadActiveChoices()]);
  }

  const managerChoices = (
    allActiveEmployees.length > 0 ? allActiveEmployees : employees
  ).filter((e) => e.isActive && (!editing || e.id !== editing.id));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            {user.role === "employee"
              ? "My Employee Profile"
              : user.role === "manager"
              ? "My Team Directory"
              : "Employees Directory"}
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {isHR
              ? "Manage all 40+ Northwind Labs employees, reporting lines, and active status."
              : user.role === "manager"
              ? "Viewing your profile and direct reports only (enforced server-side)."
              : "Viewing and editing your own contact details only (enforced server-side)."}
          </p>
        </div>
        {isHR && (
          <button
            onClick={openAddModal}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            Add Employee
          </button>
        )}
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

      {user.role !== "employee" && (
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, email, department, or code..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <select
            value={activeFilter}
            onChange={(e) =>
              setActiveFilter(e.target.value as "all" | "true" | "false")
            }
            className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
          >
            <option value="all">All Statuses</option>
            <option value="true">Active Only</option>
            <option value="false">Deactivated Only</option>
          </select>
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
        {loading ? (
          <div className="p-8 text-sm text-slate-500">Loading employees...</div>
        ) : employees.length === 0 ? (
          <div className="p-8 text-sm text-slate-500">
            No matching employees found.
          </div>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                <th className="py-3 px-4">Employee</th>
                <th className="py-3 px-4">Role & Dept</th>
                <th className="py-3 px-4">Manager</th>
                <th className="py-3 px-4">Joined</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {employees.map((emp) => {
                const canEditThis = isHR || emp.id === user.id;
                return (
                  <tr key={emp.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">
                        {emp.name}
                      </div>
                      <div className="text-xs text-slate-500">
                        {emp.employeeCode} • {emp.email}
                      </div>
                      {(emp.phone || emp.location) && (
                        <div className="text-[11px] text-slate-400">
                          {[emp.location, emp.phone].filter(Boolean).join(" • ")}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-slate-800">{emp.title}</div>
                      <div className="text-xs text-slate-500">
                        {emp.department} ({emp.role.replace("_", " ")})
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">
                      {emp.manager?.name || "-"}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 font-mono">
                      {emp.joinDate}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                          emp.isActive
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-200 text-slate-700"
                        }`}
                      >
                        {emp.isActive ? "Active" : "Deactivated"}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                      {canEditThis && (
                        <button
                          onClick={() => openEditModal(emp)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3" />
                          Edit
                        </button>
                      )}
                      {isHR && emp.id !== user.id && (
                        <button
                          onClick={() => toggleActive(emp)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium cursor-pointer ${
                            emp.isActive
                              ? "bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200"
                              : "bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200"
                          }`}
                        >
                          {emp.isActive ? (
                            <>
                              <UserX className="w-3 h-3" /> Deactivate
                            </>
                          ) : (
                            <>
                              <UserCheck className="w-3 h-3" /> Reactivate
                            </>
                          )}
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

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                {editing ? `Edit ${editing.name}` : "Add New Employee"}
              </h2>
              <button
                onClick={() => setModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-4 text-sm">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Full Name
                  </label>
                  <input
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Email
                  </label>
                  <input
                    type="email"
                    required
                    disabled={!isHR}
                    value={form.email}
                    onChange={(e) =>
                      setForm({ ...form, email: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg disabled:bg-slate-100"
                  />
                </div>
              </div>

              {isHR && (
                <>
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Department
                      </label>
                      <input
                        required
                        value={form.department}
                        onChange={(e) =>
                          setForm({ ...form, department: e.target.value })
                        }
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Job Title
                      </label>
                      <input
                        required
                        value={form.title}
                        onChange={(e) =>
                          setForm({ ...form, title: e.target.value })
                        }
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Role
                      </label>
                      <select
                        value={form.role}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            role: e.target.value as EmployeeRow["role"],
                          })
                        }
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      >
                        <option value="employee">Employee</option>
                        <option value="manager">Manager</option>
                        <option value="hr_admin">HR Admin</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Join Date
                      </label>
                      <input
                        type="date"
                        required
                        value={form.joinDate}
                        onChange={(e) =>
                          setForm({ ...form, joinDate: e.target.value })
                        }
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Manager
                      </label>
                      <select
                        value={form.managerId}
                        onChange={(e) =>
                          setForm({ ...form, managerId: e.target.value })
                        }
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      >
                        <option value="">None</option>
                        {managerChoices.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name} ({m.role})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </>
              )}

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Phone
                  </label>
                  <input
                    value={form.phone}
                    onChange={(e) =>
                      setForm({ ...form, phone: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Location
                  </label>
                  <input
                    value={form.location}
                    onChange={(e) =>
                      setForm({ ...form, location: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
                >
                  {editing ? "Save Changes" : "Create Employee"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function EmployeesPage() {
  return (
    <AppShell>
      {({ user }) => <EmployeesContent user={user} />}
    </AppShell>
  );
}
