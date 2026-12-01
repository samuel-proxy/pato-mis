import { NextResponse } from "next/server";
import { createAdminClient, getAuthConfirmRedirectTo } from "@/lib/supabase/admin";
import { createClient as createSessionClient } from "@/lib/supabase/server";

interface InviteRequest {
  email?: unknown;
  fullName?: unknown;
  phone?: unknown;
  role?: unknown;
  member?: {
    nationalId?: unknown;
    idVerified?: unknown;
  };
}

function normalizePhone(phone: string): string {
  const digits = phone.replace(/[\s()-]/g, "");
  if (/^0[17]\d{8}$/.test(digits)) return `+254${digits.slice(1)}`;
  if (/^254[17]\d{8}$/.test(digits)) return `+${digits}`;
  if (/^\+254[17]\d{8}$/.test(digits)) return digits;
  throw new Error("Enter a valid Kenyan mobile number, such as 0712345678 or +254712345678.");
}

export async function POST(request: Request) {
  const sessionClient = await createSessionClient();
  const { data: { user }, error: authError } = await sessionClient.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Sign in before inviting a user." }, { status: 401 });
  }

  const { data: actorProfile, error: profileError } = await sessionClient
    .from("profiles")
    .select("role, is_active")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError) {
    return NextResponse.json({ error: "Unable to verify administrator access. Please try again." }, { status: 500 });
  }
  if (!actorProfile?.is_active || !["system_admin", "sacco_admin"].includes(actorProfile.role)) {
    return NextResponse.json({ error: "An active administrator profile is required." }, { status: 403 });
  }

  let body: InviteRequest;
  try {
    const parsedBody: unknown = await request.json();
    if (!parsedBody || typeof parsedBody !== "object" || Array.isArray(parsedBody)) {
      return NextResponse.json({ error: "Request body must be an object." }, { status: 400 });
    }
    body = parsedBody as InviteRequest;
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const fullName = typeof body.fullName === "string" ? body.fullName.trim() : "";
  const rawPhone = typeof body.phone === "string" ? body.phone.trim() : "";
  const role = body.role;

  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  }
  if (!fullName || fullName.length > 200) {
    return NextResponse.json({ error: "Full name is required and must be under 200 characters." }, { status: 400 });
  }
  if (
    role !== "member" &&
    role !== "credit_officer" &&
    role !== "sacco_admin" &&
    role !== "system_admin"
  ) {
    return NextResponse.json({ error: "Choose a valid user role." }, { status: 400 });
  }
  if (actorProfile.role === "sacco_admin" && role !== "member") {
    return NextResponse.json({ error: "SACCO administrators can invite member accounts only." }, { status: 403 });
  }
  if ((role === "member") !== Boolean(body.member)) {
    return NextResponse.json({ error: "Member accounts must be created through member registration." }, { status: 400 });
  }

  let phone: string | null = null;
  try {
    if (rawPhone) phone = normalizePhone(rawPhone);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Enter a valid phone number." },
      { status: 400 }
    );
  }
  if (role === "member" && !phone) {
    return NextResponse.json({ error: "A phone number is required for member registration." }, { status: 400 });
  }

  let nationalId: string | null = null;
  let idVerified = false;
  if (body.member) {
    nationalId = typeof body.member.nationalId === "string" ? body.member.nationalId.trim() : "";
    idVerified = body.member.idVerified === true;
    if (!/^\d{7,8}$/.test(nationalId)) {
      return NextResponse.json({ error: "National ID must contain 7 or 8 digits." }, { status: 400 });
    }
  }

  let redirectTo: string;
  try {
    redirectTo = getAuthConfirmRedirectTo();
  } catch {
    return NextResponse.json(
      { error: "Invitations are temporarily unavailable. Contact your system administrator." },
      { status: 500 }
    );
  }

  let adminClient;
  try {
    adminClient = createAdminClient();
  } catch {
    return NextResponse.json(
      { error: "Invitations are temporarily unavailable. Contact your system administrator." },
      { status: 500 }
    );
  }

  if (nationalId && phone) {
    const [nationalIdResult, phoneResult] = await Promise.all([
      adminClient.from("members").select("id").eq("national_id", nationalId).maybeSingle(),
      adminClient.from("members").select("id").eq("phone", phone).maybeSingle(),
    ]);
    if (nationalIdResult.error || phoneResult.error) {
      return NextResponse.json(
        { error: "Unable to verify the member's details. Please try again." },
        { status: 500 }
      );
    }
    if (nationalIdResult.data || phoneResult.data) {
      return NextResponse.json(
        { error: "A member with that National ID or phone number already exists." },
        { status: 409 }
      );
    }
  }

  if (role !== "member") {
    const { data: existingProfile, error: existingProfileError } = await adminClient
      .from("profiles")
      .select("id")
      .eq("email", email)
      .maybeSingle();
    if (existingProfileError) {
      return NextResponse.json({ error: "Unable to check for an existing account. Please try again." }, { status: 500 });
    }
    if (existingProfile) {
      return NextResponse.json({ error: "An account with that email already exists." }, { status: 409 });
    }
  }

  const { data: inviteData, error: inviteError } = await adminClient.auth.admin.inviteUserByEmail(email, {
    data: { full_name: fullName, phone },
    redirectTo,
  });
  if (inviteError) {
    return NextResponse.json({ error: "We couldn't send the invitation. Please try again later." }, { status: 400 });
  }
  const invitedUser = inviteData.user;
  if (!invitedUser) {
    return NextResponse.json(
      { error: "The invitation could not be completed. Contact your system administrator before retrying." },
      { status: 502 }
    );
  }

  const { error: profileUpsertError } = await adminClient.from("profiles").upsert({
    id: invitedUser.id,
    email,
    full_name: fullName,
    phone,
    role,
    is_active: role !== "member",
  });
  if (profileUpsertError) {
    return NextResponse.json(
      { error: "The invitation was sent, but account setup did not finish. The account remains inactive. Contact your system administrator before retrying." },
      { status: 500 }
    );
  }

  let membershipNo: string | undefined;
  if (nationalId && phone) {
    const { data: member, error: memberError } = await adminClient
      .from("members")
      .insert({
        profile_id: invitedUser.id,
        national_id: nationalId,
        full_name: fullName,
        phone,
        email,
        id_verified: idVerified,
        id_verified_by: idVerified ? user.id : null,
        id_verified_at: idVerified ? new Date().toISOString() : null,
        registered_by: user.id,
      })
      .select("membership_no")
      .single();
    if (memberError) {
      return NextResponse.json(
        { error: "The invitation was sent, but member registration did not finish. The account remains inactive. Contact your system administrator before retrying." },
        { status: 500 }
      );
    }
    membershipNo = member.membership_no;

    const { error: activateError } = await adminClient
      .from("profiles")
      .update({ is_active: true })
      .eq("id", invitedUser.id);
    if (activateError) {
      return NextResponse.json(
        { error: `Member ${membershipNo} was saved, but the account could not be activated. Contact your system administrator before retrying.` },
        { status: 500 }
      );
    }
  }

  const { error: auditError } = await adminClient.from("audit_logs").insert({
    actor_id: user.id,
    action: role === "member" ? "Member invited" : "User invited",
    table_name: "profiles",
    record_id: invitedUser.id,
    new_data: { email, role, full_name: fullName },
  });
  if (auditError) {
    return NextResponse.json(
      { error: `Invitation completed for ${email}, but the activity could not be recorded. Do not retry; contact your system administrator.` },
      { status: 500 }
    );
  }

  return NextResponse.json({
    userId: invitedUser.id,
    membershipNo,
    message: membershipNo
      ? `Member ${membershipNo} registered. An invitation was sent to ${email}.`
      : `Invitation sent to ${email}. The recipient must choose their own password.`,
  });
}
