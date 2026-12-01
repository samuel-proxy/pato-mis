import { createClient } from "@/lib/supabase/client";
import type { Role } from "@/types/user";

type DatabaseRole = "member" | "credit_officer" | "sacco_admin" | "system_admin";
type BackupFrequency = "daily" | "weekly" | "monthly";

export interface SystemUser {
  id: string;
  email: string;
  fullName: string;
  phone: string;
  role: Role;
  active: boolean;
  createdAt: string;
  invitationPending: boolean;
}

export interface AuditLogEntry {
  id: number;
  createdAt: string;
  actor: string;
  action: string;
  detail: string;
}

export interface BackupRecord {
  id: string;
  status: string;
  createdAt: string;
  completedAt: string | null;
  sizeBytes: number | null;
  location: string | null;
  notes: string | null;
}

export interface BackupState {
  frequency: BackupFrequency;
  runTime: string;
  records: BackupRecord[];
}

export interface SystemReportMetrics {
  members: number;
  depositsCents: number;
  outstandingCents: number;
  repaymentsCents: number;
  pendingLoans: number;
  pendingWithdrawals: number;
  membersInArrears: number;
}

export interface SystemReport {
  id: string;
  generatedAt: string;
  result: SystemReportMetrics;
}

const DATABASE_ROLE: Record<Role, DatabaseRole> = {
  member: "member",
  officer: "credit_officer",
  sacco_admin: "sacco_admin",
  sysadmin: "system_admin",
};

const APP_ROLE: Record<DatabaseRole, Role> = {
  member: "member",
  credit_officer: "officer",
  sacco_admin: "sacco_admin",
  system_admin: "sysadmin",
};

function throwOnError(error: { message: string } | null): void {
  if (error) throw new Error("Unable to complete this request. Please try again.");
}

function parseMetrics(value: unknown): SystemReportMetrics {
  if (!value || typeof value !== "object") {
    throw new Error("The system report could not be loaded. Please try again.");
  }
  const row = value as Record<string, unknown>;
  const metrics = {
    members: Number(row.members),
    depositsCents: Number(row.deposits_cents),
    outstandingCents: Number(row.outstanding_cents),
    repaymentsCents: Number(row.repayments_cents),
    pendingLoans: Number(row.pending_loans),
    pendingWithdrawals: Number(row.pending_withdrawals),
    membersInArrears: Number(row.members_in_arrears),
  };
  if (Object.values(metrics).some((item) => !Number.isFinite(item))) {
    throw new Error("The system report could not be loaded. Please try again.");
  }
  return metrics;
}

function parseReport(value: unknown): SystemReport {
  if (!value || typeof value !== "object") {
    throw new Error("The system report could not be loaded. Please try again.");
  }
  const row = value as Record<string, unknown>;
  if (typeof row.id !== "string" || typeof row.generated_at !== "string") {
    throw new Error("The system report could not be loaded. Please try again.");
  }
  return {
    id: row.id,
    generatedAt: row.generated_at,
    result: parseMetrics(row.result),
  };
}

export async function listSystemUsers(): Promise<SystemUser[]> {
  const { data, error } = await createClient()
    .from("profiles")
    .select("id, email, full_name, phone, role, is_active, created_at")
    .order("created_at", { ascending: false });
  throwOnError(error);

  const invitationsResponse = await fetch("/api/admin/users/invitations", { cache: "no-store" });
  const invitationsResult = await invitationsResponse.json() as {
    error?: string;
    pendingUserIds?: string[];
  };
  if (!invitationsResponse.ok) {
    throw new Error(invitationsResult.error ?? "Unable to load pending invitations.");
  }
  if (!Array.isArray(invitationsResult.pendingUserIds)) {
    throw new Error("The invitation status response is invalid.");
  }
  const pendingUserIds = new Set(invitationsResult.pendingUserIds);

  return (data ?? []).map((row) => ({
    id: row.id,
    email: row.email ?? "",
    fullName: row.full_name,
    phone: row.phone ?? "",
    role: APP_ROLE[row.role as DatabaseRole],
    active: row.is_active,
    createdAt: row.created_at,
    invitationPending: pendingUserIds.has(row.id),
  }));
}

export async function resendSystemUserInvitation(userId: string): Promise<string> {
  const response = await fetch("/api/admin/users/invitations", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId }),
  });
  const result = await response.json() as { error?: string; message?: string };
  if (!response.ok) {
    throw new Error(result.error ?? "Unable to resend the invitation.");
  }
  if (!result.message) {
    throw new Error("The invitation was resent without a confirmation message.");
  }
  return result.message;
}

