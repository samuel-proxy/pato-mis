"use client";

import { useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import Card from "@/components/ui/Card";
import TransactionsTable from "@/components/tables/TransactionsTable";
import { fmtKES } from "@/lib/store";
import { simulateDarajaPayment } from "@/services/appDataService";
import type { Role } from "@/types/user";

const ROLES: Role[] = ["member"];
const inp =
  "w-full border border-slate-400 rounded px-3 py-2 text-sm bg-white text-black outline-none focus:border-blue-900";

/** Savings and contributions. */
export default function SavingsPage() {
  const { db, user, ready, msg, setMsg, refresh } = useAuth(ROLES);
  const [amount, setAmount] = useState("");
  const [paying, setPaying] = useState(false);
  const simulationEnabled =
    process.env.NODE_ENV === "development" &&
    process.env.NEXT_PUBLIC_DARAJA_SIMULATION_ENABLED === "true";

  if (!ready || !db || !user) return <p className="text-sm text-slate-500">Loading...</p>;
  const me = db.members.find((m) => m.id === user.memberId);
  if (!me) return <p className="text-sm text-slate-500">No member record found for this account.</p>;
  const myContributions = db.txns.filter(
    (t) => t.memberId === me.id && t.type === "Contribution"
  );

  async function postContribution() {
    if (!simulationEnabled) {
      setMsg("M-Pesa payments are not available yet. No payment was made.");
      return;
    }
    setPaying(true);
    setMsg("Waiting for simulated Daraja STK Push payment...");
    try {
      const receiptNo = await simulateDarajaPayment({
        amountKes: Number(amount) || 0,
        reference: `SIM-${crypto.randomUUID()}`,
        kind: "contribution",
      });
      await refresh();
      setMsg(`Payment Successful (SIMULATED). Receipt ${receiptNo}. No real M-Pesa payment was made.`);
      setAmount("");
    } catch (error) {
      setMsg(error instanceof Error ? error.message : "The simulated payment could not be completed.");
    } finally {
      setPaying(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">My Savings</h1>
        <p className="mt-1 text-sm text-slate-500">
          Deposits {fmtKES(me.depositsCents)} • Savings {fmtKES(me.savingsCents)} • Contributions
          increase your deposits and your loan eligibility.
        </p>
      </div>

      {msg && (
        <p className="rounded border border-slate-300 bg-slate-50 px-3 py-2 text-sm">{msg}</p>
      )}

      <Card>
        <h3 className="mb-2 font-bold text-slate-900">M-Pesa contribution</h3>
        <p className="mb-3 text-sm text-slate-600">
          Minimum monthly contribution: {fmtKES(db.settings.minContributionCents)}.
        </p>
        <p className="mb-3 text-sm text-amber-800">
          Real M-Pesa payments are not available. Payment simulation is{" "}
          {simulationEnabled
            ? "available for testing only. It must only be used with separate test data and does not charge real M-Pesa."
            : "currently disabled. It may only be enabled in local development with separate test data, never live SACCO records."}
        </p>
        <div className="flex flex-wrap items-end gap-2">
          <label className="block text-sm">
            <span className="text-slate-600">Amount (KES)</span>
            <input
              className={`${inp} mt-1`}
              type="number"
              min={db.settings.minContributionCents / 100}
              step="1"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </label>
          <button
            type="button"
            onClick={() => void postContribution()}
            disabled={paying || !simulationEnabled}
            className="rounded bg-blue-900 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
          >
            {paying
              ? "Waiting for payment..."
              : simulationEnabled
                ? "Simulate payment"
                : "Simulation unavailable"}
          </button>
        </div>
      </Card>

      <Card>
        <h3 className="mb-3 font-bold text-slate-900">My Contributions</h3>
        <TransactionsTable txns={myContributions} />
      </Card>
    </div>
  );
}
