# Pato Sacco — Management Information System

Pato SACCO Management Information System (DBT 1304 IS Project): a web application
with a USSD alternative for SACCO management — members, savings, loans, repayments,
withdrawals, reports, audit log, backups, and USSD/SMS reminders.

## Stack

Next.js 16, React 19, TypeScript, Tailwind CSS 4, and Supabase Auth/Postgres.
Login, member invitations, SACCO Admin data, and System Admin dashboard, user,
role, loan-product, backup-schedule, audit-log, and report screens use Supabase. Some
operational screens still use browser-local demo data seeded on first load.
USSD (`*384*123#`) and SMS run through a simulator — there is no live Africa's
Talking connection.

## Getting started

```bash
npm install
npm run dev
```

Open http://localhost:3000. Sign in with a confirmed Supabase Auth account that
has an active row in `public.profiles`. See [Supabase setup](./SUPABASE_SETUP.md).

If `npm install` fails with a JavaScript heap out-of-memory error, raise the heap
first:

```bash
NODE_OPTIONS=--max-old-space-size=4096 npm install
```

The demo data still present in localStorage is not used for authentication and
must not be treated as production member data.

## How it is organised

- `lib/store.ts` — local demo data and business rules (loan eligibility,
  amortisation, repayment schedule, withdrawal limit) for screens not yet
  connected to Supabase.
- `types/` — TypeScript interfaces for users, members, loans, savings,
  transactions, withdrawals and policy.
- `services/` — Supabase auth and SACCO Admin data access, plus local-store
  services for loans, savings, withdrawals, transactions, users, and notifications.
- `app/api/admin/users/invite/route.ts` — server-only Supabase Auth invitation
  endpoint; it authorizes the caller before using the service-role key.
- `hooks/` — `usePato` (Supabase auth + local demo data), `useAuth` (role guard),
  `useLoans`, `useMembers`.
- `components/` — forms, tables, charts (plain SVG, no chart library), layout and
  the USSD simulator / SMS panel.
- `app/` — routes by role: `sacco-member`, `credit-officer`, `sacco-admin`,
  `system-admin`, plus the public landing page and `(auth)/login`.

## Credit rules implemented

- Loan eligibility = deposits x 3 minus outstanding loans, capped at the loan
  product ceiling; no new loan while in arrears. Eligibility is re-checked at
  approval.
- Monthly repayment uses the standard amortisation formula; the repayment schedule
  is reducing-balance, with the final balance exactly KES 0.
- Withdrawal limit = 50% of savings, capped at KES 50,000.
- Amounts are stored as integer cents. The audit log is append-only. The backup
  schedule screen stores a preference only; actual Supabase database backups
  must be configured and verified in the Supabase Dashboard.

## Build

```bash
npm run build
npm run start
```
