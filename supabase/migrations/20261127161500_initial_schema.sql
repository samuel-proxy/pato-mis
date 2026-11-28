-- =====================================================================
-- Pato SACCO Management Information System
-- Supabase (PostgreSQL) database schema
--
-- Derived from Pato_System_FR_NFR.xlsx (FR01-FR31, NFR01-NFR06).
-- Run ONCE on a fresh Supabase project: SQL Editor > New query > paste > Run.
--
-- Design rules taken from the NFR sheet:
--   * Money is stored as integer cents (KES x 100). No floats.      (NFR06)
--   * Balances are derived by views, never typed in.                (NFR06)
--   * Savings, repayments, disbursements and audit logs cannot be
--     edited or deleted. Corrections are reversing entries.         (NFR01)
--   * Row-level security scopes every read/write by role / member.  (NFR01)
--   * Unique national ID, membership number, M-Pesa reference.      (NFR06)
--   * USSD menu depth limited to 3 levels.                          (NFR04)
--
-- Roles (profiles.role): member, credit_officer, sacco_admin, system_admin
-- plus Africa's Talking, which acts through the server (service_role key).
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. ENUMS
-- ---------------------------------------------------------------------
create type public.user_role           as enum ('member', 'credit_officer', 'sacco_admin', 'system_admin');
create type public.member_status       as enum ('active', 'suspended', 'exited');
create type public.savings_txn_type    as enum ('contribution', 'withdrawal', 'contribution_reversal', 'withdrawal_reversal');
create type public.payment_method      as enum ('cash', 'mpesa', 'bank_transfer');
create type public.channel_type        as enum ('web', 'ussd', 'system');
create type public.withdrawal_status   as enum ('pending', 'processed', 'rejected');
create type public.loan_status         as enum ('pending', 'approved', 'rejected', 'disbursed', 'closed');
create type public.sms_type            as enum ('contribution_reminder', 'arrears_alert', 'general');
create type public.sms_status          as enum ('queued', 'sent', 'delivered', 'failed');
create type public.enquiry_type        as enum ('balance', 'statement', 'file_access', 'loan_eligibility');
create type public.report_type         as enum ('members', 'savings', 'loans', 'repayments', 'arrears', 'audit', 'other');
create type public.backup_status       as enum ('scheduled', 'running', 'completed', 'failed');
create type public.backup_frequency    as enum ('daily', 'weekly', 'monthly');


-- ---------------------------------------------------------------------
-- 2. SEQUENCES (membership, loan and receipt numbers)
-- ---------------------------------------------------------------------
create sequence public.membership_seq start 1;   -- FR17
create sequence public.loan_seq       start 1;
create sequence public.receipt_seq    start 1;


-- ---------------------------------------------------------------------
-- 3. GENERIC TRIGGER FUNCTIONS
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- Blocks UPDATE / DELETE: "no silent change or deletion" (NFR01)
create or replace function public.block_changes()
returns trigger language plpgsql as $$
begin
  raise exception 'Records in % cannot be %. Post a reversing entry instead.',
    tg_table_name, case tg_op when 'DELETE' then 'deleted' else 'changed' end
    using errcode = 'restrict_violation';
end $$;


-- ---------------------------------------------------------------------
-- 4. USERS AND MEMBERS
-- ---------------------------------------------------------------------

-- One profile per Supabase Auth user. Holds the role (FR21-FR23).
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete restrict,
  full_name   text        not null,
  phone       text,
  role        public.user_role not null default 'member',
  is_active   boolean     not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create trigger trg_profiles_updated before update on public.profiles
  for each row execute function public.set_updated_at();

-- Helper functions used by RLS. SECURITY DEFINER avoids recursion on profiles.
create or replace function public.auth_role()
returns public.user_role
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid() and is_active
$$;

