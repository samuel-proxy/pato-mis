"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import Card from "@/components/ui/Card";
import Table, { TableHead, TableRow, TableCell } from "@/components/ui/Table";
import { listAuditLogs, type AuditLogEntry } from "@/services/systemAdminService";
import type { Role } from "@/types/user";

const ROLES: Role[] = ["sysadmin"];

/** Audit log (FR25): Supabase records are append-only and cannot be changed here. */
export default function AuditLogsPage() {
  const { user, ready } = useAuth(ROLES);
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!user) return;
    let active = true;
    void listAuditLogs()
      .then((entries) => {
        if (active) setLogs(entries);
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Unable to load audit logs.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  if (!ready || !user) return <p className="text-sm text-slate-500">Loading...</p>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Audit Logs</h1>
        <p className="mt-1 text-sm text-slate-500">
          Recent Supabase activity. Entries cannot be edited or deleted.
        </p>
      </div>

      {error && (
        <p role="alert" className="rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>
      )}

      <Card>
        <Table>
          <TableHead>
            <TableRow>
              <TableCell>Log ID</TableCell>
              <TableCell>Timestamp</TableCell>
              <TableCell>Actor</TableCell>
              <TableCell>Action</TableCell>
              <TableCell>Detail</TableCell>
            </TableRow>
          </TableHead>
          <tbody>
            {logs.map((entry) => (
              <TableRow key={entry.id}>
                <TableCell className="font-medium text-slate-800">{entry.id}</TableCell>
                <TableCell className="text-slate-600">
                  {new Date(entry.createdAt).toLocaleString("en-KE")}
                </TableCell>
                <TableCell className="text-slate-700">{entry.actor}</TableCell>
                <TableCell className="text-slate-600">{entry.action}</TableCell>
                <TableCell className="text-slate-600">{entry.detail}</TableCell>
              </TableRow>
            ))}
          </tbody>
        </Table>
        {loading && <p className="mt-3 text-sm text-slate-500">Loading audit logs...</p>}
        {!loading && logs.length === 0 && <p className="mt-3 text-sm text-slate-500">No audit entries found.</p>}
      </Card>
    </div>
  );
}
