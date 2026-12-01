import type { SupabaseClient } from "@supabase/supabase-js";
import type { DB } from "@/lib/store";
import { fmtKES, monthlyPayment } from "@/lib/store";
import type { Loan, LoanStatus } from "@/types/loan";
import type { User } from "@/types/user";
import * as loanService from "@/services/loanService";
import * as withdrawalService from "@/services/withdrawalService";

function throwOnError(error: { message: string } | null): void {
  if (error) throw new Error("Unable to complete this request. Please try again.");
}

function numberValue(value: unknown): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) throw new Error("Unable to load this information. Please try again.");
  return parsed;
}

function mapLoanStatus(status: string): LoanStatus {
  if (status === "pending") return "Pending";
  if (status === "approved") return "Approved";
  if (status === "rejected") return "Rejected";
  if (status === "disbursed") return "Disbursed";
  if (status === "closed") return "Repaid";
  throw new Error(`Unsupported loan status: ${status}`);
}

function mapChannel(channel: string): "Web" | "USSD" | "Office" {
  if (channel === "ussd") return "USSD";
  if (channel === "system") return "Office";
  return "Web";
}

function mapSmsStatus(status: string): "Delivered" | "Pending" | "Failed" {
  if (status === "delivered") return "Delivered";
  if (status === "failed") return "Failed";
  return "Pending";
}

function takeData<T>(result: { data: T | null; error: { message: string } | null }): T {
  throwOnError(result.error);
  if (result.data === null) throw new Error("Unable to load this information. Please try again.");
  return result.data;
}

