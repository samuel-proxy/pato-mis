# Supabase setup

The Supabase tables were created manually before this project was connected.
No migration or Supabase CLI step is required. Use the Supabase Dashboard for
configuration; **do not run the migration or use the Supabase CLI**.

The login uses Supabase Auth and checks the user's `public.profiles` row. The
SACCO Admin member, loan-product, policy, and feedback screens also use
Supabase. Other application areas still use browser-local demo data.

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

## 2. Restrict account creation

In the Dashboard, open **Authentication > Sign In / Providers > Email** (the
section name can vary slightly) and turn off public sign-ups / **Allow new
users to sign up**. Create accounts for staff yourself from **Authentication >
Users** instead of allowing visitors to register.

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

For each later staff account, repeat the account-creation process and set the
intended role and `is_active` value on its profile. Database role values are
`member`, `credit_officer`, `sacco_admin`, and `system_admin`.

## 4. Review the initial configuration

If you created starter contribution-policy, loan-product, or backup-schedule
rows, review them in **Table Editor** and change them to values approved by
your SACCO before using the system with real data. Do not disable RLS or add
permissive policies as a troubleshooting shortcut.

## 5. Add the SACCO Admin storage and policies

The existing schema does not include global withdrawal settings or a feedback
inbox table. To store those fields and allow your `system_admin` account to
manage SACCO Admin data:

1. In Supabase Dashboard, open **SQL Editor** and create a new query.
2. Open [`supabase/dashboard-setup.sql`](./supabase/dashboard-setup.sql) in
   this repository, copy its contents into the SQL Editor, and run it once.
   This is a Dashboard-only schema extension; do not run the initial schema
   file or use the Supabase CLI.
3. If the script reports missing tables or columns, stop and compare your
   manually created schema with the expected tables before changing anything.

The script adds `sacco_settings` and `member_feedback`, updates the relevant
RLS policies to permit both `sacco_admin` and `system_admin`, and adds the
policy-saving RPC. It also makes the configured withdrawal percentage and cap
apply to the database withdrawal-availability function. If there is no active
contribution-policy row, it creates the original starter values (KES 1,000
monthly, due on the 5th, KES 50 late penalty); review these in Table Editor.

## 6. Restart and run the app

After confirming `.env.local`, stop and restart the Next.js development server
so it reloads the environment variables:

```sh
npm run dev
```

Open the local app in your browser. The Supabase helpers read the two
environment variables above, and `proxy.ts` refreshes Supabase cookies when
they are set. If either variable is missing, the helpers report that
Supabase is not configured.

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

Member registration saves the member row and generates its membership number;
creating a separate Supabase Auth login for that member is not part of this
form. Feedback appears once it exists in `member_feedback`; the old browser
demo feedback is not copied into Supabase. Other application areas still use
browser-local demo data. Do not copy demo passwords into Supabase.
