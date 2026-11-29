-- Persistent, service-role-only throttling for the public nickname+PIN boundary.
-- Keys are server-peppered SHA-256 digests; raw addresses and nicknames are not stored.

create table public.beta_auth_rate_limits (
  scope text not null check (scope in ('network_login', 'nickname_login', 'network_signup')),
  key_hash text not null check (key_hash ~ '^[0-9a-f]{64}$'),
  window_started_at timestamptz not null default now(),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  blocked_until timestamptz,
  updated_at timestamptz not null default now(),
  primary key (scope, key_hash)
);

alter table public.beta_auth_rate_limits enable row level security;
revoke all on table public.beta_auth_rate_limits from public, anon, authenticated;
grant all on table public.beta_auth_rate_limits to service_role;

create index beta_auth_rate_limits_updated_at_idx
  on public.beta_auth_rate_limits (updated_at);

create or replace function public.consume_beta_auth_rate_limit(
  p_scope text,
  p_key_hash text,
  p_limit integer,
  p_window_seconds integer,
  p_block_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.beta_auth_rate_limits%rowtype;
  v_now timestamptz := now();
  v_next_count integer;
  v_blocked_until timestamptz;
begin
  if auth.role() <> 'service_role' then
    raise exception 'service_role_required';
  end if;
  if p_scope not in ('network_login', 'nickname_login', 'network_signup')
    or p_key_hash !~ '^[0-9a-f]{64}$'
    or p_limit not between 1 and 1000
    or p_window_seconds not between 1 and 86400
    or p_block_seconds not between 1 and 86400 then
    raise exception 'invalid_beta_auth_rate_limit';
  end if;

  insert into public.beta_auth_rate_limits (scope, key_hash)
  values (p_scope, p_key_hash)
  on conflict (scope, key_hash) do nothing;

  select * into v_row
  from public.beta_auth_rate_limits
  where scope = p_scope and key_hash = p_key_hash
  for update;

  if v_row.blocked_until is not null and v_row.blocked_until > v_now then
    return false;
  end if;

  if v_row.window_started_at <= v_now - make_interval(secs => p_window_seconds) then
    v_next_count := 1;
  else
    v_next_count := v_row.attempt_count + 1;
  end if;
  v_blocked_until := case
    when v_next_count > p_limit then v_now + make_interval(secs => p_block_seconds)
    else null
  end;

  update public.beta_auth_rate_limits
  set window_started_at = case
        when v_row.window_started_at <= v_now - make_interval(secs => p_window_seconds) then v_now
        else v_row.window_started_at
      end,
      attempt_count = v_next_count,
      blocked_until = v_blocked_until,
      updated_at = v_now
  where scope = p_scope and key_hash = p_key_hash;

  return v_blocked_until is null;
end;
$$;

revoke all on function public.consume_beta_auth_rate_limit(text, text, integer, integer, integer)
  from public, anon, authenticated;
grant execute on function public.consume_beta_auth_rate_limit(text, text, integer, integer, integer)
  to service_role;

comment on table public.beta_auth_rate_limits is
  'Private Beta login/signup throttling. Stores only server-peppered request key digests.';

-- Auto-signup capacity is counted separately from manually provisioned beta accounts.
-- A singleton row provides a transaction lock shared by every Edge Function instance.
create table public.beta_auto_signup_accounts (
  auth_user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.beta_auto_signup_lock (
  singleton boolean primary key default true check (singleton),
  updated_at timestamptz not null default now()
);

insert into public.beta_auto_signup_lock (singleton) values (true);

alter table public.beta_auto_signup_accounts enable row level security;
alter table public.beta_auto_signup_lock enable row level security;
revoke all on table public.beta_auto_signup_accounts, public.beta_auto_signup_lock
  from public, anon, authenticated;
grant all on table public.beta_auto_signup_accounts, public.beta_auto_signup_lock
  to service_role;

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
  update public.beta_auto_signup_lock set updated_at = now() where singleton = true;
end;
$$;

revoke all on function public.provision_beta_signup_account(uuid, text, text, text, integer)
  from public, anon, authenticated;
grant execute on function public.provision_beta_signup_account(uuid, text, text, text, integer)
  to service_role;

comment on table public.beta_auto_signup_accounts is
  'Auth users created by demo auto-signup. Used for the environment-configurable global capacity.';