export async function updateSystemUser(
  userId: string,
  role: Role,
  isActive: boolean
): Promise<void> {
  const { error } = await createClient().rpc("manage_profile_access", {
    p_user_id: userId,
    p_role: DATABASE_ROLE[role],
    p_is_active: isActive,
  });
  throwOnError(error);
}

export async function inviteStaffUser(input: {
  email: string;
  fullName: string;
  phone: string;
  role: Exclude<Role, "member">;
}): Promise<string> {
  const response = await fetch("/api/admin/users/invite", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: input.email,
      fullName: input.fullName,
      phone: input.phone,
      role: DATABASE_ROLE[input.role],
    }),
  });
  const result = await response.json() as { error?: string; message?: string };
  if (!response.ok) {
    throw new Error(result.error ?? "Unable to send the invitation.");
  }
  if (!result.message) throw new Error("The invitation was sent without a confirmation message.");
  return result.message;
}

export async function loadRoleCounts(): Promise<Record<Role, number>> {
  const { data, error } = await createClient().from("profiles").select("role");
  throwOnError(error);

  const counts: Record<Role, number> = {
    member: 0,
    officer: 0,
    sacco_admin: 0,
    sysadmin: 0,
  };
  (data ?? []).forEach((row) => {
    const role = APP_ROLE[row.role as DatabaseRole];
    if (role) counts[role] += 1;
  });
  return counts;
}

export async function listAuditLogs(): Promise<AuditLogEntry[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("audit_logs")
    .select("id, actor_id, action, table_name, record_id, created_at")
    .order("created_at", { ascending: false })
    .limit(50);
  throwOnError(error);

  const actorIds = [...new Set((data ?? []).map((row) => row.actor_id).filter(Boolean))];
  const actorNames = new Map<string, string>();
  if (actorIds.length > 0) {
    const { data: profiles, error: profilesError } = await supabase
      .from("profiles")
      .select("id, full_name, email")
      .in("id", actorIds);
    throwOnError(profilesError);
    (profiles ?? []).forEach((profile) => {
      actorNames.set(profile.id, profile.full_name || profile.email || profile.id);
    });
  }

  return (data ?? []).map((row) => ({
    id: row.id,
    createdAt: row.created_at,
    actor: row.actor_id ? actorNames.get(row.actor_id) ?? row.actor_id : "System",
    action: row.action,
    detail: [row.table_name, row.record_id].filter(Boolean).join(" · ") || "System event",
  }));
}

export async function loadBackupState(): Promise<BackupState> {
  const supabase = createClient();
  const [scheduleResult, recordsResult] = await Promise.all([
    supabase
      .from("backup_schedule")
      .select("frequency, run_time")
      .eq("is_active", true)
      .maybeSingle(),
    supabase
      .from("backup_records")
      .select("id, status, created_at, completed_at, size_bytes, location, notes")
      .order("created_at", { ascending: false })
      .limit(20),
  ]);
  throwOnError(scheduleResult.error);
  throwOnError(recordsResult.error);

  const frequency = scheduleResult.data?.frequency;
  return {
    frequency:
      frequency === "weekly" || frequency === "monthly" ? frequency : "daily",
    runTime: scheduleResult.data?.run_time?.slice(0, 5) ?? "02:00",
    records: (recordsResult.data ?? []).map((row) => ({
      id: row.id,
      status: row.status,
      createdAt: row.created_at,
      completedAt: row.completed_at,
      sizeBytes: row.size_bytes === null ? null : Number(row.size_bytes),
      location: row.location,
      notes: row.notes,
    })),
  };
}

export async function saveBackupSchedule(
  frequency: BackupFrequency,
  runTime: string
): Promise<void> {
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(runTime)) {
    throw new Error("Choose a valid backup time.");
  }
  const { error } = await createClient().rpc("set_backup_schedule", {
    p_frequency: frequency,
    p_run_time: runTime,
  });
  throwOnError(error);
}

export async function loadLatestSystemReport(): Promise<SystemReport | null> {
  const { data, error } = await createClient()
    .from("system_reports")
    .select("id, generated_at, result")
    .order("generated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  throwOnError(error);
  return data ? parseReport(data) : null;
}

export async function generateSystemReport(): Promise<SystemReport> {
  const { data, error } = await createClient().rpc("generate_system_report");
  throwOnError(error);
  return parseReport(data);
}
