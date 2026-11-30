"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import Card from "@/components/ui/Card";
import { fmtKES } from "@/lib/store";
import {
  generateSystemReport,
  loadLatestSystemReport,
  type SystemReport,
} from "@/services/systemAdminService";
import type { Role } from "@/types/user";

const ROLES: Role[] = ["sysadmin"];

/** System report (FR24), generated and stored from live Supabase data. */
export default function ReportsPage() {
  const { user, ready } = useAuth(ROLES);
  const [report, setReport] = useState<SystemReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!user) return;
    let active = true;
    void loadLatestSystemReport()
      .then((latest) => {
        if (active) setReport(latest);
      })
      .catch((error: unknown) => {
        if (active) setMessage(error instanceof Error ? error.message : "Unable to load the latest report.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  if (!ready || !user) return <p className="text-sm text-slate-500">Loading...</p>;

  async function generate() {
    setGenerating(true);
    setMessage("");
    try {
      setReport(await generateSystemReport());
      setMessage("Report generated and saved to Supabase.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to generate the report.");
    } finally {
      setGenerating(false);
    }
  }

  const metrics = report?.result;
  const values = [
    { label: "Members", value: metrics?.members ?? "—" },
    { label: "Total deposits", value: metrics ? fmtKES(metrics.depositsCents) : "—" },
    { label: "Loans outstanding", value: metrics ? fmtKES(metrics.outstandingCents) : "—" },
    { label: "Repayments", value: metrics ? fmtKES(metrics.repaymentsCents) : "—" },
    { label: "Pending loans", value: metrics?.pendingLoans ?? "—" },
    { label: "Pending withdrawals", value: metrics?.pendingWithdrawals ?? "—" },
    { label: "Members in arrears", value: metrics?.membersInArrears ?? "—" },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Reports</h1>
        <p className="mt-1 text-sm text-slate-500">
          Generate and view SACCO-wide figures calculated from Supabase data.
        </p>
      </div>

      {message && (
        <p role="status" className="rounded border border-slate-300 bg-slate-50 px-3 py-2 text-sm">{message}</p>
      )}

      {report && (
        <p className="text-xs text-slate-500">
          Latest report generated {new Date(report.generatedAt).toLocaleString("en-KE")}.
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-4">
        {values.map((item) => (
          <div key={item.label} className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm font-medium text-slate-500">{item.label}</p>
            <h3 className="mt-2 text-2xl font-bold text-slate-900">{item.value}</h3>
          </div>
        ))}
      </div>

      {!loading && !report && (
        <p className="text-sm text-slate-500">No report has been generated yet.</p>
      )}

      <Card>
        <button
          type="button"
          onClick={() => void generate()}
          disabled={loading || generating}
          className="rounded bg-blue-900 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
        >
          {generating ? "Generating..." : "Generate system report"}
        </button>
      </Card>
    </div>
  );
}
