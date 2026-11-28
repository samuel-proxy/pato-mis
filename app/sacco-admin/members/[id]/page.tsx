"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import Card from "@/components/ui/Card";
import { getRegisteredMember, type RegisteredMember } from "@/services/saccoAdminService";
import type { Role } from "@/types/user";

const ROLES: Role[] = ["sacco_admin", "sysadmin"];

/** Membership file (FR08): database-backed member profile. */
export default function SaccoAdminMemberDetailPage() {
  const { user, ready } = useAuth(ROLES);
  const params = useParams<{ id: string }>();
  const [member, setMember] = useState<RegisteredMember | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!user || !params.id) return;
    let active = true;
    void getRegisteredMember(params.id)
      .then((row) => {
        if (active) setMember(row);
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Unable to load member.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [params.id, user]);

  if (!ready || !user || loading) return <p className="text-sm text-slate-500">Loading...</p>;
  if (error) return <p role="alert" className="text-sm text-red-700">{error}</p>;
  if (!member) return <p className="text-sm text-slate-500">Member not found.</p>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Membership file — {member.name} ({member.membershipNo})
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Member details loaded from the Supabase database.
        </p>
      </div>

      <Card>
        <dl className="grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-slate-500">National ID</dt>
            <dd className="font-medium text-slate-900">
              {member.nationalId} {member.idVerified ? "(verified)" : "(not verified)"}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Phone</dt>
            <dd className="font-medium text-slate-900">{member.phone}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Email</dt>
            <dd className="font-medium text-slate-900">{member.email || "Not provided"}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Joined</dt>
            <dd className="font-medium text-slate-900">{member.joinedOn}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Status</dt>
            <dd className="font-medium text-slate-900">{member.status}</dd>
          </div>
        </dl>
      </Card>

      <p className="text-sm text-slate-500">
        Loan and transaction history on this screen has not yet been connected to Supabase.
      </p>
    </div>
  );
}
