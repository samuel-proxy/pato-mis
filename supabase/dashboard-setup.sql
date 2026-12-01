-- Run this once in Supabase Dashboard > SQL Editor.
-- It extends the existing schema; it is not a CLI migration.

begin;

alter table public.profiles
  add column if not exists email text;

update public.profiles as p
   set email = u.email
  from auth.users as u
 where u.id = p.id
   and p.email is null;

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

drop policy if exists savings_select on public.savings_transactions;
create policy savings_select on public.savings_transactions for select to authenticated
  using (
    member_id = public.current_member_id()
    or public.auth_role() in ('credit_officer', 'sacco_admin', 'system_admin')
  );
drop policy if exists withdrawals_select on public.withdrawal_requests;
create policy withdrawals_select on public.withdrawal_requests for select to authenticated
  using (
    member_id = public.current_member_id()
    or public.auth_role() in ('credit_officer', 'sacco_admin', 'system_admin')
  );
drop policy if exists loans_select on public.loans;
create policy loans_select on public.loans for select to authenticated
  using (
    member_id = public.current_member_id()
    or public.auth_role() in ('credit_officer', 'sacco_admin', 'system_admin')
  );
drop policy if exists schedules_select on public.repayment_schedules;
create policy schedules_select on public.repayment_schedules for select to authenticated
  using (
    member_id = public.current_member_id()
    or public.auth_role() in ('credit_officer', 'sacco_admin', 'system_admin')
  );
drop policy if exists repayments_select on public.loan_repayments;
create policy repayments_select on public.loan_repayments for select to authenticated
  using (
    member_id = public.current_member_id()
    or public.auth_role() in ('credit_officer', 'sacco_admin', 'system_admin')
  );
drop policy if exists disbursements_select on public.loan_disbursements;
create policy disbursements_select on public.loan_disbursements for select to authenticated
  using (
    member_id = public.current_member_id()
    or public.auth_role() in ('credit_officer', 'sacco_admin', 'system_admin')
  );

drop policy if exists sms_insert_staff on public.sms_notifications;
create policy sms_insert_staff on public.sms_notifications for insert to authenticated
  with check (public.auth_role() in ('credit_officer', 'system_admin'));

drop policy if exists ussd_select on public.ussd_sessions;
create policy ussd_select on public.ussd_sessions for select to authenticated
  using (public.auth_role() in ('credit_officer', 'system_admin'));
drop policy if exists ussd_insert_staff on public.ussd_sessions;
create policy ussd_insert_staff on public.ussd_sessions for insert to authenticated
  with check (public.auth_role() in ('credit_officer', 'system_admin'));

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
grant select, update on public.profiles to authenticated;
grant select, insert on public.system_reports to authenticated;
grant select, insert, update on public.backup_schedule to authenticated;
grant select on public.backup_records, public.audit_logs to authenticated;
grant select, insert on public.savings_transactions to authenticated;
grant select, insert, update on public.withdrawal_requests, public.loans to authenticated;
grant select, insert on public.loan_disbursements, public.repayment_schedules,
  public.loan_repayments to authenticated;
grant select on public.sms_notifications, public.ussd_sessions to authenticated;
grant insert on public.sms_notifications, public.ussd_sessions to authenticated;
grant select on public.member_balances, public.loan_installment_status,
  public.member_arrears, public.loan_balances, public.account_statement
  to authenticated;

drop trigger if exists trg_audit_system_reports on public.system_reports;
create trigger trg_audit_system_reports
  after insert or update or delete on public.system_reports
  for each row execute function public.log_audit();

drop trigger if exists trg_audit_backup_schedule on public.backup_schedule;
create trigger trg_audit_backup_schedule
  after insert or update or delete on public.backup_schedule
  for each row execute function public.log_audit();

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

create or replace function public.manage_profile_access(
  p_user_id uuid,
  p_role public.user_role,
  p_is_active boolean
)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  current_target_role public.user_role;
begin
  if public.auth_role() is distinct from 'system_admin'::public.user_role then
    raise exception 'Only a system administrator can manage user access'
      using errcode = 'insufficient_privilege';
  end if;

  perform pg_advisory_xact_lock(hashtext('manage_active_system_admin'));

  select role into current_target_role
    from public.profiles
   where id = p_user_id
   for update;
  if not found then
    raise exception 'User profile not found';
  end if;

  if p_user_id = auth.uid()
     and (p_is_active is false or p_role <> 'system_admin'::public.user_role) then
    raise exception 'You cannot deactivate yourself or remove your system administrator role';
  end if;

  if current_target_role = 'system_admin'::public.user_role
     and (p_role <> 'system_admin'::public.user_role or p_is_active is false)
     and (select count(*) from public.profiles
           where role = 'system_admin' and is_active) <= 1 then
    raise exception 'At least one active system administrator must remain';
  end if;

  update public.profiles
     set role = p_role,
         is_active = p_is_active
   where id = p_user_id;
end;
$$;

revoke all on function public.manage_profile_access(uuid, public.user_role, boolean) from public;
grant execute on function public.manage_profile_access(uuid, public.user_role, boolean) to authenticated;

create or replace function public.set_backup_schedule(
  p_frequency public.backup_frequency,
  p_run_time time
)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  if public.auth_role() is distinct from 'system_admin'::public.user_role then
    raise exception 'Only a system administrator can update the backup schedule'
      using errcode = 'insufficient_privilege';
  end if;
  if p_frequency is null or p_run_time is null then
    raise exception 'Backup frequency and run time are required'
      using errcode = 'check_violation';
  end if;

  update public.backup_schedule set is_active = false where is_active;
  insert into public.backup_schedule (frequency, run_time, is_active, set_by)
  values (p_frequency, p_run_time, true, auth.uid());
end;
$$;

revoke all on function public.set_backup_schedule(public.backup_frequency, time) from public;
grant execute on function public.set_backup_schedule(public.backup_frequency, time) to authenticated;

create or replace function public.generate_system_report()
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  report_result jsonb;
  report_id uuid;
  report_time timestamptz;
begin
  if public.auth_role() is distinct from 'system_admin'::public.user_role then
    raise exception 'Only a system administrator can generate system reports'
      using errcode = 'insufficient_privilege';
  end if;

  select jsonb_build_object(
    'members', (select count(*) from public.members),
    'deposits_cents', (select coalesce(sum(deposits_cents), 0) from public.member_balances),
    'outstanding_cents', (
      select coalesce(sum(outstanding_cents), 0)
        from public.loan_balances
       where status in ('approved', 'disbursed')
    ),
    'repayments_cents', (
      select coalesce(sum(case when is_reversal then -amount_cents else amount_cents end), 0)
        from public.loan_repayments
    ),
    'pending_loans', (select count(*) from public.loans where status = 'pending'),
    'pending_withdrawals', (
      select count(*) from public.withdrawal_requests where status = 'pending'
    ),
    'members_in_arrears', (select count(*) from public.member_arrears)
  ) into report_result;

  insert into public.system_reports (report_type, result, generated_by)
  values ('other', report_result, auth.uid())
  returning id, generated_at into report_id, report_time;

  return jsonb_build_object(
    'id', report_id,
    'generated_at', report_time,
    'result', report_result
  );
end;
$$;

revoke all on function public.generate_system_report() from public;
grant execute on function public.generate_system_report() to authenticated;
revoke all on function public.process_withdrawal(uuid) from public;
grant execute on function public.process_withdrawal(uuid) to authenticated;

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
