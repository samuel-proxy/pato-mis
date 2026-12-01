"use client";

import { useState } from "react";
import { usePato } from "@/hooks/usePato";
import { fmtKES, outstandingLoans } from "@/lib/store";
import { USSD_CODE } from "@/lib/constants";
import { createClient } from "@/lib/supabase/client";
import { recordUssdSession } from "@/services/appDataService";

type Step = "dial" | "menu" | "back" | "repay" | "contribute";

const inp =
  "w-full border border-slate-400 rounded px-3 py-2 text-sm bg-white text-black outline-none focus:border-blue-900";

const menuText = "Pato Sacco\n1. Balance\n2. Loan balance\n3. Repay loan\n4. Contribute\n0. Exit";

export default function UssdSimulator() {
  const { db, user, refresh, msg, setMsg } = usePato();
  const [memberId, setMemberId] = useState("");
  const [ussd, setUssd] = useState("");
  const [step, setStep] = useState<Step>("dial");
  const [sessionId, setSessionId] = useState("");
  const [saving, setSaving] = useState(false);
  const [ussdMsg, setUssdMsg] = useState(
    `Dial ${USSD_CODE} to start. USSD menu has 3 levels or fewer.`
  );

  if (!db || !user) return <p className="text-sm text-slate-500">Loading...</p>;
  const currentDb = db;
  const currentUser = user;
  const me = currentDb.members.find((member) => member.id === memberId) ?? currentDb.members[0];

  async function send() {
    const input = ussd.trim();
    let response = "";
    let nextStep = step;
    let ended = false;
    let activeSessionId = sessionId;

    if (step === "dial") {
      if (input === USSD_CODE) {
        activeSessionId = crypto.randomUUID();
        nextStep = "menu";
        response = menuText;
      } else {
        response = `Invalid code. Dial ${USSD_CODE}`;
      }
    } else if (step === "menu") {
      if (input === "1") {
        response = me
          ? `Balance — ${me.name}\nDeposits: ${fmtKES(me.depositsCents)}\nSavings: ${fmtKES(me.savingsCents)}\n0. Back`
          : "No member record is available.";
        nextStep = "back";
      } else if (input === "2") {
        response = `Loan balance: ${fmtKES(me ? outstandingLoans(currentDb, me.id) : 0)}\n0. Back`;
        nextStep = "back";
      } else if (input === "3") {
        response = "Enter repayment amount in KES:";
        nextStep = "repay";
      } else if (input === "4") {
        response = "Enter contribution amount in KES:";
        nextStep = "contribute";
      } else if (input === "0") {
        response = `Thank you for using Pato Sacco. Dial ${USSD_CODE} to start again.`;
        nextStep = "dial";
        ended = true;
      } else {
        response = "Invalid choice. Enter 1, 2, 3, 4 or 0.";
      }
    } else if (step === "back") {
      if (input === "0") {
        response = menuText;
        nextStep = "menu";
      } else {
        response = "Enter 0 to return to the menu.";
      }
    } else if (step === "repay" || step === "contribute") {
      const amount = Number(input);
      if (!Number.isFinite(amount) || amount <= 0) {
        response = "Enter a valid amount in KES.";
      } else {
        response = "No payment or account balance was changed during this session.";
        nextStep = "back";
      }
    }

    if (!activeSessionId) activeSessionId = crypto.randomUUID();
    setSaving(true);
    setMsg("");
    try {
      await recordUssdSession(createClient(), {
        sessionId: activeSessionId,
        phone: me?.phone ?? currentUser.username,
        serviceCode: USSD_CODE,
        userInput: input,
        responseText: response,
        menuLevel: step === "dial" ? 0 : step === "menu" ? 1 : step === "back" ? 2 : 3,
        memberId: me?.id ?? null,
        sessionEnded: ended,
      });
      setStep(nextStep);
      setSessionId(ended ? "" : activeSessionId);
      setUssdMsg(response);
      setUssd("");
      await refresh();
    } catch (error) {
      setMsg(error instanceof Error ? error.message : "Unable to save the USSD session.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3">
      <label className="block text-sm">
        <span className="text-slate-600">Member this simulated session acts for</span>
        <select
          className={`${inp} mt-1`}
          value={me?.id ?? ""}
          onChange={(event) => {
            setMemberId(event.target.value);
            setStep("dial");
            setSessionId("");
            setUssdMsg(`Dial ${USSD_CODE} to start. USSD menu has 3 levels or fewer.`);
          }}
        >
          {db.members.map((member) => (
            <option key={member.id} value={member.id}>
              {member.id} — {member.name}
            </option>
          ))}
        </select>
      </label>

      <div className="min-h-32 whitespace-pre-wrap rounded-lg bg-gray-900 p-4 font-mono text-sm text-green-300">
        {ussdMsg}
      </div>

      <div className="flex gap-2">
        <input
          className={inp}
          value={ussd}
          onChange={(event) => setUssd(event.target.value)}
          placeholder={`Type ${USSD_CODE} or a menu choice`}
          onKeyDown={(event) => {
            if (event.key === "Enter") void send();
          }}
        />
        <button
          type="button"
          onClick={() => void send()}
          disabled={saving}
          className="rounded bg-blue-900 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
        >
          {saving ? "Saving..." : "Send"}
        </button>
      </div>

      <p className="text-xs text-slate-500">
        Preview USSD menus here. This does not send live requests or change account balances.
        Menu (3 levels or fewer): Level 1 menu → Level 2 choice → Level 3 amount.
      </p>
      {msg && <p role="status" className="rounded border border-slate-300 bg-slate-50 px-3 py-2 text-sm">{msg}</p>}

      <h4 className="pt-2 font-semibold text-slate-900">USSD session log</h4>
      {db.ussdSessions.slice(0, 10).map((session, index) => (
        <p key={`${session}-${index}`} className="text-xs text-slate-600">
          {session}
        </p>
      ))}
      {db.ussdSessions.length === 0 && <p className="text-xs text-slate-500">No USSD sessions yet.</p>}
    </div>
  );
}