export async function loadAppData(
  supabase: SupabaseClient,
  user: User
): Promise<DB> {
  const canReadStaffLogs = user.role === "officer" || user.role === "sysadmin";
  const canReadAdminLogs = user.role === "sysadmin";

  const [
    membersResult,
    balancesResult,
    arrearsResult,
    productsResult,
    policyResult,
    settingsResult,
    loansResult,
    loanBalancesResult,
    withdrawalsResult,
    savingsResult,
    repaymentsResult,
    disbursementsResult,
    smsResult,
    auditResult,
    ussdResult,
  ] = await Promise.all([
    supabase
      .from("members")
      .select("id, membership_no, full_name, national_id, phone, email, id_verified, status, joined_on")
      .order("joined_on", { ascending: false }),
    supabase.from("member_balances").select("member_id, deposits_cents"),
    supabase.from("member_arrears").select("member_id, overdue_installments"),
    supabase
      .from("loan_products")
      .select("id, name, interest_rate_pct, max_term_months, max_amount_cents")
      .eq("is_active", true)
      .order("name"),
    supabase
      .from("contribution_policy")
      .select("monthly_amount_cents")
      .eq("is_active", true)
      .single(),
    supabase
      .from("sacco_settings")
      .select("deposit_multiplier, withdrawal_limit_pct, withdrawal_cap_cents")
      .eq("setting_key", "global")
      .single(),
    supabase
      .from("loans")
      .select("id, loan_no, member_id, product_id, amount_cents, term_months, interest_rate_pct, purpose, status, applied_via, applied_at, decided_by, decision_note")
      .order("applied_at", { ascending: false })
      .limit(1000),
    supabase.from("loan_balances").select("loan_id, outstanding_cents"),
    supabase
      .from("withdrawal_requests")
      .select("id, member_id, amount_cents, status, requested_at, processed_by")
      .order("requested_at", { ascending: false })
      .limit(1000),
    supabase
      .from("savings_transactions")
      .select("id, member_id, txn_type, amount_cents, method, reference, receipt_no, channel, narration, created_at")
      .order("created_at", { ascending: false })
      .limit(1000),
    supabase
      .from("loan_repayments")
      .select("id, loan_id, member_id, amount_cents, is_reversal, method, reference, receipt_no, channel, paid_at")
      .order("paid_at", { ascending: false })
      .limit(1000),
    supabase
      .from("loan_disbursements")
      .select("id, loan_id, member_id, amount_cents, reference, disbursed_at")
      .order("disbursed_at", { ascending: false })
      .limit(1000),
    supabase
      .from("sms_notifications")
      .select("id, member_id, phone, message_type, message, status, created_at")
      .order("created_at", { ascending: false })
      .limit(200),
    canReadAdminLogs
      ? supabase
          .from("audit_logs")
          .select("id, actor_id, action, table_name, record_id, created_at")
          .order("created_at", { ascending: false })
          .limit(100)
      : Promise.resolve({ data: [], error: null }),
    canReadStaffLogs
      ? supabase
          .from("ussd_sessions")
          .select("id, phone, service_code, user_input, response_text, created_at")
          .order("created_at", { ascending: false })
          .limit(100)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const membersData = takeData(membersResult);
  const balancesData = takeData(balancesResult);
  const arrearsData = takeData(arrearsResult);
  const productsData = takeData(productsResult);
  const policyData = takeData(policyResult);
  const settingsData = takeData(settingsResult);
  const loansData = takeData(loansResult);
  const loanBalancesData = takeData(loanBalancesResult);
  const withdrawalsData = takeData(withdrawalsResult);
  const savingsData = takeData(savingsResult);
  const repaymentsData = takeData(repaymentsResult);
  const disbursementsData = takeData(disbursementsResult);
  const smsData = takeData(smsResult);
  const auditData = takeData(auditResult);
  const ussdData = takeData(ussdResult);

  const memberByUuid = new Map<string, string>();
  const balanceByMember = new Map<string, number>();
  const arrearsByMember = new Map<string, number>();
  const productById = new Map<string, string>();
  const loanByUuid = new Map<string, string>();

  membersData.forEach((row) => {
    memberByUuid.set(row.id, row.membership_no);
  });
  balancesData.forEach((row) => balanceByMember.set(row.member_id, numberValue(row.deposits_cents)));
  arrearsData.forEach((row) => arrearsByMember.set(row.member_id, numberValue(row.overdue_installments)));
  productsData.forEach((row) => productById.set(row.id, row.name));

  const members: DB["members"] = membersData.map((row) => {
    const balance = balanceByMember.get(row.id) ?? 0;
    return {
      id: row.membership_no,
      databaseId: row.id,
      name: row.full_name,
      nationalId: row.national_id,
      phone: row.phone,
      email: row.email ?? "",
      depositsCents: balance,
      savingsCents: balance,
      inArrears: (arrearsByMember.get(row.id) ?? 0) > 0,
      idVerified: row.id_verified,
      joined: row.joined_on,
    };
  });

  const products: DB["products"] = productsData.map((row) => ({
    id: row.id,
    name: row.name,
    ratePa: numberValue(row.interest_rate_pct),
    maxMonths: numberValue(row.max_term_months),
    ceilingCents: numberValue(row.max_amount_cents),
  }));

  const repaidByLoan = new Map<string, number>();
  const outstandingByLoan = new Map<string, number>();
  const disbursedAtByLoan = new Map<string, string>();
  loanBalancesData.forEach((row) => {
    outstandingByLoan.set(row.loan_id, numberValue(row.outstanding_cents));
  });
  disbursementsData.forEach((row) => {
    disbursedAtByLoan.set(row.loan_id, row.disbursed_at);
  });
  repaymentsData.forEach((row) => {
    const signedAmount = numberValue(row.amount_cents) * (row.is_reversal ? -1 : 1);
    repaidByLoan.set(row.loan_id, (repaidByLoan.get(row.loan_id) ?? 0) + signedAmount);
  });

  const loans: Loan[] = loansData.map((row) => {
    const id = row.loan_no;
    loanByUuid.set(row.id, id);
    const amountCents = numberValue(row.amount_cents);
    const ratePa = numberValue(row.interest_rate_pct);
    const termMonths = numberValue(row.term_months);
    const monthlyCents = monthlyPayment(amountCents, ratePa, termMonths);
    const status = mapLoanStatus(row.status);
    return {
      id,
      databaseId: row.id,
      memberId: memberByUuid.get(row.member_id) ?? row.member_id,
      productId: row.product_id,
      amountCents,
      termMonths,
      ratePa,
      monthlyCents,
      totalInterestCents: monthlyCents * termMonths - amountCents,
      repaidCents: Math.max(0, repaidByLoan.get(row.id) ?? 0),
      outstandingCents:
        outstandingByLoan.get(row.id) ??
        (status === "Repaid"
          ? 0
          : status === "Approved" || status === "Disbursed"
            ? Math.max(0, amountCents - (repaidByLoan.get(row.id) ?? 0))
            : 0),
      status,
      purpose: row.purpose ?? "",
      appliedAt: row.applied_at,
      ...(row.decided_by ? { decidedBy: row.decided_by } : {}),
      ...(row.decision_note ? { decisionNote: row.decision_note } : {}),
      ...(disbursedAtByLoan.get(row.id)
        ? { disbursedAt: disbursedAtByLoan.get(row.id) }
        : {}),
    };
  });

  const txns: DB["txns"] = [];
  savingsData.forEach((row) => {
    const txnType =
      row.txn_type === "contribution"
        ? "Contribution"
        : row.txn_type === "withdrawal"
          ? "Withdrawal"
          : row.txn_type === "contribution_reversal"
            ? "Contribution Reversal"
            : "Withdrawal Reversal";
    txns.push({
      id: row.id,
      memberId: memberByUuid.get(row.member_id) ?? row.member_id,
      type: txnType,
      amountCents: numberValue(row.amount_cents),
      date: row.created_at,
      note: row.narration ?? row.reference ?? row.receipt_no,
      channel: mapChannel(row.channel),
    });
  });
  repaymentsData.forEach((row) => {
    txns.push({
      id: row.id,
      memberId: memberByUuid.get(row.member_id) ?? row.member_id,
      type: row.is_reversal ? "Loan Repayment Reversal" : "Loan Repayment",
      amountCents: numberValue(row.amount_cents),
      date: row.paid_at,
      note: row.reference ?? row.receipt_no,
      channel: mapChannel(row.channel),
    });
  });
  disbursementsData.forEach((row) => {
    txns.push({
      id: row.id,
      memberId: memberByUuid.get(row.member_id) ?? row.member_id,
      type: "Loan Disbursement",
      amountCents: numberValue(row.amount_cents),
      date: row.disbursed_at,
      note: `${loanByUuid.get(row.loan_id) ?? "Loan"} disbursed${row.reference ? ` (${row.reference})` : ""}`,
      channel: "Office",
    });
  });
  loansData.forEach((row) => {
    txns.push({
      id: `application-${row.id}`,
      memberId: memberByUuid.get(row.member_id) ?? row.member_id,
      type: "Loan Application",
      amountCents: numberValue(row.amount_cents),
      date: row.applied_at,
      note: `Applied for ${productById.get(row.product_id) ?? "loan product"}`,
      channel: mapChannel(row.applied_via ?? "web"),
    });
  });
  txns.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));

  const withdrawals: DB["withdrawals"] = withdrawalsData.map((row) => ({
    id: row.id,
    memberId: memberByUuid.get(row.member_id) ?? row.member_id,
    amountCents: numberValue(row.amount_cents),
    status: row.status === "rejected" ? "Rejected" : row.status === "pending" ? "Pending" : "Approved",
    requestedAt: row.requested_at,
    ...(row.processed_by ? { processedBy: row.processed_by } : {}),
  }));

  const sms: DB["sms"] = smsData.map((row) => ({
    id: row.id,
    to: row.phone,
    message: row.message,
    status: mapSmsStatus(row.status),
    date: row.created_at,
    kind: row.message_type,
  }));

  const audit: DB["audit"] = auditData.map((row) => ({
    id: String(row.id),
    actor: row.actor_id ?? "System",
    action: row.action,
    detail: [row.table_name, row.record_id].filter(Boolean).join(" · ") || "System event",
    date: row.created_at,
  }));

  const ussdSessions = ussdData.map(
    (row) =>
      `${new Date(row.created_at).toLocaleString("en-KE")} ${row.service_code ?? "USSD"} ${row.phone} ${row.user_input ?? ""} — ${row.response_text ?? ""}`
  );

  return {
    members,
    products,
    loans,
    txns,
    withdrawals,
    sms,
    audit,
    settings: {
      depositMultiplier: numberValue(settingsData.deposit_multiplier),
      minContributionCents: numberValue(policyData.monthly_amount_cents),
      withdrawalPct: numberValue(settingsData.withdrawal_limit_pct),
      withdrawalCapCents: numberValue(settingsData.withdrawal_cap_cents),
    },
    ussdSessions,
  };
}

