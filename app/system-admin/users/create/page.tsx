"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import Card from "@/components/ui/Card";
import { ROLE_LABEL } from "@/lib/constants";
import { inviteStaffUser } from "@/services/systemAdminService";
import type { Role } from "@/types/user";

const ROLES: Role[] = ["sysadmin"];
const INVITABLE_ROLES: Exclude<Role, "member">[] = ["officer", "sacco_admin", "sysadmin"];
const inp =
  "w-full border border-slate-400 rounded px-3 py-2 text-sm bg-white text-black outline-none focus:border-blue-900";

/** Invite a staff user. The recipient chooses their own password. */
export default function CreateUserPage() {
  const { user, ready } = useAuth(ROLES);
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState<Exclude<Role, "member">>("officer");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  if (!ready || !user) return <p className="text-sm text-slate-500">Loading...</p>;

  async function invite() {
    setSaving(true);
    setError("");
    try {
      await inviteStaffUser({ email, fullName, phone, role });
      router.push("/system-admin/users");
    } catch (inviteError) {
      setError(inviteError instanceof Error ? inviteError.message : "Unable to send the invitation.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Invite Staff User</h1>
        <p className="mt-1 text-sm text-slate-500">
          The invitee receives an email and chooses their own password. Administrators never create
          or share another person&apos;s password.
        </p>
      </div>

      {error && (
        <p role="alert" className="rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      )}

      <Card>
        <div className="grid gap-3 md:grid-cols-2">
          <label className="block text-sm">
            <span className="text-slate-600">Email</span>
            <input
              className={`${inp} mt-1`}
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </label>
          <label className="block text-sm">
            <span className="text-slate-600">Full name</span>
            <input
              className={`${inp} mt-1`}
              autoComplete="name"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              required
            />
          </label>
          <label className="block text-sm">
            <span className="text-slate-600">Phone (optional)</span>
            <input
              className={`${inp} mt-1`}
              type="tel"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="0712345678 or +254712345678"
            />
          </label>
          <label className="block text-sm">
            <span className="text-slate-600">Role</span>
            <select
              className={`${inp} mt-1`}
              value={role}
              onChange={(event) => setRole(event.target.value as Exclude<Role, "member">)}
            >
              {INVITABLE_ROLES.map((option) => (
                <option key={option} value={option}>{ROLE_LABEL[option]}</option>
              ))}
            </select>
          </label>
        </div>
        <button
          type="button"
          onClick={() => void invite()}
          disabled={saving}
          className="mt-4 rounded bg-blue-900 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
        >
          {saving ? "Sending invitation..." : "Send invitation"}
        </button>
      </Card>
    </div>
  );
}
