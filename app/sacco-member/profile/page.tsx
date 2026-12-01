"use client";

import { useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import Card from "@/components/ui/Card";
import { fmtKES, outstandingLoans } from "@/lib/store";
import { createClient } from "@/lib/supabase/client";
import { submitMemberFeedback } from "@/services/appDataService";
import type { Role } from "@/types/user";

const ROLES: Role[] = ["member"];
const inp =
  "w-full border border-slate-400 rounded px-3 py-2 text-sm bg-white text-black outline-none focus:border-blue-900";

/** Member profile: own record, account and feedback. */
export default function ProfilePage() {
  const { db, user, ready, msg, setMsg } = useAuth(ROLES);
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  if (!ready || !db || !user) return <p className="text-sm text-slate-500">Loading...</p>;
  const memberUser = user;
  const me = db.members.find((m) => m.id === memberUser.memberId);

  async function sendFeedback() {
    if (!subject.trim() || !message.trim()) {
      setMsg("Subject and message are required.");
      return;
    }
    if (!memberUser.memberId) {
      setMsg("No member record is linked to this account.");
      return;
    }
    setSubmitting(true);
    setMsg("");
    try {
      await submitMemberFeedback(createClient(), memberUser.memberId, subject, message);
      setSubject("");
      setMessage("");
      setSent(true);
      setMsg("Thank you — your feedback was submitted.");
    } catch (error) {
      setMsg(error instanceof Error ? error.message : "Unable to send feedback.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">My Profile</h1>
        <p className="mt-1 text-sm text-slate-500">Your membership record and account.</p>
      </div>

      {msg && (
        <p className="rounded border border-slate-300 bg-slate-50 px-3 py-2 text-sm">{msg}</p>
      )}

      <Card>
        <h3 className="mb-3 font-bold text-slate-900">Membership Record</h3>
        {me ? (
          <div className="grid gap-2 text-sm sm:grid-cols-2">
            <p>Name: <b>{me.name}</b></p>
            <p>Membership number: <b>{me.id}</b></p>
            <p>National ID: <b>{me.nationalId}</b> {me.idVerified ? "(verified)" : "(not verified)"}</p>
            <p>Phone: <b>{me.phone}</b></p>
            <p>Email: <b>{me.email}</b></p>
            <p>Joined: <b>{me.joined}</b></p>
            <p>Deposits: <b>{fmtKES(me.depositsCents)}</b></p>
            <p>Savings: <b>{fmtKES(me.savingsCents)}</b></p>
            <p>Outstanding loans: <b>{fmtKES(outstandingLoans(db, me.id))}</b></p>
            <p>
              Status:{" "}
              {me.inArrears ? (
                <b className="text-red-600">In arrears</b>
              ) : (
                <b className="text-green-700">Good standing</b>
              )}
            </p>
          </div>
        ) : (
          <p className="text-sm text-slate-500">No member record linked to this account.</p>
        )}
        <p className="mt-3 text-sm text-slate-600">
          Signed in as <b>{memberUser.username}</b> ({memberUser.name}).
        </p>
      </Card>

      <Card>
        <h3 className="mb-3 font-bold text-slate-900">Send Feedback</h3>
        <div className="space-y-3">
          <label className="block text-sm">
            <span className="text-slate-600">Subject</span>
            <input className={`${inp} mt-1`} value={subject} onChange={(e) => setSubject(e.target.value)} />
          </label>
          <label className="block text-sm">
            <span className="text-slate-600">Message</span>
            <textarea
              className={`${inp} mt-1`}
              rows={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
          </label>
          <button
            type="button"
            disabled={submitting}
            onClick={() => void sendFeedback()}
            className="rounded bg-blue-900 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
          >
            {submitting ? "Sending..." : "Send feedback"}
          </button>
          {sent && <p className="text-sm text-green-700">Feedback saved and visible to the SACCO administrator.</p>}
        </div>
      </Card>
    </div>
  );
}