export async function createLoanApplication(
  supabase: SupabaseClient,
  db: DB,
  user: User,
  input: { productId: string; amountKes: number; termMonths: number; purpose: string }
): Promise<string> {
  if (!user.memberId) throw new Error("Your account is not linked to a member record.");
  const product = db.products.find((item) => item.id === input.productId);
  if (!product) throw new Error("Select an active loan product.");
  if (!Number.isInteger(input.termMonths) || input.termMonths < 1) {
    throw new Error("Enter a valid loan term.");
  }
  const copy: DB = JSON.parse(JSON.stringify(db));
  loanService.applyLoan(copy, user.memberId, {
    productId: input.productId,
    amountCents: Math.round(input.amountKes * 100),
    termMonths: input.termMonths,
    purpose: input.purpose,
  });
  const candidate = copy.loans[0];
  const member = db.members.find((item) => item.id === user.memberId);
  if (!member?.databaseId) throw new Error("Unable to submit the application. Contact your administrator.");

  const result = await supabase
    .from("loans")
    .insert({
      member_id: member.databaseId,
      product_id: product.id,
      amount_cents: candidate.amountCents,
      term_months: candidate.termMonths,
      interest_rate_pct: candidate.ratePa,
      purpose: candidate.purpose,
      status: "pending",
      applied_via: "web",
    })
    .select("loan_no")
    .single();
  throwOnError(result.error);
  if (!result.data) throw new Error("The loan application could not be confirmed. Refresh your loans before trying again.");
  return `Loan application ${result.data.loan_no} submitted. Status: Pending — a Credit Officer will decide.`;
}

