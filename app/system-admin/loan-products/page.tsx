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

const ROLES: Role[] = ["sysadmin"];
const inp =
  "w-full border border-slate-400 rounded px-3 py-2 text-sm bg-white text-black outline-none focus:border-blue-900";

/** Loan product settings (FR19), shared with the SACCO Admin product data. */
export default function SysAdminLoanProductsPage() {
  const { user, ready } = useAuth(ROLES);
  const [products, setProducts] = useState<AdminLoanProduct[]>([]);
  const [loading, setLoading] = useState(true);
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
        if (active) setLoading(false);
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
            These are the same Supabase loan products used by the SACCO Admin area.
          </p>
        </div>
        <Link
          href="/system-admin/loan-products/create"
          className="rounded bg-blue-900 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800"
        >
          New Product
        </Link>
      </div>

      {message && (
        <p role="status" className="rounded border border-slate-300 bg-slate-50 px-3 py-2 text-sm">{message}</p>
      )}

      <Card>
        {loading ? (
          <p className="text-sm text-slate-500">Loading products...</p>
        ) : products.length === 0 ? (
          <p className="text-sm text-slate-500">No active loan products found.</p>
        ) : products.map((product) => (
          <div key={product.id} className="grid gap-3 border-t border-slate-200 py-3 md:grid-cols-4 md:items-end">
            <p className="font-semibold text-slate-900">{product.name}</p>
            <label className="block text-sm">
              <span className="text-slate-600">Interest % p.a.</span>
              <input
                className={`${inp} mt-1`}
                type="number"
                min="0"
                step="0.01"
                value={product.ratePa}
                onChange={(event) => setProducts((current) => current.map((item) =>
                  item.id === product.id ? { ...item, ratePa: Number(event.target.value) } : item
                ))}
              />
            </label>
            <label className="block text-sm">
              <span className="text-slate-600">Max months</span>
              <input
                className={`${inp} mt-1`}
                type="number"
                min="1"
                max="120"
                value={product.maxMonths}
                onChange={(event) => setProducts((current) => current.map((item) =>
                  item.id === product.id ? { ...item, maxMonths: Number(event.target.value) } : item
                ))}
              />
            </label>
            <label className="block text-sm">
              <span className="text-slate-600">Ceiling (KES)</span>
              <input
                className={`${inp} mt-1`}
                type="number"
                min="0.01"
                step="0.01"
                value={fromCents(product.ceilingCents)}
                onChange={(event) => setProducts((current) => current.map((item) =>
                  item.id === product.id
                    ? { ...item, ceilingCents: toCents(Number(event.target.value) || 0) }
                    : item
                ))}
              />
            </label>
          </div>
        ))}
        <button
          type="button"
          onClick={() => void save()}
          disabled={loading || saving || products.length === 0}
          className="mt-3 rounded bg-blue-900 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
        >
          {saving ? "Saving..." : "Save product settings"}
        </button>
      </Card>
    </div>
  );
}
