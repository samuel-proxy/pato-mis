"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import Card from "@/components/ui/Card";
import Table, { TableHead, TableRow, TableCell } from "@/components/ui/Table";
import { ROLE_PERMISSIONS } from "@/lib/permissions";
import { ROLE_LABEL } from "@/lib/constants";
import { loadRoleCounts } from "@/services/systemAdminService";
import type { Role } from "@/types/user";

const ROLES: Role[] = ["sysadmin"];

/** Roles and permissions; account totals come from Supabase profiles. */
export default function RolesPage() {
  const { user, ready } = useAuth(ROLES);
  const [counts, setCounts] = useState<Record<Role, number> | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!user) return;
    let active = true;
    void loadRoleCounts()
      .then((result) => {
        if (active) setCounts(result);
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Unable to load role counts.");
      });
    return () => {
      active = false;
    };
  }, [user]);

  if (!ready || !user) return <p className="text-sm text-slate-500">Loading...</p>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Roles</h1>
        <p className="mt-1 text-sm text-slate-500">
          Manage user roles and permissions. Roles are assigned on the Users page.
        </p>
      </div>

      {error && (
        <p role="alert" className="rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>
      )}

      <Card>
        <Table>
          <TableHead>
            <TableRow>
              <TableCell>Role</TableCell>
              <TableCell>Description</TableCell>
              <TableCell>Permissions</TableCell>
              <TableCell>Users</TableCell>
            </TableRow>
          </TableHead>
          <tbody>
            {ROLE_PERMISSIONS.map((item) => (
              <TableRow key={item.role}>
                <TableCell className="font-medium text-slate-800">{ROLE_LABEL[item.role]}</TableCell>
                <TableCell className="text-slate-600">{item.description}</TableCell>
                <TableCell className="text-slate-600">{item.actions.join("; ")}</TableCell>
                <TableCell className="text-slate-600">{counts?.[item.role] ?? "—"}</TableCell>
              </TableRow>
            ))}
          </tbody>
        </Table>
      </Card>
    </div>
  );
}
