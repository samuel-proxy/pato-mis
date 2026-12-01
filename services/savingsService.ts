import type { DB } from "@/lib/store";
import { outstandingLoans } from "@/lib/store";
import type { SavingsBalance } from "@/types/savings";

export function balances(db: DB, memberId: string): SavingsBalance | undefined {
  const m = db.members.find((x) => x.id === memberId);
  if (!m) return undefined;
  return {
    depositsCents: m.depositsCents,
    savingsCents: m.savingsCents,
    outstandingCents: outstandingLoans(db, memberId),
  };
}

/** Withdrawal limit: the lower of the savings percentage and the configured cap. */
export function withdrawalLimit(db: DB, memberId: string): number {
  const m = db.members.find((x) => x.id === memberId);
  if (!m) return 0;
  const pendingWithdrawals = db.withdrawals
    .filter((withdrawal) => withdrawal.memberId === memberId && withdrawal.status === "Pending")
    .reduce((sum, withdrawal) => sum + withdrawal.amountCents, 0);
  const withdrawableBalance = Math.max(
    0,
    m.depositsCents - outstandingLoans(db, memberId) - pendingWithdrawals
  );
  return Math.min(
    withdrawableBalance,
    Math.round((m.depositsCents * db.settings.withdrawalPct) / 100),
    db.settings.withdrawalCapCents
  );
}