export async function decideLoanApplication(
  supabase: SupabaseClient,
  db: DB,
  loanId: string,
  approve: boolean,
  actorId: string,
  note?: string
): Promise<string> {
  const loan = db.loans.find((item) => item.id === loanId);
  if (!loan?.databaseId) throw new Error("Loan not found.");
  const copy: DB = JSON.parse(JSON.stringify(db));
  loanService.decideLoan(copy, loanId, approve, actorId, note);
  if (!approve && !note?.trim()) {
    throw new Error("A decision note is required when rejecting a loan.");
  }

  const result = await supabase
    .from("loans")
    .update({
      status: approve ? "approved" : "rejected",
      decided_by: actorId,
      decided_at: new Date().toISOString(),
      decision_note: note?.trim() || null,
    })
    .eq("id", loan.databaseId)
    .eq("status", "pending")
    .select("loan_no")
    .single();
  throwOnError(result.error);
  if (!result.data) throw new Error("The loan decision was not saved.");
  return `${result.data.loan_no} ${approve ? "approved" : "rejected"}.`;
}

export async function disburseApprovedLoan(
  supabase: SupabaseClient,
  db: DB,
  loanId: string,
  actorId: string
): Promise<string> {
  const loan = db.loans.find((item) => item.id === loanId);
  const member = loan && db.members.find((item) => item.id === loan.memberId);
  if (!loan?.databaseId || !member?.databaseId) throw new Error("Loan or member record not found.");
  if (loan.status !== "Approved") throw new Error("Only an approved loan can be disbursed.");

  const result = await supabase
    .from("loan_disbursements")
    .insert({
      loan_id: loan.databaseId,
      member_id: member.databaseId,
      amount_cents: loan.amountCents,
      method: "cash",
      disbursed_by: actorId,
    })
    .select("id")
    .single();
  throwOnError(result.error);
  if (!result.data) throw new Error("Loan disbursement was not saved.");
  return `${loanId} disbursed.`;
}

