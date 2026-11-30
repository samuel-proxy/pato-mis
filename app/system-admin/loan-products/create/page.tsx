"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import Card from "@/components/ui/Card";
import {
  createLoanProduct,
  getGlobalDepositMultiplier,
} from "@/services/saccoAdminService";
import type { Role } from "@/types/user";

const ROLES: Role[] = ["sysadmin"];
const inp =
  "w-full border border-slate-400 rounded px-3 py-2 text-sm bg-white text-black outline-none focus:border-blue-900";

/** Create a Supabase loan product (FR19). */
export default function SysAdminCreateLoanProductPage() {
  const { user, ready } = useAuth(ROLES);
  const router = useRouter();
  const [name, setName] = useState("");
  const [ratePa, setRatePa] = useState("12");
  const [maxMonths, setMaxMonths] = useState("24");
  const [ceilingKes, setCeilingKes] = useState("500000");
  const [depositMultiplier, setDepositMultiplier] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!user) return;
    let active = true;
    void getGlobalDepositMultiplier()
      .then((multiplier) => {
        if (active) setDepositMultiplier(multiplier);
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Unable to load policy settings.");
      });
    return () => {
      active = false;
    };
  }, [user]);

  if (!ready || !user) return <p className="text-sm text-slate-500">Loading...</p>;
  const actorId = user.id;

  async function create() {
    if (depositMultiplier === null) return;
    setSaving(true);
    setError("");
    try {
      await createLoanProduct(
        {
          name,
          ratePa: Number(ratePa),
          depositMultiplier,
          maxMonths: Number(maxMonths),
          ceilingCents: Math.round(Number(ceilingKes) * 100),
        },
        actorId
      );
      router.push("/system-admin/loan-products");
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : "Unable to create loan product.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">New Loan Product</h1>
        <p className="mt-1 text-sm text-slate-500">Add a loan product members can apply for.</p>
      </div>

      {error && (
        <p role="alert" className="rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>
      )}
      {depositMultiplier !== null && (
        <p className="text-sm text-slate-600">Loan eligibility deposit multiplier: {depositMultiplier}x</p>
      )}

      <Card>
        <div className="grid gap-3 md:grid-cols-2">
          <label className="block text-sm">
            <span className="text-slate-600">Product name</span>
            <input
              className={`${inp} mt-1`}
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. Education Loan"
              required
            />
          </label>
          <label className="block text-sm">
            <span className="text-slate-600">Interest % p.a.</span>
            <input
              className={`${inp} mt-1`}
              type="number"
              min="0"
              step="0.01"
              value={ratePa}
              onChange={(event) => setRatePa(event.target.value)}
              required
            />
          </label>
          <label className="block text-sm">
            <span className="text-slate-600">Max months</span>
            <input
              className={`${inp} mt-1`}
              type="number"
              min="1"
              max="120"
              value={maxMonths}
              onChange={(event) => setMaxMonths(event.target.value)}
              required
            />
          </label>
          <label className="block text-sm">
            <span className="text-slate-600">Ceiling (KES)</span>
            <input
              className={`${inp} mt-1`}
              type="number"
              min="0.01"
              step="0.01"
              value={ceilingKes}
              onChange={(event) => setCeilingKes(event.target.value)}
              required
            />
          </label>
        </div>
        <button
          type="button"
          onClick={() => void create()}
          disabled={saving || depositMultiplier === null}
          className="mt-4 rounded bg-blue-900 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
        >
          {saving ? "Saving..." : "Create product"}
        </button>
      </Card>
    </div>
  );
}
