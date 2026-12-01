"use client";

import { useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import Card from "@/components/ui/Card";
import Table, { TableCell, TableHead, TableRow } from "@/components/ui/Table";
import { fmtDate, fmtKES } from "@/lib/store";
import { createClient } from "@/lib/supabase/client";
import { processWithdrawalRequest } from "@/services/appDataService";
import type { Role } from "@/types/user";

const ROLES: Role[] = ["officer"];
const inputClass =
  "w-full border border-slate-400 rounded px-3 py-2 text-sm bg-white text-black outline-none focus:border-blue-900";

export default function WithdrawalReviewPage() {
  const { db, user, ready, msg, setMsg, refresh } = useAuth(ROLES);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [processingId, setProcessingId] = useState("");

  if (!ready || !db || !user) return <p className="text-sm text-slate-500">Loading...</p>;

  const actorId = user.id;
  const pendingRequests = db.withdrawals.filter((request) => request.status === "Pending");

  async function process(requestId: string, approve: boolean) {
    setProcessingId(requestId);
    setMsg("");
    try {
      const message = await processWithdrawalRequest(
        createClient(),
        requestId,
        approve,
        actorId,
        notes[requestId]
      );
      await refresh();
      setMsg(message);
      setNotes((current) => ({ ...current, [requestId]: "" }));
    } catch (error) {
      setMsg(error instanceof Error ? error.message : "Unable to process withdrawal request.");
    } finally {
      setProcessingId("");
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Withdrawal Requests</h1>
        <p className="mt-1 text-sm text-slate-500">
          Review member requests. Approval atomically records the cash withdrawal in the savings ledger.
        </p>
      </div>

      {msg && <p role="status" className="rounded border border-slate-300 bg-slate-50 px-3 py-2 text-sm">{msg}</p>}

      <Card>
        {pendingRequests.length === 0 ? (
          <p className="text-sm text-slate-500">No pending withdrawal requests.</p>
        ) : (
          <Table>
            <TableHead>
              <tr>
                <th scope="col" className="px-3 py-2 text-sm font-medium">Requested</th>
                <th scope="col" className="px-3 py-2 text-sm font-medium">Member</th>
                <th scope="col" className="px-3 py-2 text-sm font-medium">Amount</th>
                <th scope="col" className="px-3 py-2 text-sm font-medium">Decision reason (required to reject)</th>
                <th scope="col" className="px-3 py-2 text-sm font-medium">Actions</th>
              </tr>
            </TableHead>
            <tbody>
              {pendingRequests.map((request) => {
                const member = db.members.find((item) => item.id === request.memberId);
                const busy = processingId === request.id;
                return (
                  <TableRow key={request.id}>
                    <TableCell className="text-slate-600">{fmtDate(request.requestedAt)}</TableCell>
                    <TableCell className="text-slate-700">
                      {member ? `${member.name} (${member.id})` : request.memberId}
                    </TableCell>
                    <TableCell className="font-medium text-slate-800">{fmtKES(request.amountCents)}</TableCell>
                    <TableCell>
                      <input
                        className={inputClass}
                        value={notes[request.id] ?? ""}
                        onChange={(event) =>
                          setNotes((current) => ({ ...current, [request.id]: event.target.value }))
                        }
                        aria-label={`Decision reason for ${request.id}`}
                      />
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void process(request.id, true)}
                          className="rounded bg-blue-900 px-3 py-1 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
                        >
                          Approve &amp; record cash
                        </button>
                        <button
                          type="button"
                          disabled={busy || !notes[request.id]?.trim()}
                          onClick={() => void process(request.id, false)}
                          className="rounded border border-red-600 px-3 py-1 text-sm text-red-700 hover:bg-red-50 disabled:opacity-50"
                        >
                          Reject
                        </button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  );
}
