"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/hooks/useAuth";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import Table, { TableHead, TableRow, TableCell } from "@/components/ui/Table";
import { ROLE_LABEL } from "@/lib/constants";
import {
  listSystemUsers,
  resendSystemUserInvitation,
  updateSystemUser,
  type SystemUser,
} from "@/services/systemAdminService";
import type { Role } from "@/types/user";

const ROLES: Role[] = ["sysadmin"];
const USER_ROLES: Role[] = ["member", "officer", "sacco_admin", "sysadmin"];

/** Users (FR21, FR22, FR23): live profiles, role changes and activation. */
export default function UsersPage() {
  const { user, ready } = useAuth(ROLES);
  const [users, setUsers] = useState<SystemUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [messageIsError, setMessageIsError] = useState(false);
  const [resendingUserId, setResendingUserId] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!user) return;
    let active = true;
    void listSystemUsers()
      .then((rows) => {
        if (active) setUsers(rows);
      })
      .catch((error: unknown) => {
        if (active) {
          setMessage(error instanceof Error ? error.message : "Unable to load users.");
          setMessageIsError(true);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user, reloadKey]);

  if (!ready || !user) return <p className="text-sm text-slate-500">Loading...</p>;

  async function changeAccess(target: SystemUser, role: Role, active: boolean) {
    setMessage("");
    setMessageIsError(false);
    try {
      await updateSystemUser(target.id, role, active);
      setMessage(`Access updated for ${target.email || target.fullName}.`);
      setReloadKey((key) => key + 1);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to update user access.");
      setMessageIsError(true);
    }
  }

  async function resendInvitation(target: SystemUser) {
    setMessage("");
    setMessageIsError(false);
    setResendingUserId(target.id);
    try {
      setMessage(await resendSystemUserInvitation(target.id));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to resend the invitation.");
      setMessageIsError(true);
    } finally {
      setResendingUserId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Users</h1>
          <p className="mt-1 text-sm text-slate-500">
            {users.length} Supabase account(s). Only the system administrator manages roles and access.
          </p>
        </div>
        <Link
          href="/system-admin/users/create"
          className="rounded bg-blue-900 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800"
        >
          Invite Staff User
        </Link>
      </div>

      {message && (
        <p
          role={messageIsError ? "alert" : "status"}
          className={`rounded border px-3 py-2 text-sm ${
            messageIsError
              ? "border-red-300 bg-red-50 text-red-800"
              : "border-slate-300 bg-slate-50"
          }`}
        >
          {message}
        </p>
      )}

      <Card>
        <Table>
          <TableHead>
            <TableRow>
              <TableCell>Email</TableCell>
              <TableCell>Name</TableCell>
              <TableCell>Role</TableCell>
              <TableCell>Status</TableCell>
              <TableCell>Access</TableCell>
              <TableCell>Invitation</TableCell>
            </TableRow>
          </TableHead>
          <tbody>
            {users.map((account) => {
              const isCurrentUser = account.id === user.id;
              return (
                <TableRow key={account.id}>
                  <TableCell className="font-medium text-slate-800">
                    <Link href={`/system-admin/users/${account.id}`} className="hover:underline">
                      {account.email || "Email not recorded"}
                    </Link>
                  </TableCell>
                  <TableCell className="text-slate-700">{account.fullName}</TableCell>
                  <TableCell>
                    <select
                      className="rounded border px-2 py-1 text-sm"
                      value={account.role}
                      disabled={isCurrentUser}
                      aria-label={`Role for ${account.email || account.fullName}`}
                      onChange={(event) => void changeAccess(
                        account,
                        event.target.value as Role,
                        account.active
                      )}
                    >
                      {USER_ROLES.map((role) => (
                        <option key={role} value={role}>{ROLE_LABEL[role]}</option>
                      ))}
                    </select>
                  </TableCell>
                  <TableCell>
                    <Badge variant={account.active ? "success" : "danger"}>
                      {account.active ? "Active" : "Deactivated"}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <button
                      type="button"
                      disabled={isCurrentUser}
                      onClick={() => void changeAccess(account, account.role, !account.active)}
                      className="rounded border border-red-600 px-3 py-1 text-sm text-red-700 hover:bg-red-50 disabled:opacity-50"
                    >
                      {account.active ? "Deactivate" : "Reactivate"}
                    </button>
                  </TableCell>
                  <TableCell>
                    {account.invitationPending ? (
                      <button
                        type="button"
                        disabled={resendingUserId !== null || !account.email}
                        onClick={() => void resendInvitation(account)}
                        className="rounded border border-blue-900 px-3 py-1 text-sm text-blue-900 hover:bg-blue-50 disabled:opacity-50"
                      >
                        {resendingUserId === account.id ? "Sending..." : "Resend invite"}
                      </button>
                    ) : (
                      <span className="text-sm text-slate-400">—</span>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </tbody>
        </Table>
        {loading && <p className="mt-3 text-sm text-slate-500">Loading users...</p>}
        {!loading && users.length === 0 && <p className="mt-3 text-sm text-slate-500">No user profiles found.</p>}
      </Card>
    </div>
  );
}
