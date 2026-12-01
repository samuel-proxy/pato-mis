# Supabase setup

The Supabase tables were created manually before this project was connected.
No migration or Supabase CLI step is required. Use the Supabase Dashboard for
configuration; **do not run the migration or use the Supabase CLI**.

The login uses Supabase Auth and checks the user's `public.profiles` row.
All role dashboards, member/loan/savings/withdrawal views and actions, feedback,
products, policies, users, reports, audit logs, backup preferences, and the
USSD/SMS simulator now read from or write to Supabase. The app no longer
seeds or falls back to browser-local business data. Ledger and audit records
remain append-only where the database schema requires it.
Credit officers can review pending withdrawals; approvals atomically record
cash withdrawals in the savings ledger, and rejections require a reason.

## 1. Check the project settings

1. Open the correct project in the Supabase Dashboard.
2. In **Project Settings > API** (or **API Keys**, depending on the Dashboard
   layout), confirm the project URL and publishable key match these entries in
   the repository-root `.env.local`:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
3. Keep the publishable key in the `NEXT_PUBLIC_*` variable. Never put a
   `service_role` or secret key in a `NEXT_PUBLIC_*` variable or browser code.
   The database's row-level security (RLS) policies are essential when using
   the publishable key.
4. Add these server-only settings to the repository-root `.env.local`:
   - `SUPABASE_SERVICE_ROLE_KEY` — the Supabase secret/service-role key from
     **Project Settings > API Keys**. Do not expose it in browser code or a
     `NEXT_PUBLIC_*` variable.
   - `APP_URL` — the app origin, such as `http://localhost:3000` for local
     development or your deployed HTTPS origin.

## 2. Configure email invitations and restrict account creation

In the Dashboard, open **Authentication > Sign In / Providers > Email** (the
section name can vary slightly) and turn off public sign-ups / **Allow new
users to sign up**. The app creates accounts using Supabase email invitations;
the recipient chooses their own password.

1. Open **Authentication > URL Configuration** and add the callback URL to the
   redirect allow list:
   - `http://localhost:3000/auth/confirm*` for local development.
   - `https://your-app-domain/auth/confirm*` for the deployed app.
2. Open **Authentication > Email Templates > Invite user**. Use an invitation
   link that passes the token hash to this app's confirmation route:

   ```html
   <a href="{{ .RedirectTo }}?token_hash={{ .TokenHash }}&amp;type=invite">
     Accept invitation
   </a>
   ```

   The app supplies `RedirectTo` as `/auth/confirm`. The callback opens a
   confirmation page; the recipient must click **Continue** to verify the
   token and set a private password. This avoids email security scanners
   consuming the one-time token before the recipient opens the invitation.
   Keep the template's invitation type as `invite`.
3. Open **Authentication > Email Templates > Reset password** and use the same
   callback with the recovery type:

   ```html
   <a href="{{ .RedirectTo }}?token_hash={{ .TokenHash }}&amp;type=recovery">
     Reset password
   </a>
   ```

   This supports the **Forgot password?** link on the sign-in page.
4. Configure an SMTP provider in the Dashboard for reliable delivery. Supabase's
   default email sender is intended for limited testing.

## 3. Confirm the administrator profile

1. In **Authentication > Users**, confirm the administrator account exists
   and is confirmed.
2. Open **Table Editor > public.profiles**. Find the profile whose `id`
   matches the administrator's UUID in **Authentication > Users**.
3. Confirm the row has the required `id`, `full_name`, `role`, and
   `is_active` columns. Set:
   - `role` = `system_admin`
   - `is_active` = `true`
4. Save the row. Do not create a duplicate profile if the row already exists.

The active system administrator can invite staff from **System Admin > Users**.
SACCO Admin member registration sends an invitation to the member's email and
links the resulting profile. The recipient chooses their password; staff never
set or distribute passwords. Database role values are `member`,
`credit_officer`, `sacco_admin`, and `system_admin`.

## 4. Review the initial configuration

