-- Run this once in Supabase Dashboard > SQL Editor.
-- It extends the existing schema; it is not a CLI migration.

begin;

create table if not exists public.sacco_settings (
  setting_key text primary key default 'global' check (setting_key = 'global'),
  deposit_multiplier numeric(4, 2) not null default 3 check (deposit_multiplier > 0),
  withdrawal_limit_pct numeric(5, 2) not null default 50
    check (withdrawal_limit_pct between 0 and 100),
  withdrawal_cap_cents bigint not null default 5000000 check (withdrawal_cap_cents > 0),
  updated_by uuid references public.profiles (id),
  updated_at timestamptz not null default now()
);

insert into public.sacco_settings (setting_key)
values ('global')
on conflict (setting_key) do nothing;

insert into public.contribution_policy (
  monthly_amount_cents,
  due_day,
  late_penalty_cents
)
select 100000, 5, 5000
where not exists (
  select 1 from public.contribution_policy where is_active
);

create table if not exists public.member_feedback (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members (id) on delete cascade,
  subject text not null check (length(btrim(subject)) > 0),
  message text not null check (length(btrim(message)) > 0),
  status text not null default 'open' check (status in ('open', 'reviewed')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles (id)
);

alter table public.sacco_settings enable row level security;
alter table public.member_feedback enable row level security;

drop policy if exists members_select on public.members;
create policy members_select on public.members for select to authenticated
  using (
    profile_id = auth.uid()
    or public.auth_role() in ('credit_officer', 'sacco_admin', 'system_admin')
  );
drop policy if exists members_insert on public.members;
create policy members_insert on public.members for insert to authenticated
  with check (public.auth_role() in ('sacco_admin', 'system_admin'));
drop policy if exists members_update on public.members;
create policy members_update on public.members for update to authenticated
  using (public.auth_role() in ('sacco_admin', 'system_admin'))
  with check (public.auth_role() in ('sacco_admin', 'system_admin'));

drop policy if exists loan_products_write on public.loan_products;
create policy loan_products_write on public.loan_products for all to authenticated
  using (public.auth_role() in ('sacco_admin', 'system_admin'))
  with check (public.auth_role() in ('sacco_admin', 'system_admin'));
drop policy if exists contribution_policy_write on public.contribution_policy;
create policy contribution_policy_write on public.contribution_policy for all to authenticated
  using (public.auth_role() in ('sacco_admin', 'system_admin'))
  with check (public.auth_role() in ('sacco_admin', 'system_admin'));

drop policy if exists sacco_settings_select on public.sacco_settings;
create policy sacco_settings_select on public.sacco_settings for select to authenticated
  using (true);
drop policy if exists sacco_settings_update on public.sacco_settings;
create policy sacco_settings_update on public.sacco_settings for update to authenticated
  using (public.auth_role() in ('sacco_admin', 'system_admin'))
  with check (public.auth_role() in ('sacco_admin', 'system_admin'));

drop policy if exists member_feedback_select on public.member_feedback;
create policy member_feedback_select on public.member_feedback for select to authenticated
  using (
    member_id = public.current_member_id()
    or public.auth_role() in ('sacco_admin', 'system_admin')
  );
drop policy if exists member_feedback_insert on public.member_feedback;
create policy member_feedback_insert on public.member_feedback for insert to authenticated
  with check (member_id = public.current_member_id());
drop policy if exists member_feedback_update on public.member_feedback;
create policy member_feedback_update on public.member_feedback for update to authenticated
  using (public.auth_role() in ('sacco_admin', 'system_admin'))
  with check (
    public.auth_role() in ('sacco_admin', 'system_admin')
    and (reviewed_by is null or reviewed_by = auth.uid())
  );

grant select, update on public.sacco_settings to authenticated;
grant select, insert, update on public.member_feedback to authenticated;
grant select, insert, update
  on public.members, public.loan_products, public.contribution_policy
  to authenticated;

create or replace function public.save_sacco_policy(
  p_monthly_amount_cents bigint,
  p_deposit_multiplier numeric,
  p_withdrawal_limit_pct numeric,
  p_withdrawal_cap_cents bigint
)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  if public.auth_role() is null
     or public.auth_role() not in ('sacco_admin', 'system_admin') then
    raise exception 'Only SACCO administrators can update these settings'
      using errcode = 'insufficient_privilege';
  end if;
  if p_monthly_amount_cents is null or p_monthly_amount_cents <= 0
     or p_deposit_multiplier is null or p_deposit_multiplier <= 0
     or p_withdrawal_limit_pct is null or p_withdrawal_limit_pct < 0
     or p_withdrawal_limit_pct > 100
     or p_withdrawal_cap_cents is null or p_withdrawal_cap_cents <= 0 then
    raise exception 'Invalid SACCO policy values' using errcode = 'check_violation';
  end if;

  update public.contribution_policy
     set monthly_amount_cents = p_monthly_amount_cents
   where is_active;
  if not found then
    raise exception 'No active contribution policy exists';
  end if;

  update public.sacco_settings
     set deposit_multiplier = p_deposit_multiplier,
         withdrawal_limit_pct = p_withdrawal_limit_pct,
         withdrawal_cap_cents = p_withdrawal_cap_cents,
         updated_by = auth.uid(),
         updated_at = now()
   where setting_key = 'global';
  if not found then
    raise exception 'The global SACCO settings row is missing';
  end if;

  update public.loan_products
     set deposit_multiplier = p_deposit_multiplier,
         updated_by = auth.uid()
   where is_active;
end;
$$;

revoke all on function public.save_sacco_policy(bigint, numeric, numeric, bigint) from public;
grant execute on function public.save_sacco_policy(bigint, numeric, numeric, bigint) to authenticated;

create or replace function public.available_withdrawal_cents(p_member uuid)
returns bigint
language sql
stable
set search_path = public
as $$
  with balance as (
    select coalesce(
      (select deposits_cents from public.member_balances where member_id = p_member), 0
    ) as deposits_cents,
    coalesce(
      (select sum(outstanding_cents) from public.loan_balances where member_id = p_member), 0
    ) as loan_balance_cents,
    coalesce(
      (select sum(amount_cents) from public.withdrawal_requests
        where member_id = p_member and status = 'pending'), 0
    ) as pending_withdrawal_cents
  )
  select least(
    greatest(0, balance.deposits_cents - balance.loan_balance_cents - balance.pending_withdrawal_cents),
    greatest(0, floor(balance.deposits_cents * settings.withdrawal_limit_pct / 100)::bigint),
    settings.withdrawal_cap_cents
  )::bigint
  from balance
  cross join public.sacco_settings as settings
  where settings.setting_key = 'global'
$$;

commit;
