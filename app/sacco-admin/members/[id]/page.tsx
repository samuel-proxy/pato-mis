"use client";

import { useParams } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import Card from "@/components/ui/Card";
import LoansTable from "@/components/tables/LoansTable";
import TransactionsTable from "@/components/tables/TransactionsTable";
import { fmtKES, outstandingLoans } from "@/lib/store";
import type { Role } from "@/types/user";

const ROLES: Role[] = ["sacco_admin", "sysadmin"];

export default function SaccoAdminMemberDetailPage() {
  const { db, ready } = useAuth(ROLES);
  const params = useParams<{ id: string }>();

  if (!ready || !db) return <p className="text-sm text-slate-500">Loading...</p>;
  const member = db.members.find((item) => item.databaseId === params.id);
  if (!member) return <p className="text-sm text-slate-500">Member not found.</p>;

  const loans = db.loans.filter((loan) => loan.memberId === member.id);
  const transactions = db.txns.filter((txn) => txn.memberId === member.id);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Membership file — {member.name} ({member.id})
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Membership details, balances, loans and transactions.
        </p>
      </div>

      <Card>
        <dl className="grid gap-3 text-sm sm:grid-cols-3">
          <p>Name: <b>{member.name}</b></p>
          <p>National ID: <b>{member.nationalId}</b> {member.idVerified ? "(verified)" : "(not verified)"}</p>
          <p>Phone: <b>{member.phone}</b></p>
          <p>Email: <b>{member.email || "Not provided"}</b></p>
          <p>Joined: <b>{member.joined}</b></p>
          <p>Deposits: <b>{fmtKES(member.depositsCents)}</b></p>
          <p>Savings: <b>{fmtKES(member.savingsCents)}</b></p>
          <p>Outstanding loans: <b>{fmtKES(outstandingLoans(db, member.id))}</b></p>
          <p>Status: <b>{member.inArrears ? "In arrears" : "Good standing"}</b></p>
        </dl>
      </Card>

      <Card>
        <h3 className="mb-3 font-bold text-slate-900">Loans</h3>
        <LoansTable loans={loans} products={db.products} />
      </Card>

      <Card>
        <h3 className="mb-3 font-bold text-slate-900">Transactions</h3>
        <TransactionsTable txns={transactions} />
      </Card>
    </div>
  );
}
