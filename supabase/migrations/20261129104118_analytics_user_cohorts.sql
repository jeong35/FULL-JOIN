-- Server-managed analytics cohorts. Existing Auth users intentionally remain
-- unclassified until an operator assigns a cohort with evidence.
create table public.analytics_user_cohorts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  cohort text not null check (cohort in ('participant', 'team', 'synthetic', 'unclassified')),
  updated_at timestamptz not null default now()
);

alter table public.analytics_user_cohorts enable row level security;
revoke all on table public.analytics_user_cohorts from public, anon, authenticated;
grant select, insert, update, delete on table public.analytics_user_cohorts to service_role;

comment on table public.analytics_user_cohorts is
  'Service-role-only beta analytics classification keyed by Auth UUID. Missing rows are treated as unclassified.';

-- Auto-signup is the only flow with enough evidence to classify a new account
-- automatically. Manual/legacy provisioning remains unclassified.
create or replace function public.provision_beta_signup_account(
  p_auth_user_id uuid,
  p_nickname_normalized text,
  p_nickname_display text,
  p_pin text,
  p_global_limit integer
)
returns void
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_auto_signup_count integer;
begin
  if auth.role() <> 'service_role' then
    raise exception 'service_role_required';
  end if;
  if p_global_limit not between 1 and 10000 then
    raise exception 'invalid_beta_signup_limit';
  end if;

  perform singleton
  from public.beta_auto_signup_lock
  where singleton = true
  for update;

  select count(*) into v_auto_signup_count
  from public.beta_auto_signup_accounts;
  if v_auto_signup_count >= p_global_limit then
    raise exception using
      errcode = 'P0001',
      message = 'beta_signup_capacity_reached';
  end if;

  perform public.provision_beta_account(
    p_auth_user_id,
    p_nickname_normalized,
    p_nickname_display,
    p_pin
  );
  insert into public.beta_auto_signup_accounts (auth_user_id)
  values (p_auth_user_id);
  insert into public.analytics_user_cohorts (user_id, cohort)
  values (p_auth_user_id, 'participant')
  on conflict (user_id) do nothing;
  update public.beta_auto_signup_lock set updated_at = now() where singleton = true;
end;
$$;

revoke all on function public.provision_beta_signup_account(uuid, text, text, text, integer)
  from public, anon, authenticated;
grant execute on function public.provision_beta_signup_account(uuid, text, text, text, integer)
  to service_role;
