"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/hooks/useAuth";
import Card from "@/components/ui/Card";
import { fmtKES } from "@/lib/store";
import {
  listAuditLogs,
  listSystemUsers,
  loadBackupState,
  loadLatestSystemReport,
  type AuditLogEntry,
  type BackupState,
  type SystemReport,
  type SystemUser,
} from "@/services/systemAdminService";
import type { Role } from "@/types/user";

const ROLES: Role[] = ["sysadmin"];
const DISPLAY_ROLES: Role[] = ["member", "officer", "sacco_admin", "sysadmin"];

interface DashboardData {
  users: SystemUser[];
  audit: AuditLogEntry[];
  backup: BackupState;
  report: SystemReport | null;
}

/** System administrator dashboard: live user, audit, schedule and report data. */
export default function SystemAdminDashboard() {
  const { user, ready } = useAuth(ROLES);
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!user) return;
    let active = true;
    void Promise.all([
      listSystemUsers(),
      listAuditLogs(),
      loadBackupState(),
      loadLatestSystemReport(),
    ])
      .then(([users, audit, backup, report]) => {
        if (active) setData({ users, audit, backup, report });
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Unable to load dashboard data.");
      });
    return () => {
      active = false;
    };
  }, [user]);

  if (!ready || !user || !data) {
    return (
      <div>
        <p className="text-sm text-slate-500">{error || "Loading dashboard..."}</p>
      </div>
    );
  }

  const metrics = data.report?.result;
  const activeUsers = data.users.filter((account) => account.active).length;
  const lastBackupRecord = data.backup.records.find((record) => record.completedAt);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">System Administrator Dashboard</h1>
        <p className="mt-1 text-sm text-slate-500">
          Live account and audit data; financial figures come from the latest generated system report.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-medium text-slate-500">User Accounts</p>
          <h3 className="mt-2 text-2xl font-bold text-slate-900">{data.users.length}</h3>
          <p className="mt-1 text-xs text-slate-600">{activeUsers} active</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-medium text-slate-500">Members</p>
          <h3 className="mt-2 text-2xl font-bold text-slate-900">{metrics?.members ?? "—"}</h3>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-medium text-slate-500">Total Deposits</p>
          <h3 className="mt-2 text-2xl font-bold text-slate-900">
            {metrics ? fmtKES(metrics.depositsCents) : "—"}
          </h3>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-medium text-slate-500">Loans Outstanding</p>
          <h3 className="mt-2 text-2xl font-bold text-slate-900">
            {metrics ? fmtKES(metrics.outstandingCents) : "—"}
          </h3>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <h3 className="mb-2 font-bold text-slate-900">Platform</h3>
          <p className="text-sm text-slate-700">Recent audit entries: <b>{data.audit.length}</b></p>
          <p className="text-sm text-slate-700">
            Pending loans: <b>{metrics?.pendingLoans ?? "—"}</b>
          </p>
          <p className="text-sm text-slate-700">
            Backup preference: <b>{data.backup.frequency} at {data.backup.runTime}</b>
          </p>
          <p className="mt-2 text-xs text-slate-500">
            Actual backup status is managed by your organization&apos;s backup service.
            {lastBackupRecord?.completedAt
              ? ` Latest recorded completion: ${new Date(lastBackupRecord.completedAt).toLocaleString("en-KE")}.`
              : ""}
          </p>
          <Link href="/system-admin/backups" className="mt-2 inline-block text-sm text-blue-900 hover:underline">
            Backup settings
          </Link>
        </Card>
        <Card>
          <h3 className="mb-2 font-bold text-slate-900">Users by Role</h3>
          {DISPLAY_ROLES.map((role) => (
            <p key={role} className="text-sm text-slate-700">
              {role}: <b>{data.users.filter((account) => account.role === role).length}</b>
            </p>
          ))}
        </Card>
        <Card>
          <h3 className="mb-2 font-bold text-slate-900">Recent Activity</h3>
          {data.audit.slice(0, 4).map((entry) => (
            <p key={entry.id} className="text-sm text-slate-700">
              {entry.action} — {entry.detail}
            </p>
          ))}
          {data.audit.length === 0 && <p className="text-sm text-slate-500">No recent activity.</p>}
          <Link href="/system-admin/audit-logs" className="mt-2 inline-block text-sm text-blue-900 hover:underline">
            View audit log
          </Link>
        </Card>
      </div>

      {!data.report && (
        <p className="text-sm text-slate-500">
          No financial report has been generated yet. <Link href="/system-admin/reports" className="text-blue-900 hover:underline">Generate one</Link>.
        </p>
      )}
      {data.report && (
        <p className="text-xs text-slate-500">
          Financial totals are from the report generated {new Date(data.report.generatedAt).toLocaleString("en-KE")}.
          <Link href="/system-admin/reports" className="ml-1 text-blue-900 hover:underline">View report</Link>
        </p>
      )}
    </div>
  );
}