export async function recordOfficeRepayment(
  supabase: SupabaseClient,
  db: DB,
  loanId: string,
  amountKes: number,
  actorId: string
): Promise<string> {
  const loan = db.loans.find((item) => item.id === loanId);
  const member = loan && db.members.find((item) => item.id === loan.memberId);
  const amountCents = Math.round(amountKes * 100);
  if (!loan?.databaseId || !member?.databaseId) throw new Error("Select a disbursed loan.");
  if (loan.status !== "Disbursed") throw new Error("Only a disbursed loan can be repaid.");
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) {
    throw new Error("Enter a valid repayment amount.");
  }
  const outstandingCents =
    loan.outstandingCents ?? loan.amountCents - loan.repaidCents;
  if (amountCents > outstandingCents) {
    throw new Error(`Amount exceeds the outstanding principal ${fmtKES(outstandingCents)}.`);
  }

  const result = await supabase
    .from("loan_repayments")
    .insert({
      loan_id: loan.databaseId,
      member_id: member.databaseId,
      amount_cents: amountCents,
      method: "cash",
      channel: "system",
      received_by: actorId,
    })
    .select("receipt_no")
    .single();
  throwOnError(result.error);
  if (!result.data) throw new Error("Repayment was not saved.");
  return `Repayment recorded. Receipt ${result.data.receipt_no}.`;
}

export async function requestMemberWithdrawal(
  supabase: SupabaseClient,
  db: DB,
  memberId: string,
  amountKes: number,
  actor: string
): Promise<string> {
  const member = db.members.find((item) => item.id === memberId);
  if (!member?.databaseId) throw new Error("Member record not found.");
  const copy: DB = JSON.parse(JSON.stringify(db));
  const message = withdrawalService.requestWithdrawal(
    copy,
    memberId,
    Math.round(amountKes * 100),
    actor
  );
  const request = copy.withdrawals[0];

  const result = await supabase
    .from("withdrawal_requests")
    .insert({
      member_id: member.databaseId,
      amount_cents: request.amountCents,
      status: "pending",
      channel: "web",
    })
    .select("id")
    .single();
  throwOnError(result.error);
  if (!result.data) throw new Error("Withdrawal request was not saved.");
  return message;
}

export async function processWithdrawalRequest(
  supabase: SupabaseClient,
  requestId: string,
  approve: boolean,
  actorId: string,
  decisionNote?: string
): Promise<string> {
  if (approve) {
    const { error } = await supabase.rpc("process_withdrawal", {
      p_request: requestId,
    });
    throwOnError(error);
    return "Withdrawal processed and recorded in the savings ledger.";
  }
  if (!decisionNote?.trim()) {
    throw new Error("A reason is required when rejecting a withdrawal.");
  }

  const { data, error } = await supabase
    .from("withdrawal_requests")
    .update({
      status: "rejected",
      processed_by: actorId,
      processed_at: new Date().toISOString(),
      decision_note: decisionNote.trim(),
    })
    .eq("id", requestId)
    .eq("status", "pending")
    .select("id")
    .single();
  throwOnError(error);
  if (!data) throw new Error("Withdrawal rejection was not saved.");
  return "Withdrawal request rejected.";
}

