import { NextResponse } from "next/server";
import { createAdminClient, getAuthConfirmRedirectTo } from "@/lib/supabase/admin";
import { createClient as createSessionClient } from "@/lib/supabase/server";

const PAGE_SIZE = 1000;

async function requireSystemAdmin(): Promise<
  { actorId: string } | { response: NextResponse }
> {
  const sessionClient = await createSessionClient();
  const { data: { user }, error: authError } = await sessionClient.auth.getUser();
  if (authError || !user) {
    return { response: NextResponse.json({ error: "Sign in before managing invitations." }, { status: 401 }) };
  }

  const { data: actorProfile, error: profileError } = await sessionClient
    .from("profiles")
    .select("role, is_active")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError) {
    return { response: NextResponse.json({ error: "Unable to verify administrator access. Please try again." }, { status: 500 }) };
  }
  if (!actorProfile?.is_active || actorProfile.role !== "system_admin") {
    return { response: NextResponse.json({ error: "An active system administrator is required." }, { status: 403 }) };
  }

  return { actorId: user.id };
}

function getAdminClient() {
  try {
    return { client: createAdminClient() };
  } catch {
    return {
      response: NextResponse.json(
        { error: "Invitations are temporarily unavailable. Contact your system administrator." },
        { status: 500 }
      ),
    };
  }
}

export async function GET() {
  const authorization = await requireSystemAdmin();
  if ("response" in authorization) return authorization.response;

  const adminResult = getAdminClient();
  if ("response" in adminResult) return adminResult.response;

  const pendingUserIds: string[] = [];
  for (let page = 1; ; page += 1) {
    const { data, error } = await adminResult.client.auth.admin.listUsers({
      page,
      perPage: PAGE_SIZE,
    });
    if (error) {
      return NextResponse.json({ error: "Unable to load invitations. Please try again." }, { status: 500 });
    }

    pendingUserIds.push(
      ...data.users
        .filter((user) => Boolean(user.invited_at) && !user.email_confirmed_at)
        .map((user) => user.id)
    );
    if (data.users.length < PAGE_SIZE) break;
  }

  return NextResponse.json({ pendingUserIds });
}

export async function POST(request: Request) {
  const authorization = await requireSystemAdmin();
  if ("response" in authorization) return authorization.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Request body must be an object." }, { status: 400 });
  }
  const userId = (body as { userId?: unknown }).userId;
  if (typeof userId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) {
    return NextResponse.json({ error: "Choose a valid user account." }, { status: 400 });
  }

  const adminResult = getAdminClient();
  if ("response" in adminResult) return adminResult.response;
  const adminClient = adminResult.client;

  const [authUserResult, profileResult] = await Promise.all([
    adminClient.auth.admin.getUserById(userId),
    adminClient
      .from("profiles")
      .select("email, full_name, phone")
      .eq("id", userId)
      .maybeSingle(),
  ]);
  if (authUserResult.error) {
    return NextResponse.json({ error: "Unable to load the invited account. Please try again." }, { status: 500 });
  }
  if (profileResult.error) {
    return NextResponse.json({ error: "Unable to load the account details. Please try again." }, { status: 500 });
  }

  const invitedUser = authUserResult.data.user;
  const profile = profileResult.data;
  if (!invitedUser || !profile) {
    return NextResponse.json({ error: "The invited account could not be found." }, { status: 404 });
  }
  if (!invitedUser.invited_at || invitedUser.email_confirmed_at) {
    return NextResponse.json(
      { error: "This account has already accepted its invitation or was not created by invitation." },
      { status: 409 }
    );
  }
  const email = invitedUser.email?.trim().toLowerCase();
  if (!email) {
    return NextResponse.json({ error: "The invited account has no email address." }, { status: 409 });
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

  const { data: resendData, error: resendError } = await adminClient.auth.admin.inviteUserByEmail(email, {
    data: { full_name: profile.full_name, phone: profile.phone },
    redirectTo,
  });
  if (resendError) {
    return NextResponse.json({ error: "We couldn't resend the invitation. Please try again later." }, { status: 400 });
  }
  if (!resendData.user) {
    return NextResponse.json(
      { error: "The invitation could not be completed. Contact your system administrator before retrying." },
      { status: 502 }
    );
  }

  const { error: auditError } = await adminClient.from("audit_logs").insert({
    actor_id: authorization.actorId,
    action: "Invitation resent",
    table_name: "profiles",
    record_id: invitedUser.id,
    new_data: { email },
  });
  if (auditError) {
    return NextResponse.json(
      { error: `Invitation sent to ${email}, but the activity could not be recorded. Do not resend; contact your system administrator.` },
      { status: 500 }
    );
  }

  return NextResponse.json({ message: `Invitation resent to ${email}.` });
}
