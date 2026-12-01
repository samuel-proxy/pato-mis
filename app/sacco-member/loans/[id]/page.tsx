"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import { useLoans } from "@/hooks/useLoans";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import LoanSchedule from "@/components/LoanSchedule";
import { fmtKES } from "@/lib/store";
import { statusVariant } from "@/lib/utils";
import type { Role } from "@/types/user";

const ROLES: Role[] = ["member"];
const inp =
  "w-full border border-slate-400 rounded px-3 py-2 text-sm bg-white text-black outline-none focus:border-blue-900";

/** Loan details, repayment schedule and repayment action. */
export default function MemberLoanDetailPage() {
  const { db, user, ready, msg } = useAuth(ROLES);
  const { repay } = useLoans();
  const params = useParams();
  const [repayAmt, setRepayAmt] = useState("");
  const simulationEnabled =
    process.env.NODE_ENV === "development" &&
    process.env.NEXT_PUBLIC_DARAJA_SIMULATION_ENABLED === "true";

  if (!ready || !db || !user) return <p className="text-sm text-slate-500">Loading...</p>;
  const loan = db.loans.find((l) => l.id === params.id && l.memberId === user.memberId);
  if (!loan) return <p className="text-sm text-slate-500">Loan not found.</p>;
  const loanId = loan.id;

  const product = db.products.find((p) => p.id === loan.productId);

  async function doRepay() {
    const ok = await repay(loanId, Number(repayAmt) || 0);
    if (ok) setRepayAmt("");
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Loan {loan.id}</h1>
        <p className="mt-1 text-sm text-slate-500">
          {product?.name} • {loan.purpose}
        </p>
      </div>

      {msg && (
        <p className="rounded border border-slate-300 bg-slate-50 px-3 py-2 text-sm">{msg}</p>
      )}

      <Card>
        <div className="grid gap-2 text-sm sm:grid-cols-2">
          <p>Amount: <b>{fmtKES(loan.amountCents)}</b></p>
          <p>Monthly repayment: <b>{fmtKES(loan.monthlyCents)}</b></p>
          <p>Term: <b>{loan.termMonths} months</b> at <b>{loan.ratePa}% p.a.</b></p>
          <p>Repaid: <b>{fmtKES(loan.repaidCents)}</b></p>
          <p>Outstanding: <b>{fmtKES(loan.outstandingCents ?? loan.amountCents - loan.repaidCents)}</b></p>
          <p>
            Status: <Badge variant={statusVariant(loan.status)}>{loan.status}</Badge>
          </p>
          <p>Total interest: <b>{fmtKES(loan.totalInterestCents)}</b></p>
          <p>Applied: <b>{new Date(loan.appliedAt).toLocaleDateString("en-KE")}</b></p>
          {loan.decidedBy && <p>Decided by: <b>{loan.decidedBy}</b></p>}
          {loan.decisionNote && <p>Decision note: <b>{loan.decisionNote}</b></p>}
          {loan.disbursedAt && <p>Disbursed: <b>{new Date(loan.disbursedAt).toLocaleDateString("en-KE")}</b></p>}
        </div>
      </Card>

      {loan.status === "Disbursed" && (
        <Card>
          <h3 className="mb-3 font-bold text-slate-900">Simulated M-Pesa Repayment</h3>
          <p className="mb-3 text-sm text-amber-800">
            Real M-Pesa repayments are not available. Payment simulation is{" "}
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
                value={repayAmt}
                onChange={(e) => setRepayAmt(e.target.value)}
              />
            </label>
            <button
              type="button"
              onClick={() => void doRepay()}
              disabled={!simulationEnabled}
              className="rounded bg-blue-900 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
            >
              {simulationEnabled ? "Simulate payment" : "Simulation unavailable"}
            </button>
          </div>
        </Card>
      )}

      <Card>
        <h3 className="mb-3 font-bold text-slate-900">Repayment Schedule</h3>
        <LoanSchedule loan={loan} />
      </Card>
    </div>
  );
}
