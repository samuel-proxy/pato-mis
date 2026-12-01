import type { Role } from "@/types/user";
import type { Member } from "@/types/member";
import type { Loan, LoanProduct, LoanStatus } from "@/types/loan";
import type { AuditEntry, SmsLog, Txn } from "@/types/transaction";
import type { Settings } from "@/types/policy";
import type { Withdrawal, WithdrawalStatus } from "@/types/withdrawal";

export type {
  Role,
  LoanStatus,
  WithdrawalStatus,
  Member,
  LoanProduct,
  Loan,
  Txn,
  Withdrawal,
  SmsLog,
  AuditEntry,
  Settings,
};

export interface DB {
  members: Member[];
  products: LoanProduct[];
  loans: Loan[];
  txns: Txn[];
  withdrawals: Withdrawal[];
  sms: SmsLog[];
  audit: AuditEntry[];
  settings: Settings;
  ussdSessions: string[];
}

export const toCents = (kes: number) => Math.round(kes * 100);
export const fromCents = (cents: number) => cents / 100;
export const fmtKES = (cents: number) =>
  "KES " +
  (cents / 100).toLocaleString("en-KE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
export const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString("en-KE", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
export const today = () => new Date().toISOString();
export const uid = (prefix: string) =>
  prefix + "-" + Math.random().toString(36).slice(2, 8).toUpperCase();

export function monthlyPayment(amountCents: number, ratePa: number, months: number): number {
  const monthlyRate = ratePa / 100 / 12;
  if (monthlyRate === 0) return Math.round(amountCents / months);
  return Math.round(
    (amountCents * monthlyRate * Math.pow(1 + monthlyRate, months)) /
      (Math.pow(1 + monthlyRate, months) - 1)
  );
}

export interface ScheduleRow {
  month: number;
  paymentCents: number;
  principalCents: number;
  interestCents: number;
  balanceCents: number;
}

export function repaymentSchedule(
  amountCents: number,
  ratePa: number,
  months: number
): ScheduleRow[] {
  const monthlyRate = ratePa / 100 / 12;
  const paymentCents = monthlyPayment(amountCents, ratePa, months);
  let balanceCents = amountCents;
  const rows: ScheduleRow[] = [];
  for (let month = 1; month <= months; month++) {
    const interestCents = Math.round(balanceCents * monthlyRate);
    const principalCents = month === months ? balanceCents : paymentCents - interestCents;
    const installmentCents = principalCents + interestCents;
    balanceCents = Math.max(0, balanceCents - principalCents);
    rows.push({
      month,
      paymentCents: installmentCents,
      principalCents,
      interestCents,
      balanceCents,
    });
  }
  return rows;
}

export function outstandingLoans(db: DB, memberId: string): number {
  return db.loans
    .filter(
      (loan) =>
        loan.memberId === memberId &&
        (loan.status === "Disbursed" || loan.status === "Approved")
    )
    .reduce(
      (sum, loan) =>
        sum + (loan.outstandingCents ?? loan.amountCents - loan.repaidCents),
      0
    );
}

export function eligibility(
  db: DB,
  memberId: string,
  product: LoanProduct
): { eligibleCents: number; reason: string } {
  const member = db.members.find((item) => item.id === memberId);
  if (!member) return { eligibleCents: 0, reason: "Member not found." };
  if (member.inArrears) {
    return {
      eligibleCents: 0,
      reason: "Not eligible: member is in arrears. No new loan while in arrears.",
    };
  }
  const outstandingCents = outstandingLoans(db, memberId);
  const limit = Math.min(
    member.depositsCents * db.settings.depositMultiplier - outstandingCents,
    product.ceilingCents
  );
  if (limit <= 0) {
    return {
      eligibleCents: 0,
      reason: "Not eligible: deposits x 3 minus outstanding loans is KES 0 or less.",
    };
  }
  return {
    eligibleCents: limit,
    reason: `Eligible up to ${fmtKES(limit)} (deposits ${fmtKES(member.depositsCents)} x ${db.settings.depositMultiplier} minus outstanding loans ${fmtKES(outstandingCents)}, capped at product ceiling ${fmtKES(product.ceilingCents)}).`,
  };
}

export function audit(db: DB, actor: string, action: string, detail: string) {
  db.audit.unshift({ id: uid("A"), actor, action, detail, date: today() });
}

export const ROLE_LABEL: Record<Role, string> = {
  member: "Sacco Member",
  officer: "Credit Officer",
  sacco_admin: "Sacco Administrator",
  sysadmin: "System Administrator",
};
