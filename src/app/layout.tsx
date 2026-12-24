import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Northwind Labs — HRMS Portal",
  description:
    "AI-Powered HRMS Portal for Northwind Labs (Employees, Attendance, Leave, Policy Assistant & Resume Screening)",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
