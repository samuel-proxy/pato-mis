"use client";

import { useMemo } from "react";
import { usePato } from "@/hooks/usePato";
import { createClient } from "@/lib/supabase/client";
import * as loanService from "@/services/loanService";
import {
  createLoanApplication,
  decideLoanApplication,
  disburseApprovedLoan,
  recordOfficeRepayment,
  simulateDarajaPayment,
} from "@/services/appDataService";
import type { Loan, ScheduleRow } from "@/types/loan";

export function useLoans() {
  const { db, user, refresh, setMsg } = usePato();
  const loans = useMemo(() => db?.loans ?? [], [db]);
  const myLoans = useMemo(
    () => (user?.memberId ? loans.filter((loan) => loan.memberId === user.memberId) : []),
    [loans, user]
  );
  const pendingLoans = useMemo(() => loans.filter((loan) => loan.status === "Pending"), [loans]);

  async function perform(action: () => Promise<string>): Promise<boolean> {
    if (!db || !user) return false;
    setMsg("");
    try {
      const message = await action();
      await refresh();
      setMsg(message);
      return true;
    } catch (error) {
      setMsg(error instanceof Error ? error.message : "The request could not be completed. Please try again.");
      return false;
    }
  }

  return {
    loans,
    myLoans,
    pendingLoans,
    eligibility: (productId: string) =>
      db && user?.memberId
        ? loanService.getEligibility(db, user.memberId, productId)
        : { eligibleCents: 0, reason: "" },
    schedule: (loan: Loan): ScheduleRow[] => loanService.getSchedule(loan),
    apply: (input: { productId: string; amountKes: number; termMonths: number; purpose: string }) =>
      user?.memberId && db
        ? perform(() => createLoanApplication(createClient(), db, user, input))
        : Promise.resolve(false),
    repay: (loanId: string, amountKes: number) =>
      user
        ? perform(async () => {
            setMsg("Waiting for simulated Daraja STK Push payment...");
            const reference = `SIM-${crypto.randomUUID()}`;
            const receiptNo = await simulateDarajaPayment({
              amountKes,
              reference,
              kind: "loan_repayment",
              loanNo: loanId,
            });
            return `Payment Successful (SIMULATED). Receipt ${receiptNo}. No real M-Pesa payment was made.`;
          })
        : Promise.resolve(false),
    decide: (loanId: string, approve: boolean, note?: string) =>
      user && db
        ? perform(() =>
            decideLoanApplication(createClient(), db, loanId, approve, user.id, note)
          )
        : Promise.resolve(false),
    disburse: (loanId: string) =>
      user && db
        ? perform(() => disburseApprovedLoan(createClient(), db, loanId, user.id))
        : Promise.resolve(false),
    officerRepay: (loanId: string, amountKes: number) =>
      user && db
        ? perform(() =>
            recordOfficeRepayment(createClient(), db, loanId, amountKes, user.id)
          )
        : Promise.resolve(false),
  };
}
