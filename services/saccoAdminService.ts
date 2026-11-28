import { createClient } from "@/lib/supabase/client";
import type { MemberRegistrationInput } from "@/types/member";

export interface AdminLoanProduct {
  id: string;
  name: string;
  ratePa: number;
  depositMultiplier: number;
  maxMonths: number;
  ceilingCents: number;
  isActive: boolean;
}

export interface AdminPolicy {
  monthlyContributionCents: number;
  depositMultiplier: number;
  withdrawalLimitPct: number;
  withdrawalCapCents: number;
}

export interface RegisteredMember {
  id: string;
  membershipNo: string;
  name: string;
  nationalId: string;
  phone: string;
  email: string;
  idVerified: boolean;
  joinedOn: string;
  status: string;
}

export interface AdminFeedback {
  id: string;
  member: string;
  subject: string;
  message: string;
  status: "Open" | "Reviewed";
  date: string;
}

function throwOnError(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}

function normalizePhone(phone: string): string {
  const digits = phone.replace(/[\s()-]/g, "");
  if (/^0[17]\d{8}$/.test(digits)) return `+254${digits.slice(1)}`;
  if (/^254[17]\d{8}$/.test(digits)) return `+${digits}`;
  if (/^\+254[17]\d{8}$/.test(digits)) return digits;
  throw new Error("Enter a valid Kenyan mobile number, such as 0712345678 or +254712345678.");
}

export async function listLoanProducts(): Promise<AdminLoanProduct[]> {
  const { data, error } = await createClient()
    .from("loan_products")
    .select("id, name, interest_rate_pct, deposit_multiplier, max_amount_cents, max_term_months, is_active")
    .eq("is_active", true)
    .order("name");
  throwOnError(error);

  return (data ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    ratePa: Number(row.interest_rate_pct),
    depositMultiplier: Number(row.deposit_multiplier),
    maxMonths: Number(row.max_term_months),
    ceilingCents: Number(row.max_amount_cents),
    isActive: row.is_active,
  }));
}

export async function createLoanProduct(
  input: Omit<AdminLoanProduct, "id" | "isActive">,
  actorId: string
): Promise<void> {
  if (!input.name.trim()) throw new Error("Product name is required.");
  if (!Number.isFinite(input.ratePa) || input.ratePa < 0) {
    throw new Error("Interest rate cannot be negative.");
  }
  if (!Number.isInteger(input.maxMonths) || input.maxMonths < 1 || input.maxMonths > 120) {
    throw new Error("Maximum term must be between 1 and 120 months.");
  }
  if (!Number.isFinite(input.ceilingCents) || input.ceilingCents <= 0) {
    throw new Error("Loan ceiling must be greater than zero.");
  }
  if (!Number.isFinite(input.depositMultiplier) || input.depositMultiplier <= 0) {
    throw new Error("Deposit multiplier must be greater than zero.");
  }

  const { error } = await createClient().from("loan_products").insert({
    name: input.name.trim(),
    interest_rate_pct: input.ratePa,
    deposit_multiplier: input.depositMultiplier,
    max_amount_cents: input.ceilingCents,
    max_term_months: input.maxMonths,
    is_active: true,
    updated_by: actorId,
  });
  throwOnError(error);
}

export async function getGlobalDepositMultiplier(): Promise<number> {
  const { data, error } = await createClient()
    .from("sacco_settings")
    .select("deposit_multiplier")
    .eq("setting_key", "global")
    .single();
  throwOnError(error);
  if (!data) throw new Error("Global SACCO settings were not found.");
  return Number(data.deposit_multiplier);
}

export async function saveLoanProducts(
  products: AdminLoanProduct[],
  actorId: string
): Promise<void> {
  for (const product of products) {
    if (!product.name.trim()) throw new Error("Each loan product needs a name.");
    if (!Number.isFinite(product.ratePa) || product.ratePa < 0) {
      throw new Error(`Interest rate for ${product.name} cannot be negative.`);
    }
    if (!Number.isInteger(product.maxMonths) || product.maxMonths < 1 || product.maxMonths > 120) {
      throw new Error(`Maximum term for ${product.name} must be between 1 and 120 months.`);
    }
    if (!Number.isFinite(product.ceilingCents) || product.ceilingCents <= 0) {
      throw new Error(`Loan ceiling for ${product.name} must be greater than zero.`);
    }
    if (!Number.isFinite(product.depositMultiplier) || product.depositMultiplier <= 0) {
      throw new Error(`Deposit multiplier for ${product.name} must be greater than zero.`);
    }
  }

  const { error } = await createClient()
    .from("loan_products")
    .upsert(
      products.map((product) => ({
        id: product.id,
        name: product.name.trim(),
        interest_rate_pct: product.ratePa,
        deposit_multiplier: product.depositMultiplier,
        max_amount_cents: product.ceilingCents,
        max_term_months: product.maxMonths,
        is_active: product.isActive,
        updated_by: actorId,
      })),
      { onConflict: "id" }
    );
  throwOnError(error);
}

export async function loadAdminPolicy(): Promise<AdminPolicy> {
  const supabase = createClient();
  const [policyResult, settingsResult] = await Promise.all([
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
  ]);
  throwOnError(policyResult.error);
  throwOnError(settingsResult.error);
  if (!policyResult.data || !settingsResult.data) {
    throw new Error("The active SACCO policy or global settings row is missing.");
  }

  return {
    monthlyContributionCents: Number(policyResult.data.monthly_amount_cents),
    depositMultiplier: Number(settingsResult.data.deposit_multiplier),
    withdrawalLimitPct: Number(settingsResult.data.withdrawal_limit_pct),
    withdrawalCapCents: Number(settingsResult.data.withdrawal_cap_cents),
  };
}

