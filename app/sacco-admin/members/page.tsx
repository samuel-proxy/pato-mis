"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/hooks/useAuth";
import Card from "@/components/ui/Card";
import Table, { TableCell, TableHead, TableRow } from "@/components/ui/Table";
import { listRegisteredMembers, type RegisteredMember } from "@/services/saccoAdminService";
import type { Role } from "@/types/user";

const ROLES: Role[] = ["sacco_admin", "sysadmin"];
const inp =
  "w-full border border-slate-400 rounded px-3 py-2 text-sm bg-white text-black outline-none focus:border-blue-900";

/** Members (FR08): search database member records and open membership files. */
export default function SaccoAdminMembersPage() {
  const { user, ready } = useAuth(ROLES);
  const [members, setMembers] = useState<RegisteredMember[]>([]);
  const [query, setQuery] = useState("");
  const [loadingMembers, setLoadingMembers] = useState(true);
  const [error, setError] = useState("");
  const router = useRouter();

  useEffect(() => {
    if (!user) return;
    let active = true;
    void listRegisteredMembers()
      .then((rows) => {
        if (active) setMembers(rows);
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Unable to load members.");
      })
      .finally(() => {
        if (active) setLoadingMembers(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  if (!ready || !user) return <p className="text-sm text-slate-500">Loading...</p>;

  const normalizedQuery = query.trim().toLowerCase();
  const filteredMembers = members.filter((member) =>
    [member.membershipNo, member.name, member.phone, member.nationalId]
      .some((value) => value.toLowerCase().includes(normalizedQuery))
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Members</h1>
          <p className="mt-1 text-sm text-slate-500">{members.length} member(s) on record.</p>
        </div>
        <Link
          href="/sacco-admin/members/register"
          className="rounded bg-blue-900 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800"
        >
          Register Member
        </Link>
      </div>
      <Card>
        <input
          className={inp}
          placeholder="Search by name or membership number"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
        <div className="mt-3">
          {loadingMembers ? (
            <p className="text-sm text-slate-500">Loading members...</p>
          ) : filteredMembers.length === 0 ? (
            <p className="text-sm text-slate-500">No members found.</p>
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Membership no.</TableCell>
                  <TableCell>Name</TableCell>
                  <TableCell>Phone</TableCell>
                  <TableCell>National ID</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell></TableCell>
                </TableRow>
              </TableHead>
              <tbody>
                {filteredMembers.map((member) => (
                  <TableRow key={member.id}>
                    <TableCell className="font-medium text-slate-800">{member.membershipNo}</TableCell>
                    <TableCell className="text-slate-700">{member.name}</TableCell>
                    <TableCell className="text-slate-700">{member.phone}</TableCell>
                    <TableCell className="text-slate-700">{member.nationalId}</TableCell>
                    <TableCell className="text-slate-700">{member.status}</TableCell>
                    <TableCell>
                      <button
                        type="button"
                        onClick={() => router.push(`/sacco-admin/members/${member.id}`)}
                        className="rounded border border-slate-400 px-3 py-1 text-sm text-slate-700 hover:bg-slate-100"
                      >
                        Open file
                      </button>
                    </TableCell>
                  </TableRow>
                ))}
              </tbody>
            </Table>
          )}
        </div>
      </Card>
    </div>
  );
}
