import "dotenv/config";
import fs from "fs";
import path from "path";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

interface SeedEmployeeRow {
  employeeCode: string;
  name: string;
  email: string;
  role: "hr_admin" | "manager" | "employee";
  department: string;
  title: string;
  phone?: string;
  location?: string;
  joinDate: string;
  isActive: boolean;
  managerCode: string | null;
}

interface SeedHolidayRow {
  date: string;
  name: string;
}

function getRecentWorkdays(count: number): string[] {
  const days: string[] = [];
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  while (days.length < count) {
    const dow = d.getUTCDay();
    if (dow !== 0 && dow !== 6) {
      days.push(d.toISOString().slice(0, 10));
    }
    d.setUTCDate(d.getUTCDate() - 1);
  }
  return days;
}

async function main() {
  const dataDir = path.join(process.cwd(), "data");
  const employeesRaw = fs.readFileSync(
    path.join(dataDir, "employees.json"),
    "utf-8"
  );
  const holidaysRaw = fs.readFileSync(
    path.join(dataDir, "holidays.json"),
    "utf-8"
  );

  const employees: SeedEmployeeRow[] = JSON.parse(employeesRaw);
  const holidays: SeedHolidayRow[] = JSON.parse(holidaysRaw);

  const defaultPasswordHash = await bcrypt.hash("Northwind2026!", 10);

  // 1. Seed holidays idempotently
  for (const h of holidays) {
    await prisma.holiday.upsert({
      where: { date: h.date },
      update: { name: h.name },
      create: { date: h.date, name: h.name },
    });
  }

  // 2. First pass: upsert employees without managerId so self-relations resolve cleanly
  const codeToId = new Map<string, string>();
  for (const emp of employees) {
    const record = await prisma.employee.upsert({
      where: { employeeCode: emp.employeeCode },
      update: {
        name: emp.name,
        email: emp.email.toLowerCase(),
        role: emp.role,
        department: emp.department,
        title: emp.title,
        phone: emp.phone ?? null,
        location: emp.location ?? null,
        joinDate: new Date(`${emp.joinDate}T00:00:00.000Z`),
        isActive: emp.isActive,
      },
      create: {
        employeeCode: emp.employeeCode,
        name: emp.name,
        email: emp.email.toLowerCase(),
        passwordHash: defaultPasswordHash,
        role: emp.role,
        department: emp.department,
        title: emp.title,
        phone: emp.phone ?? null,
        location: emp.location ?? null,
        joinDate: new Date(`${emp.joinDate}T00:00:00.000Z`),
        isActive: emp.isActive,
      },
    });
    codeToId.set(emp.employeeCode, record.id);
  }

  // 3. Second pass: assign managerId relations
  for (const emp of employees) {
    const managerId = emp.managerCode
      ? (codeToId.get(emp.managerCode) ?? null)
      : null;
    await prisma.employee.update({
      where: { employeeCode: emp.employeeCode },
      data: { managerId },
    });
  }

  // 4. Seed baseline attendance & sample leave requests only if none exist yet
  const existingAttendanceCount = await prisma.attendance.count();
  const hrId = codeToId.get("NW-001") ?? null;
  const managerId = codeToId.get("NW-003") ?? null;
  const priyaId = codeToId.get("NW-007");
  const ethanId = codeToId.get("NW-008");
  const hannahId = codeToId.get("NW-009");
  const formerId = codeToId.get("NW-039");

  if (existingAttendanceCount === 0) {
    const recentWorkdays = getRecentWorkdays(6);
    const activeIds = employees
      .filter((e) => e.isActive)
      .map((e) => codeToId.get(e.employeeCode)!)
      .filter(Boolean);

    for (let dayIdx = 0; dayIdx < recentWorkdays.length; dayIdx++) {
      const dateStr = recentWorkdays[dayIdx];
      for (let i = 0; i < activeIds.length; i++) {
        // Leave a few unmarked for "today" (dayIdx === 0) so dashboard shows realistic mix
        if (dayIdx === 0 && i % 7 === 0) continue;
        let status = "present";
        if ((i + dayIdx) % 13 === 0) status = "absent";
        else if ((i + dayIdx) % 9 === 0) status = "half-day";

        await prisma.attendance.upsert({
          where: {
            employeeId_date: { employeeId: activeIds[i], date: dateStr },
          },
          update: {},
          create: {
            employeeId: activeIds[i],
            date: dateStr,
            status,
            markedById: hrId,
          },
        });
      }
    }

    // Historical attendance for deactivated employee NW-039 (preserved history)
    if (formerId && recentWorkdays[2]) {
      await prisma.attendance.upsert({
        where: {
          employeeId_date: { employeeId: formerId, date: recentWorkdays[2] },
        },
        update: {},
        create: {
          employeeId: formerId,
          date: recentWorkdays[2],
          status: "present",
          note: "Final handover day",
          markedById: hrId,
        },
      });
    }
  }

  const existingLeaveCount = await prisma.leaveRequest.count();
  if (existingLeaveCount === 0 && priyaId && ethanId && hannahId) {
    const year = new Date().getUTCFullYear();
    await prisma.leaveRequest.createMany({
      data: [
        {
          employeeId: priyaId,
          type: "casual",
          startDate: `${year}-03-10`,
          endDate: `${year}-03-11`,
          workingDays: 2,
          reason: "Family visit",
          status: "approved",
          reviewedById: managerId,
          reviewedAt: new Date(),
        },
        {
          employeeId: priyaId,
          type: "sick",
          startDate: `${year}-06-15`,
          endDate: `${year}-06-15`,
          workingDays: 1,
          reason: "Dental appointment",
          status: "approved",
          reviewedById: managerId,
          reviewedAt: new Date(),
        },
        {
          employeeId: ethanId,
          type: "casual",
          startDate: `${year}-12-28`,
          endDate: `${year}-12-29`,
          workingDays: 2,
          reason: "Year-end travel",
          status: "pending",
        },
        {
          employeeId: hannahId,
          type: "sick",
          startDate: `${year}-12-30`,
          endDate: `${year}-12-30`,
          workingDays: 1,
          reason: "Routine medical checkup",
          status: "pending",
        },
        ...(formerId
          ? [
              {
                employeeId: formerId,
                type: "casual",
                startDate: `${year}-02-02`,
                endDate: `${year}-02-03`,
                workingDays: 2,
                reason: "Personal errands",
                status: "approved",
                reviewedById: managerId,
                reviewedAt: new Date(),
              },
            ]
          : []),
      ],
    });
  }

  console.log(
    `Seeded ${employees.length} employees and ${holidays.length} holidays.`
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
