"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import { ROLE_LABEL } from "@/lib/constants";
import { listSystemUsers, updateSystemUser, type SystemUser } from "@/services/systemAdminService";
import type { Role } from "@/types/user";

const ROLES: Role[] = ["sysadmin"];
const USER_ROLES: Role[] = ["member", "officer", "sacco_admin", "sysadmin"];

/** User detail: live profile, role and activation state. */
export default function UserDetailPage() {
  const { user, ready } = useAuth(ROLES);
  const params = useParams<{ id: string }>();
  const [account, setAccount] = useState<SystemUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!user || typeof params.id !== "string") return;
    let active = true;
    void listSystemUsers()
      .then((users) => {
        if (active) setAccount(users.find((candidate) => candidate.id === params.id) ?? null);
      })
      .catch((error: unknown) => {
        if (active) setMessage(error instanceof Error ? error.message : "Unable to load user.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user, params.id]);

  if (!ready || !user) return <p className="text-sm text-slate-500">Loading...</p>;
  if (loading) return <p className="text-sm text-slate-500">Loading user...</p>;
  if (!account) return <p className="text-sm text-slate-500">User not found.</p>;

  const currentAccount = account;
  const isCurrentUser = currentAccount.id === user.id;

  async function updateAccess(role: Role, active: boolean) {
    setSaving(true);
    setMessage("");
    try {
      await updateSystemUser(currentAccount.id, role, active);
      setAccount({ ...currentAccount, role, active });
      setMessage("User access updated.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to update user access.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">User — {currentAccount.fullName}</h1>
        <p className="mt-1 text-sm text-slate-500">
          {currentAccount.email || "Email not recorded"} · Added {new Date(currentAccount.createdAt).toLocaleDateString("en-KE")}
        </p>
      </div>

      {message && (
        <p role="status" className="rounded border border-slate-300 bg-slate-50 px-3 py-2 text-sm">{message}</p>
      )}

      <Card>
        <div className="grid gap-3 text-sm sm:grid-cols-2">
          <p>Email: <b>{currentAccount.email || "Not recorded"}</b></p>
          <p>Name: <b>{currentAccount.fullName}</b></p>
          <p>Phone: <b>{currentAccount.phone || "Not recorded"}</b></p>
          <p>Role: <b>{ROLE_LABEL[currentAccount.role]}</b></p>
          <p>
            Status:{" "}
            <Badge variant={currentAccount.active ? "success" : "danger"}>
              {currentAccount.active ? "Active" : "Deactivated"}
            </Badge>
          </p>
        </div>
      </Card>

      <Card>
        <h3 className="mb-3 font-bold text-slate-900">Manage Access</h3>
        <div className="flex flex-wrap items-end gap-2">
          <label className="block text-sm">
            <span className="text-slate-600">Role</span>
            <select
              className="mt-1 rounded border border-slate-400 px-3 py-2 text-sm"
              value={currentAccount.role}
              disabled={isCurrentUser || saving}
              onChange={(event) => void updateAccess(event.target.value as Role, currentAccount.active)}
            >
              {USER_ROLES.map((role) => (
                <option key={role} value={role}>{ROLE_LABEL[role]}</option>
              ))}
            </select>
          </label>
          <button
            type="button"
            disabled={isCurrentUser || saving}
            onClick={() => void updateAccess(currentAccount.role, !currentAccount.active)}
            className="rounded border border-red-600 px-4 py-2 text-sm text-red-700 hover:bg-red-50 disabled:opacity-50"
          >
            {currentAccount.active ? "Deactivate account" : "Reactivate account"}
          </button>
        </div>
        <p className="mt-2 text-xs text-slate-500">
          At least one active system administrator must remain. You cannot deactivate or change your own role.
        </p>
      </Card>
    </div>
  );
}