export async function submitMemberFeedback(
  supabase: SupabaseClient,
  memberId: string,
  subject: string,
  message: string
): Promise<void> {
  const { data: member, error: memberError } = await supabase
    .from("members")
    .select("id")
    .eq("membership_no", memberId)
    .single();
  throwOnError(memberError);
  if (!member) throw new Error("Member record not found.");

  const { error } = await supabase.from("member_feedback").insert({
    member_id: member.id,
    subject: subject.trim(),
    message: message.trim(),
  });
  throwOnError(error);
}

export async function queueSmsReminders(
  supabase: SupabaseClient,
  db: DB,
  kind: "Contribution" | "Arrears"
): Promise<string> {
  const targets = kind === "Arrears" ? db.members.filter((member) => member.inArrears) : db.members;
  if (targets.length === 0) return `No members qualify for ${kind.toLowerCase()} reminders.`;
  const memberIds = targets.map((member) => member.databaseId);
  if (memberIds.some((id) => !id)) throw new Error("Unable to queue reminders. Contact your administrator.");
  const currentMonth = new Date();
  const periodMonth = `${currentMonth.getFullYear()}-${String(currentMonth.getMonth() + 1).padStart(2, "0")}-01`;
  const messageType = kind === "Arrears" ? "arrears_alert" : "contribution_reminder";
  const payload = targets.map((member) => ({
    member_id: member.databaseId,
    phone: member.phone,
    message_type: messageType,
    message:
      kind === "Arrears"
        ? `Dear ${member.name.split(" ")[0]}, your loan repayment is overdue. Please contact the SACCO.`
        : `Dear ${member.name.split(" ")[0]}, your monthly contribution is due. Minimum ${fmtKES(db.settings.minContributionCents)}.`,
    ...(kind === "Contribution" ? { period_month: periodMonth } : {}),
    status: "queued",
  }));
  const { error } = await supabase.from("sms_notifications").insert(payload);
  throwOnError(error);
  return `${kind} reminders queued for ${targets.length} member(s). No SMS was sent; connect an SMS provider to deliver them.`;
}

export async function recordUssdSession(
  supabase: SupabaseClient,
  input: {
    sessionId: string;
    phone: string;
    serviceCode: string;
    userInput: string;
    responseText: string;
    menuLevel: number;
    memberId: string | null;
    sessionEnded: boolean;
  }
): Promise<void> {
  const memberId = input.memberId
    ? await supabase
        .from("members")
        .select("id")
        .eq("membership_no", input.memberId)
        .single()
    : null;
  if (memberId) throwOnError(memberId.error);

  const { error } = await supabase.from("ussd_sessions").insert({
    session_id: input.sessionId,
    phone: input.phone,
    service_code: input.serviceCode,
    user_input: input.userInput,
    response_text: input.responseText,
    menu_level: input.menuLevel,
    member_id: memberId?.data?.id ?? null,
    session_ended: input.sessionEnded,
  });
  throwOnError(error);
}

export async function simulateDarajaPayment(input: {
  amountKes: number;
  reference: string;
  kind: "contribution" | "loan_repayment";
  loanNo?: string;
}): Promise<string> {
  if (
    process.env.NODE_ENV !== "development" ||
    process.env.NEXT_PUBLIC_DARAJA_SIMULATION_ENABLED !== "true"
  ) {
    throw new Error("Payment simulation is unavailable. Real M-Pesa payments are not enabled.");
  }
  const response = await fetch("/api/test-daraja", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      amountCents: Math.round(input.amountKes * 100),
      reference: input.reference,
      kind: input.kind,
      loanNo: input.loanNo,
    }),
  });
  const result = await response.json() as { error?: string; receiptNo?: string };
  if (!response.ok) throw new Error(result.error ?? "The simulated payment could not be completed.");
  if (!result.receiptNo) throw new Error("Payment could not be confirmed. Check your transaction history before trying again.");
  return result.receiptNo;
}
