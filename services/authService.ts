import type { SupabaseClient, User as SupabaseUser } from "@supabase/supabase-js";
import type { Role, User } from "@/types/user";
import { createClient } from "@/lib/supabase/client";

type DatabaseRole = "member" | "credit_officer" | "sacco_admin" | "system_admin";

interface ProfileRow {
  id: string;
  full_name: string;
  role: DatabaseRole;
  is_active: boolean;
}

const APP_ROLE: Record<DatabaseRole, Role> = {
  member: "member",
  credit_officer: "officer",
  sacco_admin: "sacco_admin",
  system_admin: "sysadmin",
};

function isProfileRow(value: unknown): value is ProfileRow {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return (
    typeof row.id === "string" &&
    typeof row.full_name === "string" &&
    typeof row.is_active === "boolean" &&
    typeof row.role === "string" &&
    Object.prototype.hasOwnProperty.call(APP_ROLE, row.role)
  );
}

export async function resolveAppUser(
  supabase: SupabaseClient,
  authUser: SupabaseUser
): Promise<{ user: User } | { error: string }> {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, role, is_active")
    .eq("id", authUser.id)
    .maybeSingle();

  if (error) return { error: `Unable to verify your profile: ${error.message}` };
  if (!isProfileRow(data)) {
    return { error: "No valid application profile is linked to this account. Contact your administrator." };
  }
  if (!data.is_active) {
    return { error: "This account is inactive. Contact your administrator." };
  }

  let memberId: string | undefined;
  if (data.role === "member") {
    const { data: member, error: memberError } = await supabase
      .from("members")
      .select("membership_no")
      .eq("profile_id", authUser.id)
      .maybeSingle();

    if (memberError) return { error: `Unable to verify your member record: ${memberError.message}` };
    if (!member || typeof member.membership_no !== "string") {
      return { error: "No member record is linked to this account. Contact your administrator." };
    }
    memberId = member.membership_no;
  }

  return {
    user: {
      id: data.id,
      username: authUser.email ?? authUser.phone ?? authUser.id,
      name: data.full_name,
      role: APP_ROLE[data.role],
      ...(memberId ? { memberId } : {}),
      active: true,
      createdAt: authUser.created_at,
    },
  };
}

/** Authenticate with Supabase Auth and require an active application profile. */
export async function login(email: string, password: string): Promise<{ user: User } | { error: string }> {
  const supabase = createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });

  if (error) return { error: error.message };
  if (!data.user) return { error: "Supabase sign-in completed without returning a user." };

  const result = await resolveAppUser(supabase, data.user);
  if ("error" in result) {
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) {
      return { error: `${result.error} Sign-out also failed: ${signOutError.message}` };
    }
    return result;
  }

  return result;
}

export async function logout(): Promise<{ error?: string }> {
  const { error } = await createClient().auth.signOut();
  return error ? { error: error.message } : {};
}
