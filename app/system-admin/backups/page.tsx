"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import Card from "@/components/ui/Card";
import Table, { TableHead, TableRow, TableCell } from "@/components/ui/Table";
import {
  loadBackupState,
  saveBackupSchedule,
  type BackupRecord,
} from "@/services/systemAdminService";
import type { Role } from "@/types/user";

const ROLES: Role[] = ["sysadmin"];
const FREQUENCIES = ["daily", "weekly", "monthly"] as const;
type BackupFrequency = (typeof FREQUENCIES)[number];
const inp =
  "w-full border border-slate-400 rounded px-3 py-2 text-sm bg-white text-black outline-none focus:border-blue-900";

function formatBytes(bytes: number | null): string {
  if (bytes === null) return "—";
  if (bytes < 1024) return `${bytes} bytes`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

function formatDate(value: string | null): string {
  return value ? new Date(value).toLocaleString("en-KE") : "—";
}

/** Backup schedule preferences and backup records from Supabase. */
export default function BackupsPage() {
  const { user, ready } = useAuth(ROLES);
  const [frequency, setFrequency] = useState<BackupFrequency>("daily");
  const [runTime, setRunTime] = useState("02:00");
  const [records, setRecords] = useState<BackupRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!user) return;
    let active = true;
    void loadBackupState()
      .then((state) => {
        if (!active) return;
        setFrequency(state.frequency);
        setRunTime(state.runTime);
        setRecords(state.records);
      })
      .catch((error: unknown) => {
        if (active) setMessage(error instanceof Error ? error.message : "Unable to load backup settings.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  if (!ready || !user) return <p className="text-sm text-slate-500">Loading...</p>;

  async function save() {
    setSaving(true);
    setMessage("");
    try {
      await saveBackupSchedule(frequency, runTime);
      setMessage("Backup schedule preference saved to Supabase.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to save the backup schedule.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Backups</h1>
        <p className="mt-1 text-sm text-slate-500">Manage backup schedule metadata and view recorded backups.</p>
      </div>

      {message && (
        <p role="status" className="rounded border border-slate-300 bg-slate-50 px-3 py-2 text-sm">{message}</p>
      )}

      <Card>
        <h3 className="mb-2 font-bold text-slate-900">Schedule preference</h3>
        <p className="mb-3 text-sm text-slate-600">
          This saves the preferred frequency and time in Supabase. It does not start a scheduled
          backup job; configure and verify actual database backups in Supabase Dashboard under
          Database → Backups.
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <label className="block text-sm">
            <span className="text-slate-600">Frequency</span>
            <select
              className={`${inp} mt-1`}
              value={frequency}
              onChange={(event) => setFrequency(event.target.value as BackupFrequency)}
            >
              {FREQUENCIES.map((option) => (
                <option key={option} value={option}>
                  {option.charAt(0).toUpperCase() + option.slice(1)}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            <span className="text-slate-600">Preferred run time</span>
            <input
              className={`${inp} mt-1`}
              type="time"
              value={runTime}
              onChange={(event) => setRunTime(event.target.value)}
            />
          </label>
          <button
            type="button"
            onClick={() => void save()}
            disabled={loading || saving}
            className="rounded bg-blue-900 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
          >
            {saving ? "Saving..." : "Save schedule preference"}
          </button>
        </div>
      </Card>

      <Card>
        <h3 className="mb-3 font-bold text-slate-900">Recorded backups</h3>
        <Table>
          <TableHead>
            <TableRow>
              <TableCell>Created</TableCell>
              <TableCell>Status</TableCell>
              <TableCell>Completed</TableCell>
              <TableCell>Size</TableCell>
              <TableCell>Location / notes</TableCell>
            </TableRow>
          </TableHead>
          <tbody>
            {records.map((record) => (
              <TableRow key={record.id}>
                <TableCell className="text-slate-600">{formatDate(record.createdAt)}</TableCell>
                <TableCell className="text-slate-700">{record.status}</TableCell>
                <TableCell className="text-slate-600">{formatDate(record.completedAt)}</TableCell>
                <TableCell className="text-slate-600">{formatBytes(record.sizeBytes)}</TableCell>
                <TableCell className="text-slate-600">{record.location ?? record.notes ?? "—"}</TableCell>
              </TableRow>
            ))}
          </tbody>
        </Table>
        {loading && <p className="mt-3 text-sm text-slate-500">Loading backup records...</p>}
        {!loading && records.length === 0 && (
          <p className="mt-3 text-sm text-slate-500">No backup records have been recorded.</p>
        )}
      </Card>
    </div>
  );
}
