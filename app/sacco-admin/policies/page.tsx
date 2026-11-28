"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import Card from "@/components/ui/Card";
import { fromCents, toCents } from "@/lib/store";
import { loadAdminPolicy, saveAdminPolicy, type AdminPolicy } from "@/services/saccoAdminService";
import type { Role } from "@/types/user";

const ROLES: Role[] = ["sacco_admin", "sysadmin"];
const inp =
  "w-full border border-slate-400 rounded px-3 py-2 text-sm bg-white text-black outline-none focus:border-blue-900";

/** Contribution policy (FR20) and the credit rules it drives. */
export default function PoliciesPage() {
  const { user, ready } = useAuth(ROLES);
  const [monthlyContribution, setMonthlyContribution] = useState("1000");
  const [multiplier, setMultiplier] = useState("3");
  const [withdrawalPct, setWithdrawalPct] = useState("50");
  const [withdrawalCap, setWithdrawalCap] = useState("50000");
  const [policy, setPolicy] = useState<AdminPolicy | null>(null);
  const [loadingPolicy, setLoadingPolicy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!user) return;
    let active = true;
    void loadAdminPolicy()
      .then((loaded) => {
        if (!active) return;
        setPolicy(loaded);
        setMonthlyContribution(String(fromCents(loaded.monthlyContributionCents)));
        setMultiplier(String(loaded.depositMultiplier));
        setWithdrawalPct(String(loaded.withdrawalLimitPct));
        setWithdrawalCap(String(fromCents(loaded.withdrawalCapCents)));
      })
      .catch((error: unknown) => {
        if (active) setMessage(error instanceof Error ? error.message : "Unable to load policy settings.");
      })
      .finally(() => {
        if (active) setLoadingPolicy(false);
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
      const updated: AdminPolicy = {
        monthlyContributionCents: toCents(Number(monthlyContribution)),
        depositMultiplier: Number(multiplier),
        withdrawalLimitPct: Number(withdrawalPct),
        withdrawalCapCents: toCents(Number(withdrawalCap)),
      };
      await saveAdminPolicy(updated);
      setPolicy(updated);
      setMessage("Contribution and withdrawal policy saved.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to save policy settings.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Policies</h1>
        <p className="mt-1 text-sm text-slate-500">
          Contribution policy and the credit rules it drives (FR20, FR03, FR06).
        </p>
      </div>

      {message && (
        <p
          role={policy ? "status" : "alert"}
          className="rounded border border-slate-300 bg-slate-50 px-3 py-2 text-sm"
        >
          {message}
        </p>
      )}

      <Card>
        <h3 className="mb-3 font-bold text-slate-900">Contribution Policy</h3>
        {loadingPolicy ? (
          <p className="text-sm text-slate-500">Loading policy...</p>
        ) : !policy ? (
          <p className="text-sm text-slate-600">
            Policy settings are unavailable. Review the error above and confirm the Dashboard setup SQL
            has been applied.
          </p>
        ) : (
          <>
            <div className="grid gap-3 md:grid-cols-2">
              <label className="block text-sm">
                <span className="text-slate-600">Minimum monthly contribution (KES)</span>
                <input
                  className={`${inp} mt-1`}
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={monthlyContribution}
                  onChange={(e) => setMonthlyContribution(e.target.value)}
                />
              </label>
              <label className="block text-sm">
                <span className="text-slate-600">Deposit multiplier for loans (x)</span>
                <input
                  className={`${inp} mt-1`}
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={multiplier}
                  onChange={(e) => setMultiplier(e.target.value)}
                />
              </label>
              <label className="block text-sm">
                <span className="text-slate-600">Withdrawal limit (% of savings)</span>
                <input
                  className={`${inp} mt-1`}
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  value={withdrawalPct}
                  onChange={(e) => setWithdrawalPct(e.target.value)}
                />
              </label>
              <label className="block text-sm">
                <span className="text-slate-600">Withdrawal cap (KES)</span>
                <input
                  className={`${inp} mt-1`}
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={withdrawalCap}
                  onChange={(e) => setWithdrawalCap(e.target.value)}
                />
              </label>
            </div>
            <button
              type="button"
              onClick={save}
              disabled={saving || !policy}
              className="mt-4 rounded bg-blue-900 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save policy"}
            </button>
          </>
        )}
      </Card>

      {policy && (
        <Card>
          <h3 className="mb-3 font-bold text-slate-900">Credit Rules in Force</h3>
          <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
            <li>
              Loan eligibility: deposits x {policy.depositMultiplier} minus outstanding loans,
              capped at the loan product ceiling.
            </li>
            <li>No new loan while a member is in arrears.</li>
            <li>Eligibility is re-checked by the credit officer at approval.</li>
            <li>
              Withdrawal limit: {policy.withdrawalLimitPct}% of savings, capped at{" "}
              {fromCents(policy.withdrawalCapCents).toLocaleString("en-KE")} KES.
            </li>
            <li>Repayments use a reducing-balance schedule.</li>
          </ul>
        </Card>
      )}
    </div>
  );
}
