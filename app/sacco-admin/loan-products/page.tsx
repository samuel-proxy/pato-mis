"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/hooks/useAuth";
import Card from "@/components/ui/Card";
import { fromCents, toCents } from "@/lib/store";
import {
  listLoanProducts,
  saveLoanProducts,
  type AdminLoanProduct,
} from "@/services/saccoAdminService";
import type { Role } from "@/types/user";

const ROLES: Role[] = ["sacco_admin", "sysadmin"];
const inp =
  "w-full border border-slate-400 rounded px-3 py-2 text-sm bg-white text-black outline-none focus:border-blue-900";

/** Loan product settings (FR19). */
export default function LoanProductsPage() {
  const { user, ready } = useAuth(ROLES);
  const [products, setProducts] = useState<AdminLoanProduct[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!user) return;
    let active = true;
    void listLoanProducts()
      .then((rows) => {
        if (active) setProducts(rows);
      })
      .catch((error: unknown) => {
        if (active) setMessage(error instanceof Error ? error.message : "Unable to load loan products.");
      })
      .finally(() => {
        if (active) setLoadingProducts(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  if (!ready || !user) return <p className="text-sm text-slate-500">Loading...</p>;
  const actorId = user.id;

  async function save() {
    setSaving(true);
    setMessage("");
    try {
      await saveLoanProducts(products, actorId);
      setMessage("Loan product settings saved.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to save loan product settings.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Loan Products</h1>
          <p className="mt-1 text-sm text-slate-500">
            Interest rate, maximum term and ceiling for each loan product.
          </p>
        </div>
        <Link
          href="/sacco-admin/loan-products/create"
          className="rounded bg-blue-900 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800"
        >
          New Product
        </Link>
      </div>

      {message && (
        <p role="status" className="rounded border border-slate-300 bg-slate-50 px-3 py-2 text-sm">{message}</p>
      )}

      <Card>
        {loadingProducts ? (
          <p className="text-sm text-slate-500">Loading products...</p>
        ) : products.length === 0 ? (
          <p className="text-sm text-slate-500">No active loan products found.</p>
        ) : products.map((p) => (
          <div key={p.id} className="grid gap-3 border-t border-slate-200 py-3 md:grid-cols-4 md:items-end">
            <p className="font-semibold text-slate-900">{p.name}</p>
            <label className="block text-sm">
              <span className="text-slate-600">Interest % p.a.</span>
              <input
                className={`${inp} mt-1`}
                type="number"
                min="0"
                step="0.01"
                value={p.ratePa}
                onChange={(e) =>
                  setProducts((prev) =>
                    prev.map((x) => (x.id === p.id ? { ...x, ratePa: Number(e.target.value) } : x))
                  )
                }
              />
            </label>
            <label className="block text-sm">
              <span className="text-slate-600">Max months</span>
              <input
                className={`${inp} mt-1`}
                type="number"
                min="1"
                max="120"
                value={p.maxMonths}
                onChange={(e) =>
                  setProducts((prev) =>
                    prev.map((x) => (x.id === p.id ? { ...x, maxMonths: Number(e.target.value) } : x))
                  )
                }
              />
            </label>
            <label className="block text-sm">
              <span className="text-slate-600">Ceiling (KES)</span>
              <input
                className={`${inp} mt-1`}
                type="number"
                min="0.01"
                step="0.01"
                value={fromCents(p.ceilingCents)}
                onChange={(e) =>
                  setProducts((prev) =>
                    prev.map((x) =>
                      x.id === p.id ? { ...x, ceilingCents: toCents(Number(e.target.value) || 0) } : x
                    )
                  )
                }
              />
            </label>
          </div>
        ))}
        <button
          type="button"
          onClick={save}
          disabled={loadingProducts || saving || products.length === 0}
          className="mt-3 rounded bg-blue-900 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
        >
          {saving ? "Saving..." : "Save product settings"}
        </button>
      </Card>
    </div>
  );
}
