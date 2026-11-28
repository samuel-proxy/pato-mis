"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import Card from "@/components/ui/Card";
import Table, { TableHead, TableRow, TableCell } from "@/components/ui/Table";
import {
  listFeedback,
  updateFeedbackStatus,
  type AdminFeedback,
} from "@/services/saccoAdminService";
import type { Role } from "@/types/user";

const ROLES: Role[] = ["sacco_admin", "sysadmin"];

/** Member feedback inbox, backed by Supabase. */
export default function FeedbackPage() {
  const { user, ready } = useAuth(ROLES);
  const [items, setItems] = useState<AdminFeedback[]>([]);
  const [loading, setLoading] = useState(true);
  const [workingId, setWorkingId] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!user) return;
    let active = true;
    void listFeedback()
      .then((rows) => {
        if (active) setItems(rows);
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Unable to load feedback.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  if (!ready || !user) return <p className="text-sm text-slate-500">Loading...</p>;
  const actorId = user.id;

  async function mark(item: AdminFeedback) {
    setWorkingId(item.id);
    setError("");
    const status = item.status === "Open" ? "Reviewed" : "Open";
    try {
      await updateFeedbackStatus(item.id, status, actorId);
      setItems((current) =>
        current.map((feedback) => feedback.id === item.id ? { ...feedback, status } : feedback)
      );
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Unable to update feedback status.");
    } finally {
      setWorkingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Member Feedback</h1>
        <p className="mt-1 text-sm text-slate-500">Review and respond to member feedback.</p>
      </div>

      {error && <p role="alert" className="rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}

      <Card>
        {loading ? (
          <p className="text-sm text-slate-500">Loading feedback...</p>
        ) : (
          <>
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>ID</TableCell>
                  <TableCell>Member</TableCell>
                  <TableCell>Subject</TableCell>
                  <TableCell>Message</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Date</TableCell>
                  <TableCell></TableCell>
                </TableRow>
              </TableHead>
              <tbody>
                {items.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="font-medium text-slate-800">{item.id}</TableCell>
                    <TableCell className="text-slate-700">{item.member}</TableCell>
                    <TableCell className="text-slate-600">{item.subject}</TableCell>
                    <TableCell className="text-slate-500">{item.message}</TableCell>
                    <TableCell>
                      <span
                        className={`rounded-full px-2 py-1 text-xs ${
                          item.status === "Reviewed"
                            ? "bg-green-100 text-green-800"
                            : "bg-orange-100 text-orange-800"
                        }`}
                      >
                        {item.status}
                      </span>
                    </TableCell>
                    <TableCell className="text-slate-600">{item.date}</TableCell>
                    <TableCell>
                      <button
                        type="button"
                        disabled={workingId !== null}
                        onClick={() => void mark(item)}
                        className="rounded border border-slate-400 px-2 py-1 text-xs text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                      >
                        {workingId === item.id ? "Saving..." : `Mark ${item.status === "Open" ? "Reviewed" : "Open"}`}
                      </button>
                    </TableCell>
                  </TableRow>
                ))}
              </tbody>
            </Table>
            {items.length === 0 && <p className="mt-3 text-sm text-slate-500">No feedback yet.</p>}
          </>
        )}
      </Card>
    </div>
  );
}
