"use client";

import { useAuth } from "@/hooks/useAuth";
import Card from "@/components/ui/Card";
import MemberForm from "@/components/forms/MemberForm";
import { registerMember } from "@/services/saccoAdminService";
import type { Role } from "@/types/user";

const ROLES: Role[] = ["sacco_admin", "sysadmin"];

/** Register a member (FR15, FR16, FR17, FR18). */
export default function RegisterMemberPage() {
  const { user, ready } = useAuth(ROLES);

  if (!ready || !user) return <p className="text-sm text-slate-500">Loading...</p>;

  const register = (input: Parameters<typeof registerMember>[0]) => registerMember(input);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Register a New Member</h1>
        <p className="mt-1 text-sm text-slate-500">
          The membership number is generated automatically. The member receives an email invitation
          and chooses their own password.
        </p>
      </div>

      <Card>
        <MemberForm onSubmit={register} />
      </Card>
    </div>
  );
}
