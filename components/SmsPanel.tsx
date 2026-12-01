"use client";

import { useState } from "react";
import { usePato } from "@/hooks/usePato";
import { createClient } from "@/lib/supabase/client";
import { queueSmsReminders } from "@/services/appDataService";
import Table, { TableHead, TableRow, TableCell } from "@/components/ui/Table";
import { fmtDate } from "@/lib/store";

/**
 * SMS reminders are persisted as queued records. Delivery requires a real SMS
 * provider integration; queued messages are never reported as delivered.
 */
export default function SmsPanel() {
  const { db, user, refresh, msg, setMsg } = usePato();
  const [sending, setSending] = useState(false);

  if (!db || !user) return <p className="text-sm text-slate-500">Loading...</p>;
  const currentDb = db;

  async function send(kind: "Contribution" | "Arrears") {
    setSending(true);
    setMsg("");
    try {
      const message = await queueSmsReminders(createClient(), currentDb, kind);
      await refresh();
      setMsg(message);
    } catch (error) {
      setMsg(error instanceof Error ? error.message : "Unable to queue SMS reminders.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={sending}
          onClick={() => void send("Contribution")}
          className="rounded bg-blue-900 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
        >
          Queue contribution reminders
        </button>
        <button
          type="button"
          disabled={sending}
          onClick={() => void send("Arrears")}
          className="rounded bg-blue-900 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
        >
          Queue arrears reminders
        </button>
      </div>

      <p className="text-xs text-slate-500">
        Contribution reminders go to all members; arrears reminders go only to members in arrears.
        Messages are queued, not sent. Configure a messaging service before using reminders.
      </p>
      {msg && <p className="rounded border border-slate-300 bg-slate-50 px-3 py-2 text-sm">{msg}</p>}

      <Table>
        <TableHead>
          <TableRow>
            <TableCell>To</TableCell>
            <TableCell>Message</TableCell>
            <TableCell>Kind</TableCell>
            <TableCell>Status</TableCell>
            <TableCell>Date</TableCell>
          </TableRow>
        </TableHead>
        <tbody>
          {db.sms.slice(0, 20).map((s) => (
            <TableRow key={s.id}>
              <TableCell className="text-slate-700">{s.to}</TableCell>
              <TableCell className="text-slate-600">{s.message}</TableCell>
              <TableCell className="text-slate-600">{s.kind}</TableCell>
              <TableCell className="text-slate-700">{s.status}</TableCell>
              <TableCell className="text-slate-600">{fmtDate(s.date)}</TableCell>
            </TableRow>
          ))}
        </tbody>
      </Table>
      {db.sms.length === 0 && <p className="text-sm text-slate-500">No reminder records yet.</p>}
    </div>
  );
}