If you created starter contribution-policy, loan-product, or backup-schedule
rows, review them in **Table Editor** and change them to values approved by
your SACCO before using the system with real data. Do not disable RLS or add
permissive policies as a troubleshooting shortcut.

## 5. Add the admin storage, email field, and policies

The existing schema does not include global withdrawal settings, a feedback
inbox, or the email and admin operations required by these screens. To add them
and apply the required policies:

1. In Supabase Dashboard, open **SQL Editor** and create a new query.
2. Open [`supabase/dashboard-setup.sql`](./supabase/dashboard-setup.sql) in
   this repository, copy its contents into the SQL Editor, and run it. If you
   already ran an earlier version, run the updated script again; it is designed
   to update the existing policies and functions.
   This is a Dashboard-only schema extension; do not run the initial schema
   file or use the Supabase CLI.
3. If the script reports missing tables or columns, stop and compare your
   manually created schema with the expected tables before changing anything.

The script adds `sacco_settings` and `member_feedback`, adds/backfills
`profiles.email`, updates the relevant RLS policies, and adds RPCs for policy
updates, role/activation changes, backup schedule preferences, and system
reports. It also makes the configured withdrawal percentage and cap apply to
the database withdrawal-availability function. If there is no active
contribution-policy row, it creates the original starter values (KES 1,000
monthly, due on the 5th, KES 50 late penalty); review these in Table Editor.
It grants staff the role-scoped reads and inserts needed for the live
dashboards and notification/USSD logs, and grants credit officers the
withdrawal decision permissions and required table operations. RLS still
limits writes by role, and immutable ledgers cannot be edited or deleted. It
does not weaken the financial-ledger policies.

## 6. Restart and run the app

After confirming `.env.local`, the SQL extension, and the invite template, stop
and restart the Next.js development server so it reloads the environment
variables:

```sh
npm run dev
```

Open the local app in your browser. The Supabase helpers read the public
environment variables above, the invite endpoint uses the server-only secret,
and `proxy.ts` refreshes Supabase cookies when they are set.

## Sign in to the app

Use the administrator's **email and Supabase Auth password** on the app's
login page. The login is accepted only if Supabase Auth validates the
credentials and the matching `public.profiles` row is active. The app maps
database roles `credit_officer` and `system_admin` to its frontend roles
`officer` and `sysadmin`.

If login reports that the profile cannot be verified, confirm the `profiles`
row matches the Auth user's UUID and that RLS permits an authenticated user to
read their own profile. Your `system_admin` account is now allowed into the
SACCO Admin area after applying the SQL extension.

Member registration creates the Supabase Auth invitation and member row, then
shows the database-generated membership number. If Supabase reports a partial
failure after sending the invitation, read the error carefully; it tells you
whether the inactive account needs review in **Authentication > Users** or
**Table Editor > profiles** before retrying.
The system administrator can resend an unaccepted invitation from
**System Admin > Users**; accepted invitations do not have a resend action.

The backup schedule page stores only the preferred frequency and time. It does
not schedule or export a real database backup; manage actual backups in
**Database > Backups** in the Supabase Dashboard. SMS reminder actions persist
queued messages but do not deliver them without a configured SMS provider.
USSD inputs and responses are saved as simulator records, not sent through a
live USSD gateway.

## Test-only Daraja simulation

The member savings and loan repayment screens can show a simulated STK Push
flow in local development. It displays **Waiting for payment**, then
**Payment Successful (SIMULATED)** and writes the test transaction to the
database ledger. It does not contact Safaricom or move real money. The server
endpoint is disabled outside `next dev`.

Only enable this against a separate Supabase project containing test data. In
that test project's local `.env.local`, set:

```env
DARAJA_SIMULATION_ENABLED=true
NEXT_PUBLIC_DARAJA_SIMULATION_ENABLED=true
```

Keep both values `false` (or omit them) for production and never enable the
simulation against the live SACCO database. A real Daraja integration must
only post ledger entries after a verified Safaricom callback; the simulation
is not a substitute for that integration.
