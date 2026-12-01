import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

interface PaymentInput {
  amountCents: number;
  reference: string;
  kind: "contribution" | "loan_repayment";
  loanNo?: string;
}

function isPaymentInput(value: unknown): value is PaymentInput {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return (
    Number.isSafeInteger(row.amountCents) &&
    Number(row.amountCents) > 0 &&
    typeof row.reference === "string" &&
    /^SIM-[0-9a-f-]{36}$/i.test(row.reference) &&
    (row.kind === "contribution" || row.kind === "loan_repayment") &&
    (row.loanNo === undefined || typeof row.loanNo === "string")
  );
}

export async function POST(request: Request) {
  if (
    process.env.NODE_ENV !== "development" ||
    process.env.DARAJA_SIMULATION_ENABLED !== "true"
  ) {
    return Response.json({ error: "Payment simulation is unavailable." }, { status: 404 });
  }

  const origin = request.headers.get("origin");
  if (origin && new URL(origin).origin !== new URL(request.url).origin) {
    return Response.json({ error: "Cross-origin payment requests are not allowed." }, { status: 403 });
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return Response.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  if (!isPaymentInput(input)) {
    return Response.json({ error: "A positive amount, test reference and payment type are required." }, { status: 400 });
  }
  if (input.kind === "loan_repayment" && !input.loanNo) {
    return Response.json({ error: "Select a loan for repayment." }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) {
    return Response.json({ error: "Sign in with an active member account to use payment simulation." }, { status: 401 });
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role, is_active")
    .eq("id", authData.user.id)
    .maybeSingle();
  if (profileError) {
    return Response.json({ error: "We couldn't verify your account. Please try again." }, { status: 500 });
  }
  if (!profile || profile.role !== "member" || !profile.is_active) {
    return Response.json({ error: "Only active SACCO members can use payment simulation." }, { status: 403 });
  }

  const { data: member, error: memberError } = await supabase
    .from("members")
    .select("id")
    .eq("profile_id", authData.user.id)
    .maybeSingle();
  if (memberError) {
    return Response.json({ error: "We couldn't verify your member record. Contact your administrator." }, { status: 500 });
  }
  if (!member) {
    return Response.json({ error: "No member record is linked to this account." }, { status: 403 });
  }

  const admin = createAdminClient();
  if (input.kind === "contribution") {
    const { data: existing, error: existingError } = await admin
      .from("savings_transactions")
      .select("member_id, amount_cents, receipt_no")
      .eq("reference", input.reference)
      .maybeSingle();
    if (existingError) {
      return Response.json({ error: "The payment reference could not be verified. Please try again." }, { status: 500 });
    }
    if (existing) {
      if (existing.member_id !== member.id || Number(existing.amount_cents) !== input.amountCents) {
        return Response.json({ error: "This payment reference was already used for a different payment." }, { status: 409 });
      }
      return Response.json({ receiptNo: existing.receipt_no });
    }

    const { data: policy, error: policyError } = await supabase
      .from("contribution_policy")
      .select("monthly_amount_cents")
      .eq("is_active", true)
      .single();
    if (policyError) {
      return Response.json({ error: "Contribution rules could not be verified. Please try again." }, { status: 500 });
    }
    if (input.amountCents < Number(policy.monthly_amount_cents)) {
      return Response.json({
        error: `Minimum contribution is KES ${(Number(policy.monthly_amount_cents) / 100).toLocaleString("en-KE")}.`,
      }, { status: 400 });
    }

    await new Promise((resolve) => setTimeout(resolve, 1200));
    const { data: transaction, error: transactionError } = await admin
      .from("savings_transactions")
      .insert({
        member_id: member.id,
        txn_type: "contribution",
        amount_cents: input.amountCents,
        method: "mpesa",
        reference: input.reference,
        channel: "web",
        narration: "Payment simulation; no real M-Pesa payment occurred.",
        recorded_by: authData.user.id,
      })
      .select("receipt_no")
      .single();
    if (transactionError) {
        if (transactionError.code === "23505") {
          const { data: duplicate, error: duplicateError } = await admin
            .from("savings_transactions")
            .select("member_id, amount_cents, receipt_no")
            .eq("reference", input.reference)
            .maybeSingle();
          if (duplicateError) {
            return Response.json({ error: "The payment reference could not be verified. Please try again." }, { status: 500 });
          }
          if (duplicate) {
            if (duplicate.member_id !== member.id || Number(duplicate.amount_cents) !== input.amountCents) {
              return Response.json({ error: "This payment reference was already used for a different payment." }, { status: 409 });
          }
            return Response.json({ receiptNo: duplicate.receipt_no });
        }
        }
      return Response.json({ error: "Contribution could not be recorded. Check your transaction history before trying again." }, { status: 500 });
    }
    return Response.json({ receiptNo: transaction.receipt_no });
  }

  const { data: loan, error: loanError } = await supabase
    .from("loans")
    .select("id, status")
    .eq("loan_no", input.loanNo!)
    .eq("member_id", member.id)
    .maybeSingle();
  if (loanError) {
    return Response.json({ error: "We couldn't verify this loan. Please try again." }, { status: 500 });
  }
  if (!loan) {
    return Response.json({ error: "Only your disbursed loans can be repaid." }, { status: 400 });
  }

  const { data: existing, error: existingError } = await admin
    .from("loan_repayments")
    .select("loan_id, member_id, amount_cents, receipt_no")
    .eq("reference", input.reference)
    .maybeSingle();
  if (existingError) {
    return Response.json({ error: "The payment reference could not be verified. Please try again." }, { status: 500 });
  }
  if (existing) {
    if (
      existing.member_id !== member.id ||
      existing.loan_id !== loan.id ||
      Number(existing.amount_cents) !== input.amountCents
    ) {
      return Response.json({ error: "This payment reference was already used for a different payment." }, { status: 409 });
    }
    return Response.json({ receiptNo: existing.receipt_no });
  }

  if (loan.status !== "disbursed") {
    return Response.json({ error: "Only your disbursed loans can be repaid." }, { status: 400 });
  }

  const { data: balance, error: balanceError } = await supabase
    .from("loan_balances")
    .select("outstanding_cents")
    .eq("loan_id", loan.id)
    .maybeSingle();
  if (balanceError) {
    return Response.json({ error: "We couldn't verify the loan balance. Please try again." }, { status: 500 });
  }
  if (!balance || input.amountCents > Number(balance.outstanding_cents)) {
    return Response.json({ error: "Repayment amount exceeds the outstanding loan balance." }, { status: 400 });
  }

  await new Promise((resolve) => setTimeout(resolve, 1200));
  const { data: repayment, error: repaymentError } = await admin
    .from("loan_repayments")
    .insert({
      loan_id: loan.id,
      member_id: member.id,
      amount_cents: input.amountCents,
      method: "mpesa",
      reference: input.reference,
      channel: "web",
      received_by: authData.user.id,
    })
    .select("receipt_no")
    .single();
  if (repaymentError) {
    if (repaymentError.code === "23505") {
      const { data: duplicate, error: duplicateError } = await admin
        .from("loan_repayments")
        .select("loan_id, member_id, amount_cents, receipt_no")
        .eq("reference", input.reference)
        .maybeSingle();
      if (duplicateError) {
        return Response.json({ error: "The payment reference could not be verified. Please try again." }, { status: 500 });
      }
      if (duplicate) {
        if (
          duplicate.member_id !== member.id ||
          duplicate.loan_id !== loan.id ||
          Number(duplicate.amount_cents) !== input.amountCents
        ) {
          return Response.json({ error: "This payment reference was already used for a different payment." }, { status: 409 });
        }
        return Response.json({ receiptNo: duplicate.receipt_no });
      }
    }
    return Response.json({ error: "Repayment could not be recorded. Check your transaction history before trying again." }, { status: 500 });
  }
  return Response.json({ receiptNo: repayment.receipt_no });
}