-- SACCO members (FR15-FR18)
create table public.members (
  id                uuid primary key default gen_random_uuid(),
  profile_id        uuid unique references public.profiles (id) on delete restrict,
  membership_no     text not null unique
                      default ('PATO-' || lpad(nextval('public.membership_seq')::text, 5, '0')),
  national_id       text not null unique check (national_id ~ '^[0-9]{7,8}$'),
  full_name         text not null,
  phone             text not null unique check (phone ~ '^\+254[0-9]{9}$'),
  email             text,
  date_of_birth     date,
  location          text,
  next_of_kin_name  text,
  next_of_kin_phone text check (next_of_kin_phone is null or next_of_kin_phone ~ '^\+254[0-9]{9}$'),
  id_verified       boolean     not null default false,
  id_verified_by    uuid references public.profiles (id),
  id_verified_at    timestamptz,
  status            public.member_status not null default 'active',
  registered_by     uuid references public.profiles (id),
  joined_on         date        not null default current_date,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index idx_members_status on public.members (status);
create trigger trg_members_updated before update on public.members
  for each row execute function public.set_updated_at();
create trigger trg_members_no_delete before delete on public.members
  for each row execute function public.block_changes();

create or replace function public.current_member_id()
returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.members where profile_id = auth.uid()
$$;


-- ---------------------------------------------------------------------
-- 5. POLICIES AND LOAN PRODUCTS (FR19, FR20)
-- ---------------------------------------------------------------------
create table public.contribution_policy (
  id                    uuid primary key default gen_random_uuid(),
  monthly_amount_cents  bigint   not null check (monthly_amount_cents > 0),
  due_day               smallint not null check (due_day between 1 and 28),
  late_penalty_cents    bigint   not null default 0 check (late_penalty_cents >= 0),
  effective_from        date     not null default current_date,
  is_active             boolean  not null default true,
  created_by            uuid references public.profiles (id),
  created_at            timestamptz not null default now()
);
-- only one active policy at a time
create unique index uq_contribution_policy_one_active
  on public.contribution_policy ((true)) where is_active;

create table public.loan_products (
  id                uuid primary key default gen_random_uuid(),
  name              text not null unique,
  interest_rate_pct numeric(5,2) not null check (interest_rate_pct >= 0),  -- annual, reducing balance
  deposit_multiplier numeric(4,2) not null default 3 check (deposit_multiplier > 0),
  max_amount_cents  bigint   not null check (max_amount_cents > 0),         -- product ceiling
  max_term_months   smallint not null check (max_term_months between 1 and 120),
  is_active         boolean  not null default true,
  updated_by        uuid references public.profiles (id),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create trigger trg_loan_products_updated before update on public.loan_products
  for each row execute function public.set_updated_at();


-- ---------------------------------------------------------------------
-- 6. SAVINGS AND WITHDRAWALS (FR02, FR06, FR07, FR14)
-- ---------------------------------------------------------------------
create table public.savings_transactions (
  id            uuid primary key default gen_random_uuid(),
  member_id     uuid not null references public.members (id),
  txn_type      public.savings_txn_type not null,
  amount_cents  bigint not null check (amount_cents > 0),
  method        public.payment_method not null default 'cash',
  reference     text,                               -- e.g. M-Pesa code
  period_month  date check (period_month is null or period_month = date_trunc('month', period_month)::date),
  reverses_id   uuid unique references public.savings_transactions (id),
  receipt_no    text not null unique
                  default ('RCP-' || lpad(nextval('public.receipt_seq')::text, 7, '0')),
  channel       public.channel_type not null default 'web',
  narration     text,
  recorded_by   uuid references public.profiles (id),
  created_at    timestamptz not null default now(),
  check ((txn_type in ('contribution_reversal', 'withdrawal_reversal')) = (reverses_id is not null))
);
create unique index uq_savings_reference on public.savings_transactions (reference) where reference is not null;
create index idx_savings_member on public.savings_transactions (member_id, created_at desc);
create index idx_savings_period on public.savings_transactions (member_id, period_month);

-- Validates reversing entries and copies the period from the original.
create or replace function public.savings_validate()
returns trigger language plpgsql as $$
declare o public.savings_transactions;
begin
  if new.txn_type in ('contribution_reversal', 'withdrawal_reversal') then
    select * into o from public.savings_transactions where id = new.reverses_id;
    if not found then
      raise exception 'Original transaction not found';
    end if;
    if o.member_id <> new.member_id or o.amount_cents <> new.amount_cents then
      raise exception 'A reversal must match the original member and amount';
    end if;
    if (new.txn_type = 'contribution_reversal' and o.txn_type <> 'contribution')
       or (new.txn_type = 'withdrawal_reversal' and o.txn_type <> 'withdrawal') then
      raise exception 'Reversal type does not match the original transaction';
    end if;
    new.period_month := o.period_month;
  elsif new.txn_type = 'contribution' and new.period_month is null then
    new.period_month := date_trunc('month', current_date)::date;
  end if;
  return new;
end $$;
create trigger trg_savings_validate before insert on public.savings_transactions
  for each row execute function public.savings_validate();
create trigger trg_savings_immutable before update or delete on public.savings_transactions
  for each row execute function public.block_changes();

create table public.withdrawal_requests (
  id            uuid primary key default gen_random_uuid(),
  member_id     uuid not null references public.members (id),
  amount_cents  bigint not null check (amount_cents > 0),
  status        public.withdrawal_status not null default 'pending',
  reason        text,
  channel       public.channel_type not null default 'web',
  requested_at  timestamptz not null default now(),
  processed_by  uuid references public.profiles (id),
  processed_at  timestamptz,
  decision_note text,
  receipt_no    text unique,
  savings_txn_id uuid unique references public.savings_transactions (id),
  updated_at    timestamptz not null default now()
);
create index idx_withdrawals_member on public.withdrawal_requests (member_id, requested_at desc);
create index idx_withdrawals_status on public.withdrawal_requests (status);
create trigger trg_withdrawals_updated before update on public.withdrawal_requests
  for each row execute function public.set_updated_at();
create trigger trg_withdrawals_no_delete before delete on public.withdrawal_requests
  for each row execute function public.block_changes();


-- ---------------------------------------------------------------------
-- 7. LOANS (FR03, FR09-FR13)
-- ---------------------------------------------------------------------
create table public.loans (
  id                uuid primary key default gen_random_uuid(),
  loan_no           text not null unique default ('LN-' || lpad(nextval('public.loan_seq')::text, 6, '0')),
  member_id         uuid not null references public.members (id),
  product_id        uuid not null references public.loan_products (id),
  amount_cents      bigint   not null check (amount_cents > 0),
  term_months       smallint not null check (term_months between 1 and 120),
  interest_rate_pct numeric(5,2) not null default 0,     -- copied from the product when applied
  purpose           text,
  status            public.loan_status not null default 'pending',
  applied_via       public.channel_type not null default 'web',
  applied_at        timestamptz not null default now(),
  decided_by        uuid references public.profiles (id),
  decided_at        timestamptz,
  decision_note     text,
  updated_at        timestamptz not null default now(),
  check (status <> 'rejected' or decision_note is not null)
);
create index idx_loans_member on public.loans (member_id, applied_at desc);
create index idx_loans_status on public.loans (status);
create trigger trg_loans_updated before update on public.loans
  for each row execute function public.set_updated_at();
create trigger trg_loans_no_delete before delete on public.loans
  for each row execute function public.block_changes();

create table public.loan_disbursements (
  id            uuid primary key default gen_random_uuid(),
  loan_id       uuid not null unique references public.loans (id),
  member_id     uuid not null references public.members (id),
  amount_cents  bigint not null check (amount_cents > 0),
  method        public.payment_method not null default 'cash',
  reference     text,
  disbursed_by  uuid references public.profiles (id),
  disbursed_at  timestamptz not null default now()
);
create unique index uq_disbursement_reference on public.loan_disbursements (reference) where reference is not null;
create trigger trg_disbursements_immutable before update or delete on public.loan_disbursements
  for each row execute function public.block_changes();

create table public.repayment_schedules (
  id              uuid primary key default gen_random_uuid(),
  loan_id         uuid not null references public.loans (id),
  member_id       uuid not null references public.members (id),
  installment_no  smallint not null check (installment_no > 0),
  due_date        date not null,
  principal_cents bigint not null check (principal_cents >= 0),
  interest_cents  bigint not null check (interest_cents >= 0),
  due_cents       bigint generated always as (principal_cents + interest_cents) stored,
  unique (loan_id, installment_no)
);
create index idx_schedule_member_due on public.repayment_schedules (member_id, due_date);
create trigger trg_schedule_immutable before update or delete on public.repayment_schedules
  for each row execute function public.block_changes();

create table public.loan_repayments (
  id            uuid primary key default gen_random_uuid(),
  loan_id       uuid not null references public.loans (id),
  member_id     uuid not null references public.members (id),
  amount_cents  bigint not null check (amount_cents > 0),
  is_reversal   boolean not null default false,
  reverses_id   uuid unique references public.loan_repayments (id),
  method        public.payment_method not null default 'cash',
  reference     text,
  receipt_no    text not null unique
                  default ('RCP-' || lpad(nextval('public.receipt_seq')::text, 7, '0')),
  channel       public.channel_type not null default 'web',
  received_by   uuid references public.profiles (id),
  paid_at       timestamptz not null default now(),
  check (is_reversal = (reverses_id is not null))
);
create unique index uq_repayment_reference on public.loan_repayments (reference) where reference is not null;
create index idx_repayments_loan on public.loan_repayments (loan_id, paid_at);
create index idx_repayments_member on public.loan_repayments (member_id, paid_at desc);
create trigger trg_repayments_immutable before update or delete on public.loan_repayments
  for each row execute function public.block_changes();


-- ---------------------------------------------------------------------
-- 8. VIEWS: DERIVED BALANCES (NFR06). security_invoker = RLS still applies.
-- ---------------------------------------------------------------------

-- FR02 account balances
create view public.member_balances with (security_invoker = true) as
select m.id as member_id,
       m.membership_no,
       coalesce(sum(case st.txn_type
                      when 'contribution'          then  st.amount_cents
                      when 'withdrawal_reversal'   then  st.amount_cents
                      when 'withdrawal'            then -st.amount_cents
                      when 'contribution_reversal' then -st.amount_cents
                    end), 0)::bigint as deposits_cents
from public.members m
left join public.savings_transactions st on st.member_id = m.id
group by m.id, m.membership_no;

-- Installments with how much of each is paid. Repayments are applied to the
-- oldest installment first, so reversals need no extra bookkeeping.
create view public.loan_installment_status with (security_invoker = true) as
with paid as (
  select loan_id,
         coalesce(sum(case when is_reversal then -amount_cents else amount_cents end), 0) as net_paid
  from public.loan_repayments
  group by loan_id
),
s as (
  select rs.*,
         sum(rs.due_cents) over (partition by rs.loan_id order by rs.installment_no) as cum_due
  from public.repayment_schedules rs
),
x as (
  select s.id as installment_id, s.loan_id, s.member_id, s.installment_no, s.due_date, s.due_cents,
         least(s.due_cents, greatest(0, coalesce(p.net_paid, 0) - (s.cum_due - s.due_cents)))::bigint as paid_cents
  from s left join paid p on p.loan_id = s.loan_id
)
select x.*,
       (x.due_cents - x.paid_cents)::bigint as balance_cents,
       case
         when x.paid_cents >= x.due_cents then 'paid'
         when x.due_date < current_date    then 'overdue'
         when x.paid_cents > 0             then 'partial'
         else 'pending'
       end as status
from x;

-- Members in arrears (FR31, and blocks new borrowing)
create view public.member_arrears with (security_invoker = true) as
select member_id,
       count(*)::int               as overdue_installments,
       sum(balance_cents)::bigint  as overdue_cents,
       min(due_date)               as oldest_due_date
from public.loan_installment_status
where status = 'overdue'
group by member_id;

-- Outstanding amount per live loan
create view public.loan_balances with (security_invoker = true) as
select l.id as loan_id,
       l.loan_no,
       l.member_id,
       l.status,
       l.amount_cents as principal_cents,
       coalesce(sch.total_due, l.amount_cents)::bigint as total_due_cents,
       coalesce(p.net_paid, 0)::bigint as paid_cents,
       (case when l.status = 'approved' then l.amount_cents
             else greatest(0, coalesce(sch.total_due, l.amount_cents) - coalesce(p.net_paid, 0))
        end)::bigint as outstanding_cents
from public.loans l
left join (select loan_id, sum(due_cents) as total_due
           from public.repayment_schedules group by loan_id) sch on sch.loan_id = l.id
left join (select loan_id,
                  sum(case when is_reversal then -amount_cents else amount_cents end) as net_paid
           from public.loan_repayments group by loan_id) p on p.loan_id = l.id
where l.status in ('approved', 'disbursed');

-- FR05 account statement (amounts are always positive; entry_type says which way)
create view public.account_statement with (security_invoker = true) as
select member_id, created_at as entry_date, 'savings_' || txn_type::text as entry_type,
       amount_cents, receipt_no as reference
from public.savings_transactions
union all
select member_id, disbursed_at, 'loan_disbursement', amount_cents, reference
from public.loan_disbursements
union all
select member_id, paid_at,
       case when is_reversal then 'loan_repayment_reversal' else 'loan_repayment' end,
       amount_cents, receipt_no
from public.loan_repayments;


-- ---------------------------------------------------------------------
-- 9. BUSINESS FUNCTIONS
-- ---------------------------------------------------------------------

-- Cash a member may withdraw: deposits minus live loans minus other pending requests (FR06)
create or replace function public.available_withdrawal_cents(p_member uuid)
returns bigint language sql stable as $$
  select greatest(0,
    coalesce((select deposits_cents from public.member_balances where member_id = p_member), 0)
  - coalesce((select sum(outstanding_cents) from public.loan_balances where member_id = p_member), 0)
  - coalesce((select sum(amount_cents) from public.withdrawal_requests
              where member_id = p_member and status = 'pending'), 0)
  )::bigint
$$;

-- FR03 loan eligibility. Facility = deposits x multiplier - outstanding loans,
-- capped at the product ceiling.
create or replace function public.check_loan_eligibility(
  p_member uuid, p_product uuid, p_amount_cents bigint, p_term_months int)
returns table (eligible boolean, reason text, max_facility_cents bigint)
language plpgsql stable as $$
declare
  m        public.members;
  prod     public.loan_products;
  deposits bigint;
  owed     bigint;
  facility bigint;
begin
  select * into m from public.members where id = p_member;
  if not found then
    return query select false, 'Member not found', 0::bigint; return;
  end if;
  select * into prod from public.loan_products where id = p_product and is_active;
  if not found then
    return query select false, 'Loan product not available', 0::bigint; return;
  end if;

  deposits := coalesce((select deposits_cents from public.member_balances where member_id = p_member), 0);
  owed     := coalesce((select sum(outstanding_cents) from public.loan_balances where member_id = p_member), 0);
  facility := greatest(0, least(floor(deposits * prod.deposit_multiplier)::bigint - owed, prod.max_amount_cents));

  if m.status <> 'active' then
    return query select false, 'Member is not active', facility; return;
  end if;
  if not m.id_verified then
    return query select false, 'Member ID has not been verified', facility; return;
  end if;
  if exists (select 1 from public.member_arrears where member_id = p_member) then
    return query select false, 'Member has loan arrears', facility; return;
  end if;
  if p_term_months > prod.max_term_months then
    return query select false, 'Term is longer than the product allows', facility; return;
  end if;
  if p_amount_cents > prod.max_amount_cents then
    return query select false, 'Amount is above the product ceiling', facility; return;
  end if;
  if p_amount_cents > facility then
    return query select false, 'Amount is above the member borrowing limit', facility; return;
  end if;
  return query select true, 'Eligible', facility;
end $$;

-- Eligibility is enforced in the database, on apply (and again on approval below).
create or replace function public.loans_before_insert()
returns trigger language plpgsql as $$
declare r record;
begin
  select * into r from public.check_loan_eligibility(new.member_id, new.product_id, new.amount_cents, new.term_months);
  if not r.eligible then
    raise exception 'Loan not allowed: %', r.reason using errcode = 'check_violation';
  end if;
  new.interest_rate_pct := (select interest_rate_pct from public.loan_products where id = new.product_id);
  new.status := 'pending';
  return new;
end $$;
create trigger trg_loans_before_insert before insert on public.loans
  for each row execute function public.loans_before_insert();

-- Controls status changes (FR09, FR10). Only the credit officer decides.
create or replace function public.loans_before_update()
returns trigger language plpgsql as $$
declare r record;
begin
  if (new.member_id, new.product_id, new.amount_cents, new.term_months, new.interest_rate_pct, new.loan_no)
     is distinct from
     (old.member_id, old.product_id, old.amount_cents, old.term_months, old.interest_rate_pct, old.loan_no) then
    raise exception 'Loan terms cannot be changed after application';
  end if;

  if new.status = old.status then
    return new;
  end if;

  if old.status = 'pending' and new.status in ('approved', 'rejected') then
    if auth.uid() is not null and public.auth_role() is distinct from 'credit_officer' then
      raise exception 'Only a credit officer can approve or reject loans';
    end if;
    if new.status = 'approved' then
      select * into r from public.check_loan_eligibility(new.member_id, new.product_id, new.amount_cents, new.term_months);
      if not r.eligible then
        raise exception 'Cannot approve: %', r.reason using errcode = 'check_violation';
      end if;
    end if;
    new.decided_by := auth.uid();
    new.decided_at := now();
  elsif (old.status = 'approved'  and new.status = 'disbursed')
     or (old.status = 'disbursed' and new.status = 'closed')
     or (old.status = 'closed'    and new.status = 'disbursed') then
    null;  -- set by the disbursement / repayment triggers
  else
    raise exception 'Loan cannot move from % to %', old.status, new.status;
  end if;
  return new;
end $$;
create trigger trg_loans_before_update before update on public.loans
  for each row execute function public.loans_before_update();

-- FR12 disbursement
create or replace function public.disbursement_before_insert()
returns trigger language plpgsql as $$
declare l public.loans;
begin
  select * into l from public.loans where id = new.loan_id for update;
  if l.status <> 'approved' then
    raise exception 'Only an approved loan can be disbursed';
  end if;
  if new.amount_cents <> l.amount_cents then
    raise exception 'Disbursement must equal the approved amount';
  end if;
  new.member_id := l.member_id;
  new.disbursed_by := coalesce(new.disbursed_by, auth.uid());
  return new;
end $$;
create trigger trg_disbursement_before_insert before insert on public.loan_disbursements
  for each row execute function public.disbursement_before_insert();

create or replace function public.disbursement_after_insert()
returns trigger language plpgsql as $$
begin
  update public.loans set status = 'disbursed' where id = new.loan_id;
  return null;
end $$;
create trigger trg_disbursement_after_insert after insert on public.loan_disbursements
  for each row execute function public.disbursement_after_insert();

-- FR11 repayment schedule: reducing balance, equal monthly installments,
-- last installment absorbs rounding. First due date is one month after p_start.
create or replace function public.generate_repayment_schedule(p_loan uuid, p_start date default current_date)
returns int language plpgsql as $$
declare
  l         public.loans;
  r         numeric;
  n         int;
  pmt       bigint;
  bal       bigint;
  intr      bigint;
  prin      bigint;
  i         int;
begin
  select * into l from public.loans where id = p_loan;
  if not found then raise exception 'Loan not found'; end if;
  if l.status <> 'disbursed' then
    raise exception 'A schedule can only be generated for a disbursed loan';
  end if;
  if exists (select 1 from public.repayment_schedules where loan_id = p_loan) then
    raise exception 'A schedule already exists for this loan';
  end if;

  n := l.term_months;
  r := l.interest_rate_pct / 100 / 12;
  if r = 0 then
    pmt := round(l.amount_cents::numeric / n);
  else
    pmt := round(l.amount_cents * r / (1 - power(1 + r, -n)));
  end if;

  bal := l.amount_cents;
  for i in 1..n loop
    intr := round(bal * r);
    if i = n then
      prin := bal;
    else
      prin := least(bal, pmt - intr);
    end if;
    insert into public.repayment_schedules (loan_id, member_id, installment_no, due_date, principal_cents, interest_cents)
    values (p_loan, l.member_id, i, (p_start + make_interval(months => i))::date, prin, intr);
    bal := bal - prin;
  end loop;
  return n;
end $$;

-- FR04 / FR13 repayments
create or replace function public.repayment_before_insert()
returns trigger language plpgsql as $$
declare
  l   public.loans;
  o   public.loan_repayments;
  due bigint;
  net bigint;
begin
  select * into l from public.loans where id = new.loan_id for update;
  if not found then raise exception 'Loan not found'; end if;
  new.member_id := l.member_id;
  new.received_by := coalesce(new.received_by, auth.uid());

  select coalesce(sum(case when is_reversal then -amount_cents else amount_cents end), 0) into net
  from public.loan_repayments where loan_id = new.loan_id;

  if new.is_reversal then
    select * into o from public.loan_repayments where id = new.reverses_id;
    if not found or o.is_reversal or o.loan_id <> new.loan_id or o.amount_cents <> new.amount_cents then
      raise exception 'A reversal must match an earlier repayment on the same loan and amount';
    end if;
  else
    if l.status <> 'disbursed' then
      raise exception 'Repayments can only be posted to a disbursed loan';
    end if;
    due := coalesce((select sum(due_cents) from public.repayment_schedules where loan_id = new.loan_id), l.amount_cents);
    if new.amount_cents > due - net then
      raise exception 'Repayment is more than the outstanding balance';
    end if;
  end if;
  return new;
end $$;
create trigger trg_repayment_before_insert before insert on public.loan_repayments
  for each row execute function public.repayment_before_insert();

-- Close the loan when fully paid; reopen it if a reversal brings a balance back
create or replace function public.repayment_after_insert()
returns trigger language plpgsql as $$
declare
  due bigint;
  net bigint;
  st  public.loan_status;
begin
  select status into st from public.loans where id = new.loan_id;
  due := coalesce((select sum(due_cents) from public.repayment_schedules where loan_id = new.loan_id),
                  (select amount_cents from public.loans where id = new.loan_id));
  select coalesce(sum(case when is_reversal then -amount_cents else amount_cents end), 0) into net
  from public.loan_repayments where loan_id = new.loan_id;

  if st = 'disbursed' and net >= due then
    update public.loans set status = 'closed' where id = new.loan_id;
  elsif st = 'closed' and net < due then
    update public.loans set status = 'disbursed' where id = new.loan_id;
  end if;
  return null;
end $$;
create trigger trg_repayment_after_insert after insert on public.loan_repayments
  for each row execute function public.repayment_after_insert();

-- FR06 withdrawal limit, checked when the request is made
create or replace function public.withdrawal_before_insert()
returns trigger language plpgsql as $$
begin
  if not exists (select 1 from public.members where id = new.member_id and status = 'active') then
    raise exception 'Member is not active';
  end if;
  if new.amount_cents > public.available_withdrawal_cents(new.member_id) then
    raise exception 'Amount is above the withdrawable balance' using errcode = 'check_violation';
  end if;
  new.status := 'pending';
  return new;
end $$;
create trigger trg_withdrawal_before_insert before insert on public.withdrawal_requests
  for each row execute function public.withdrawal_before_insert();

create or replace function public.withdrawal_before_update()
returns trigger language plpgsql as $$
begin
  if (new.member_id, new.amount_cents) is distinct from (old.member_id, old.amount_cents) then
    raise exception 'Withdrawal amount cannot be changed';
  end if;
  if old.status <> 'pending' and new.status is distinct from old.status then
    raise exception 'This withdrawal has already been decided';
  end if;
  if new.status = 'rejected' and old.status = 'pending' then
    new.processed_by := auth.uid();
    new.processed_at := now();
    if new.decision_note is null then
      raise exception 'Give a reason for rejecting the withdrawal';
    end if;
  end if;
  return new;
end $$;
create trigger trg_withdrawal_before_update before update on public.withdrawal_requests
  for each row execute function public.withdrawal_before_update();

-- FR14 process a withdrawal in one atomic step: ledger entry + request update + receipt
create or replace function public.process_withdrawal(p_request uuid)
returns public.withdrawal_requests language plpgsql as $$
declare
  w   public.withdrawal_requests;
  txn public.savings_transactions;
begin
  if auth.uid() is not null and public.auth_role() is distinct from 'credit_officer' then
    raise exception 'Only a credit officer can process withdrawals';
  end if;
  select * into w from public.withdrawal_requests where id = p_request for update;
  if not found then raise exception 'Withdrawal request not found'; end if;
  if w.status <> 'pending' then raise exception 'Withdrawal is already %', w.status; end if;

  -- this request is itself pending, so add it back before comparing
  if w.amount_cents > public.available_withdrawal_cents(w.member_id) + w.amount_cents then
    raise exception 'Amount is above the withdrawable balance';
  end if;

  insert into public.savings_transactions (member_id, txn_type, amount_cents, method, recorded_by, channel, narration)
  values (w.member_id, 'withdrawal', w.amount_cents, 'cash', auth.uid(), 'web', 'Withdrawal request ' || w.id)
  returning * into txn;

  update public.withdrawal_requests
     set status = 'processed', processed_by = auth.uid(), processed_at = now(),
         savings_txn_id = txn.id, receipt_no = txn.receipt_no
   where id = p_request
  returning * into w;
  return w;
end $$;

-- ---------------------------------------------------------------------
-- 10. CHANNEL, NOTIFICATION AND LOG TABLES (FR25-FR29, FR30-FR31)
-- ---------------------------------------------------------------------
create table public.sms_notifications (
  id                  uuid primary key default gen_random_uuid(),
  member_id           uuid references public.members (id),
  phone               text not null,
  message_type        public.sms_type not null,
  message             text not null,
  period_month        date,
  status              public.sms_status not null default 'queued',
  provider_message_id text,
  error_message       text,
  created_at          timestamptz not null default now(),
  sent_at             timestamptz,
  delivered_at        timestamptz
);
create index idx_sms_member on public.sms_notifications (member_id, message_type, created_at desc);
create index idx_sms_provider on public.sms_notifications (provider_message_id);
create unique index uq_sms_reminder_per_period
  on public.sms_notifications (member_id, period_month)
  where message_type = 'contribution_reminder';

create table public.ussd_sessions (          -- FR27: one row per USSD request
  id             uuid primary key default gen_random_uuid(),
  session_id     text not null,
  phone          text not null,
  service_code   text,
  user_input     text,
  menu_level     smallint not null default 0 check (menu_level between 0 and 3),   -- NFR04
  response_text  text,
  session_ended  boolean not null default false,
  member_id      uuid references public.members (id),
  created_at     timestamptz not null default now()
);
create index idx_ussd_session on public.ussd_sessions (session_id, created_at);

create table public.gateway_callbacks (      -- FR28, FR29
  id           uuid primary key default gen_random_uuid(),
  source       text not null check (source in ('ussd', 'sms_delivery', 'other')),
  payload      jsonb not null,
  processed    boolean not null default false,
  error_message text,
  received_at  timestamptz not null default now()
);
create index idx_callbacks_unprocessed on public.gateway_callbacks (received_at) where not processed;

create table public.login_records (          -- FR01
  id          uuid primary key default gen_random_uuid(),
  profile_id  uuid references public.profiles (id),
  channel     public.channel_type not null default 'web',
  success     boolean not null,
  ip_address  inet,
  user_agent  text,
  created_at  timestamptz not null default now()
);
create index idx_login_profile on public.login_records (profile_id, created_at desc);
create trigger trg_login_immutable before update or delete on public.login_records
  for each row execute function public.block_changes();

-- Balance enquiries, statement requests, file access (FR02, FR05, FR08)
create table public.enquiry_log (
  id            uuid primary key default gen_random_uuid(),
  member_id     uuid not null references public.members (id),
  enquiry_type  public.enquiry_type not null,
  channel       public.channel_type not null default 'web',
  performed_by  uuid references public.profiles (id),
  statement_from date,
  statement_to   date,
  created_at    timestamptz not null default now()
);
create index idx_enquiry_member on public.enquiry_log (member_id, created_at desc);


-- FR30 members who should get a contribution reminder (call from a daily job)
create or replace function public.members_due_for_contribution_reminder(p_days_before int default 3)
returns table (member_id uuid, full_name text, phone text, amount_due_cents bigint, due_date date, period_month date)
language sql stable as $$
  with pol as (
    select * from public.contribution_policy where is_active limit 1
  ),
  per as (
    select date_trunc('month', current_date)::date as pm
  )
  select m.id, m.full_name, m.phone, pol.monthly_amount_cents,
         (per.pm + (pol.due_day - 1))::date, per.pm
  from public.members m
  cross join pol
  cross join per
  where m.status = 'active'
    and current_date >= (per.pm + (pol.due_day - 1)) - p_days_before
    and coalesce((select sum(case st.txn_type when 'contribution' then st.amount_cents
                                              when 'contribution_reversal' then -st.amount_cents else 0 end)
                  from public.savings_transactions st
                  where st.member_id = m.id and st.period_month = per.pm), 0) < pol.monthly_amount_cents
    and not exists (select 1 from public.sms_notifications n
                    where n.member_id = m.id and n.message_type = 'contribution_reminder'
                      and n.period_month = per.pm)
$$;

-- FR31 members in arrears who have not been alerted in the last p_repeat_days
create or replace function public.members_due_for_arrears_alert(p_repeat_days int default 7)
returns table (member_id uuid, full_name text, phone text, overdue_cents bigint, oldest_due_date date)
language sql stable as $$
  select m.id, m.full_name, m.phone, a.overdue_cents, a.oldest_due_date
  from public.member_arrears a
  join public.members m on m.id = a.member_id
  where m.status = 'active'
    and not exists (select 1 from public.sms_notifications n
                    where n.member_id = m.id and n.message_type = 'arrears_alert'
                      and n.created_at > now() - make_interval(days => p_repeat_days))
$$;


-- ---------------------------------------------------------------------
-- 11. ADMINISTRATION: AUDIT, REPORTS, BACKUPS (FR24-FR26)
-- ---------------------------------------------------------------------
create table public.audit_logs (
  id          bigint generated always as identity primary key,
  actor_id    uuid,
  action      text   not null,          -- INSERT / UPDATE / DELETE or an app event name
  table_name  text,
  record_id   text,
  old_data    jsonb,
  new_data    jsonb,
  created_at  timestamptz not null default now()
);
create index idx_audit_created on public.audit_logs (created_at desc);
create index idx_audit_table on public.audit_logs (table_name, record_id);

-- Append-only: no update, delete or truncate, even for service_role
create trigger trg_audit_immutable before update or delete on public.audit_logs
  for each row execute function public.block_changes();
create trigger trg_audit_no_truncate before truncate on public.audit_logs
  for each statement execute function public.block_changes();

create or replace function public.log_audit()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into public.audit_logs (actor_id, action, table_name, record_id, new_data)
    values (auth.uid(), tg_op, tg_table_name, to_jsonb(new)->>'id', to_jsonb(new));
  elsif tg_op = 'UPDATE' then
    insert into public.audit_logs (actor_id, action, table_name, record_id, old_data, new_data)
    values (auth.uid(), tg_op, tg_table_name, to_jsonb(new)->>'id', to_jsonb(old), to_jsonb(new));
  else
    insert into public.audit_logs (actor_id, action, table_name, record_id, old_data)
    values (auth.uid(), tg_op, tg_table_name, to_jsonb(old)->>'id', to_jsonb(old));
  end if;
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array[
    'profiles', 'members', 'contribution_policy', 'loan_products', 'savings_transactions',
    'withdrawal_requests', 'loans', 'loan_disbursements', 'loan_repayments'
  ] loop
    execute format(
      'create trigger trg_audit_%1$s after insert or update or delete on public.%1$s
         for each row execute function public.log_audit()', t);
  end loop;
end $$;

create table public.system_reports (
  id            uuid primary key default gen_random_uuid(),
  report_type   public.report_type not null,
  parameters    jsonb not null default '{}'::jsonb,
  result        jsonb,
  generated_by  uuid references public.profiles (id),
  generated_at  timestamptz not null default now()
);

create table public.backup_schedule (
  id          uuid primary key default gen_random_uuid(),
  frequency   public.backup_frequency not null default 'daily',
  run_time    time not null default '02:00',
  is_active   boolean not null default true,
  set_by      uuid references public.profiles (id),
  created_at  timestamptz not null default now()
);
create unique index uq_backup_schedule_one_active on public.backup_schedule ((true)) where is_active;

create table public.backup_records (
  id            uuid primary key default gen_random_uuid(),
  status        public.backup_status not null default 'scheduled',
  started_at    timestamptz,
  completed_at  timestamptz,
  size_bytes    bigint check (size_bytes is null or size_bytes >= 0),
  location      text,
  notes         text,
  created_at    timestamptz not null default now()
);


-- ---------------------------------------------------------------------
-- 12. NEW AUTH USER -> PROFILE
-- New accounts start INACTIVE with role 'member'. The server (service_role)
-- or the System Administrator activates them and sets the role.
-- Turn OFF public sign-ups in Authentication > Providers > Email.
-- ---------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, phone, role, is_active)
  values (new.id,
          coalesce(new.raw_user_meta_data->>'full_name', split_part(coalesce(new.email, 'new user'), '@', 1)),
          new.raw_user_meta_data->>'phone',
          'member',
          false);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();


-- ---------------------------------------------------------------------
-- 13. ROW LEVEL SECURITY
-- The Next.js server using the service_role key bypasses RLS. Use it only
-- in server code, for Africa's Talking callbacks, cron jobs and creating
-- user/member logins.
-- ---------------------------------------------------------------------
alter table public.profiles             enable row level security;
alter table public.members              enable row level security;
alter table public.contribution_policy  enable row level security;
alter table public.loan_products        enable row level security;
alter table public.savings_transactions enable row level security;
alter table public.withdrawal_requests  enable row level security;
alter table public.loans                enable row level security;
alter table public.loan_disbursements   enable row level security;
alter table public.repayment_schedules  enable row level security;
alter table public.loan_repayments      enable row level security;
alter table public.sms_notifications    enable row level security;
alter table public.ussd_sessions        enable row level security;
alter table public.gateway_callbacks    enable row level security;
alter table public.login_records        enable row level security;
alter table public.enquiry_log          enable row level security;
alter table public.audit_logs           enable row level security;
alter table public.system_reports       enable row level security;
alter table public.backup_schedule      enable row level security;
alter table public.backup_records       enable row level security;

-- profiles: own row; system administrator manages users and roles (FR21-FR23)
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.auth_role() = 'system_admin');
create policy profiles_insert on public.profiles for insert to authenticated
  with check (public.auth_role() = 'system_admin');
create policy profiles_update on public.profiles for update to authenticated
  using (public.auth_role() = 'system_admin') with check (public.auth_role() = 'system_admin');

-- members: a member sees only themselves; credit officer reads; SACCO admin registers (FR15-FR18)
create policy members_select on public.members for select to authenticated
  using (profile_id = auth.uid() or public.auth_role() in ('credit_officer', 'sacco_admin'));
create policy members_insert on public.members for insert to authenticated
  with check (public.auth_role() = 'sacco_admin');
create policy members_update on public.members for update to authenticated
  using (public.auth_role() = 'sacco_admin') with check (public.auth_role() = 'sacco_admin');

-- policy tables: everyone signed in can read; SACCO admin changes (FR19, FR20)
create policy contribution_policy_select on public.contribution_policy for select to authenticated using (true);
create policy contribution_policy_write  on public.contribution_policy for all to authenticated
  using (public.auth_role() = 'sacco_admin') with check (public.auth_role() = 'sacco_admin');
create policy loan_products_select on public.loan_products for select to authenticated using (true);
create policy loan_products_write  on public.loan_products for all to authenticated
  using (public.auth_role() = 'sacco_admin') with check (public.auth_role() = 'sacco_admin');

-- savings: own rows; credit officer posts. Member-initiated payments go through the server.
create policy savings_select on public.savings_transactions for select to authenticated
  using (member_id = public.current_member_id() or public.auth_role() = 'credit_officer');
create policy savings_insert on public.savings_transactions for insert to authenticated
  with check (public.auth_role() = 'credit_officer');

-- withdrawals
create policy withdrawals_select on public.withdrawal_requests for select to authenticated
  using (member_id = public.current_member_id() or public.auth_role() = 'credit_officer');
create policy withdrawals_insert on public.withdrawal_requests for insert to authenticated
  with check (member_id = public.current_member_id());
create policy withdrawals_update on public.withdrawal_requests for update to authenticated
  using (public.auth_role() = 'credit_officer') with check (public.auth_role() = 'credit_officer');

-- loans: members apply for themselves; only the credit officer decides
create policy loans_select on public.loans for select to authenticated
  using (member_id = public.current_member_id() or public.auth_role() in ('credit_officer', 'sacco_admin'));
create policy loans_insert on public.loans for insert to authenticated
  with check (member_id = public.current_member_id() and status = 'pending');
create policy loans_update on public.loans for update to authenticated
  using (public.auth_role() = 'credit_officer') with check (public.auth_role() = 'credit_officer');

create policy disbursements_select on public.loan_disbursements for select to authenticated
  using (member_id = public.current_member_id() or public.auth_role() = 'credit_officer');
create policy disbursements_insert on public.loan_disbursements for insert to authenticated
  with check (public.auth_role() = 'credit_officer');

create policy schedules_select on public.repayment_schedules for select to authenticated
  using (member_id = public.current_member_id() or public.auth_role() = 'credit_officer');
create policy schedules_insert on public.repayment_schedules for insert to authenticated
  with check (public.auth_role() = 'credit_officer');

create policy repayments_select on public.loan_repayments for select to authenticated
  using (member_id = public.current_member_id() or public.auth_role() = 'credit_officer');
create policy repayments_insert on public.loan_repayments for insert to authenticated
  with check (public.auth_role() = 'credit_officer');

-- notifications, enquiries
create policy sms_select on public.sms_notifications for select to authenticated
  using (member_id = public.current_member_id()
         or public.auth_role() in ('credit_officer', 'sacco_admin', 'system_admin'));
create policy enquiry_select on public.enquiry_log for select to authenticated
  using (member_id = public.current_member_id() or public.auth_role() in ('credit_officer', 'system_admin'));
create policy enquiry_insert on public.enquiry_log for insert to authenticated
  with check (performed_by = auth.uid());

-- system administration: no policy = no access except service_role
create policy login_records_select on public.login_records for select to authenticated
  using (profile_id = auth.uid() or public.auth_role() = 'system_admin');
create policy ussd_select      on public.ussd_sessions    for select to authenticated using (public.auth_role() = 'system_admin');
create policy callbacks_select on public.gateway_callbacks for select to authenticated using (public.auth_role() = 'system_admin');
create policy audit_select     on public.audit_logs       for select to authenticated using (public.auth_role() = 'system_admin');
create policy reports_all      on public.system_reports   for all to authenticated
  using (public.auth_role() = 'system_admin') with check (public.auth_role() = 'system_admin');
create policy backup_schedule_all on public.backup_schedule for all to authenticated
  using (public.auth_role() = 'system_admin') with check (public.auth_role() = 'system_admin');
create policy backup_records_all on public.backup_records for all to authenticated
  using (public.auth_role() = 'system_admin') with check (public.auth_role() = 'system_admin');


-- ---------------------------------------------------------------------
-- 14. PRIVILEGES
-- ---------------------------------------------------------------------
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke all on all functions in schema public from anon;
revoke update, delete, truncate on public.audit_logs from authenticated, anon;
revoke update, delete, truncate on public.savings_transactions, public.loan_repayments,
       public.loan_disbursements, public.repayment_schedules, public.login_records
  from authenticated, anon;


-- ---------------------------------------------------------------------
-- 15. STARTER DATA (placeholders: change to match the SACCO's real policy)
-- ---------------------------------------------------------------------
insert into public.contribution_policy (monthly_amount_cents, due_day, late_penalty_cents)
values (100000, 5, 5000);          -- KES 1,000 due on the 5th, KES 50 late penalty

insert into public.loan_products (name, interest_rate_pct, deposit_multiplier, max_amount_cents, max_term_months)
values ('Normal Loan',    12.00, 3, 30000000, 24),   -- up to KES 300,000
       ('Emergency Loan', 10.00, 1,  5000000,  6);   -- up to KES  50,000

insert into public.backup_schedule (frequency, run_time) values ('daily', '02:00');

-- To create your first System Administrator: add a user in Authentication >
-- Users, then run:
--   update public.profiles set role = 'system_admin', is_active = true
--   where id = '<that user''s uuid>';