export async function saveAdminPolicy(policy: AdminPolicy): Promise<void> {
  if (!Number.isFinite(policy.monthlyContributionCents) || policy.monthlyContributionCents <= 0) {
    throw new Error("Minimum monthly contribution must be greater than zero.");
  }
  if (!Number.isFinite(policy.depositMultiplier) || policy.depositMultiplier <= 0) {
    throw new Error("Deposit multiplier must be greater than zero.");
  }
  if (
    !Number.isFinite(policy.withdrawalLimitPct) ||
    policy.withdrawalLimitPct < 0 ||
    policy.withdrawalLimitPct > 100
  ) {
    throw new Error("Withdrawal limit must be between 0 and 100 percent.");
  }
  if (!Number.isFinite(policy.withdrawalCapCents) || policy.withdrawalCapCents <= 0) {
    throw new Error("Withdrawal cap must be greater than zero.");
  }

  const { error } = await createClient().rpc("save_sacco_policy", {
    p_monthly_amount_cents: policy.monthlyContributionCents,
    p_deposit_multiplier: policy.depositMultiplier,
    p_withdrawal_limit_pct: policy.withdrawalLimitPct,
    p_withdrawal_cap_cents: policy.withdrawalCapCents,
  });
  throwOnError(error);
}

export async function registerMember(
  input: MemberRegistrationInput,
  actorId: string
): Promise<string> {
  const name = input.name.trim();
  const nationalId = input.nationalId.trim();
  if (!name || !nationalId) throw new Error("Full name and National ID are required.");
  if (!/^\d{7,8}$/.test(nationalId)) {
    throw new Error("National ID must contain 7 or 8 digits.");
  }

  const phone = normalizePhone(input.phone);
  const { data, error } = await createClient()
    .from("members")
    .insert({
      full_name: name,
      national_id: nationalId,
      phone,
      email: input.email.trim() || null,
      id_verified: input.idVerified,
      id_verified_by: input.idVerified ? actorId : null,
      id_verified_at: input.idVerified ? new Date().toISOString() : null,
      registered_by: actorId,
    })
    .select("membership_no")
    .single();
  if (error?.code === "23505") {
    throw new Error("A member with that National ID or phone number already exists.");
  }
  throwOnError(error);
  if (!data?.membership_no) throw new Error("Member was saved but no membership number was returned.");
  return data.membership_no;
}

export async function listRegisteredMembers(): Promise<RegisteredMember[]> {
  const { data, error } = await createClient()
    .from("members")
    .select("id, membership_no, full_name, national_id, phone, email, id_verified, joined_on, status")
    .order("joined_on", { ascending: false });
  throwOnError(error);

  return (data ?? []).map((row) => ({
    id: row.id,
    membershipNo: row.membership_no,
    name: row.full_name,
    nationalId: row.national_id,
    phone: row.phone,
    email: row.email ?? "",
    idVerified: row.id_verified,
    joinedOn: row.joined_on,
    status: row.status,
  }));
}

export async function getRegisteredMember(id: string): Promise<RegisteredMember | null> {
  const { data, error } = await createClient()
    .from("members")
    .select("id, membership_no, full_name, national_id, phone, email, id_verified, joined_on, status")
    .eq("id", id)
    .maybeSingle();
  throwOnError(error);
  if (!data) return null;

  return {
    id: data.id,
    membershipNo: data.membership_no,
    name: data.full_name,
    nationalId: data.national_id,
    phone: data.phone,
    email: data.email ?? "",
    idVerified: data.id_verified,
    joinedOn: data.joined_on,
    status: data.status,
  };
}

export async function listFeedback(): Promise<AdminFeedback[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("member_feedback")
    .select("id, member_id, subject, message, status, created_at")
    .order("created_at", { ascending: false });
  throwOnError(error);

  const memberIds = [...new Set((data ?? []).map((row) => row.member_id))];
  const namesById = new Map<string, string>();
  if (memberIds.length > 0) {
    const { data: members, error: membersError } = await supabase
      .from("members")
      .select("id, full_name, membership_no")
      .in("id", memberIds);
    throwOnError(membersError);
    (members ?? []).forEach((member) => {
      namesById.set(member.id, `${member.full_name} (${member.membership_no})`);
    });
  }

  return (data ?? []).map((item) => ({
    id: item.id,
    member: namesById.get(item.member_id) ?? "Member",
    subject: item.subject,
    message: item.message,
    status: item.status === "reviewed" ? "Reviewed" : "Open",
    date: new Date(item.created_at).toLocaleDateString("en-KE", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }),
  }));
}

export async function updateFeedbackStatus(
  id: string,
  status: "Open" | "Reviewed",
  actorId: string
): Promise<void> {
  const { error } = await createClient()
    .from("member_feedback")
    .update({
      status: status === "Reviewed" ? "reviewed" : "open",
      reviewed_at: status === "Reviewed" ? new Date().toISOString() : null,
      reviewed_by: status === "Reviewed" ? actorId : null,
    })
    .eq("id", id)
    .select("id")
    .single();
  throwOnError(error);
}
