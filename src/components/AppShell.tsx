"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  CalendarCheck,
  PlaneTakeoff,
  Bot,
  FileSearch,
  LogOut,
  ShieldCheck,
  Sparkles,
  AlertTriangle,
} from "lucide-react";

export interface ClientUser {
  id: string;
  employeeCode: string;
  name: string;
  email: string;
  role: "hr_admin" | "manager" | "employee";
  department: string;
  title: string;
  managerId: string | null;
  isActive: boolean;
  joinDate: string;
}

export interface AiStatusInfo {
  enabled: boolean;
  provider: string | null;
  model: string | null;
}

const ROLE_LABELS: Record<ClientUser["role"], string> = {
  hr_admin: "HR Admin",
  manager: "Manager",
  employee: "Employee",
};

const ROLE_BADGE_STYLES: Record<ClientUser["role"], string> = {
  hr_admin: "bg-indigo-100 text-indigo-800 border-indigo-200",
  manager: "bg-amber-100 text-amber-800 border-amber-200",
  employee: "bg-emerald-100 text-emerald-800 border-emerald-200",
};

export function AppShell({
  children,
}: {
  children: (ctx: { user: ClientUser; aiStatus: AiStatusInfo }) => React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<ClientUser | null>(null);
  const [aiStatus, setAiStatus] = useState<AiStatusInfo>({
    enabled: false,
    provider: null,
    model: null,
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const meRes = await fetch("/api/auth/me", { cache: "no-store" });
        if (!meRes.ok) {
          router.replace("/login");
          return;
        }
        const meData = await meRes.json();
        const aiRes = await fetch("/api/ai/status", { cache: "no-store" });
        const aiData = aiRes.ok
          ? await aiRes.json()
          : { enabled: false, provider: null, model: null };

        if (active) {
          setUser(meData.user);
          setAiStatus({
            enabled: Boolean(aiData.enabled),
            provider: aiData.provider ?? null,
            model: aiData.model ?? null,
          });
        }
      } catch {
        router.replace("/login");
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [router]);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="text-sm text-slate-500 animate-pulse">
          Loading Northwind HRMS...
        </div>
      </div>
    );
  }

  if (!user) return null;

  const navItems = [
    { href: "/", label: "Dashboard", icon: LayoutDashboard, show: true },
    {
      href: "/employees",
      label: user.role === "employee" ? "My Profile" : "Employees",
      icon: Users,
      show: true,
    },
    { href: "/attendance", label: "Attendance", icon: CalendarCheck, show: true },
    { href: "/leave", label: "Leave", icon: PlaneTakeoff, show: true },
    { href: "/policy", label: "Policy Assistant", icon: Bot, show: true },
    {
      href: "/screening",
      label: "Resume Screening",
      icon: FileSearch,
      show: user.role === "hr_admin",
    },
  ].filter((item) => item.show);

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-slate-50">
      <aside className="w-full md:w-64 bg-slate-900 text-slate-100 flex flex-col shrink-0">
        <div className="p-5 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-indigo-600 flex items-center justify-center font-bold text-white">
              NW
            </div>
            <div>
              <div className="font-semibold text-sm tracking-tight">
                Northwind Labs
              </div>
              <div className="text-xs text-slate-400">HRMS Portal</div>
            </div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition ${
                  active
                    ? "bg-indigo-600 text-white"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 space-y-3">
          <div
            className={`flex items-center gap-2 px-2.5 py-1.5 rounded-md text-xs ${
              aiStatus.enabled
                ? "bg-emerald-950/70 text-emerald-300 border border-emerald-800/70"
                : "bg-amber-950/60 text-amber-300 border border-amber-800/70"
            }`}
          >
            {aiStatus.enabled ? (
              <>
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>
                  AI Ready ({aiStatus.provider})
                </span>
              </>
            ) : (
              <>
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>AI Disabled (No Key)</span>
              </>
            )}
          </div>

          <div className="bg-slate-800/70 rounded-lg p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-medium truncate">{user.name}</div>
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded border font-semibold ${
                  ROLE_BADGE_STYLES[user.role]
                }`}
              >
                {ROLE_LABELS[user.role]}
              </span>
            </div>
            <div className="text-xs text-slate-400 truncate mt-0.5">
              {user.title}
            </div>
            <div className="text-[11px] text-slate-500 flex items-center gap-1 mt-1">
              <ShieldCheck className="w-3 h-3" />
              <span>{user.employeeCode}</span>
            </div>
          </div>

          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 transition cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      <main className="flex-1 min-w-0 p-4 md:p-8 max-w-7xl w-full mx-auto">
        {children({ user, aiStatus })}
      </main>
    </div>
  );
}
