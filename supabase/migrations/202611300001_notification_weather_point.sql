-- 코디 알림에 그 사람이 고른 지역 날씨를 쓰기 위한 위치(11/30, 알림 문구 시안 A: 날씨 + 오늘 입기 좋은 겉옷 종류).
-- 앱이 알림을 켜거나 시간 · 알림 받을 지역(마이 › 코디 알림)을 바꿀 때 그 지역의 위도 · 경도를 보내고, 서버는 소수 둘째 자리(약 1km)로 줄여 저장한다.
-- 위치가 없으면(예전 예약 · 위치 없이 보낸 요청) 예전 문구로 보낸다.
-- 여러 번 돌려도 같게(SQL Editor로 먼저 넣고 나중에 db push가 다시 돌려도 안전하게) if not exists · drop if exists만 쓴다.

alter table public.notification_schedules
  add column if not exists lat double precision,
  add column if not exists lon double precision;

alter table public.notification_schedules
  drop constraint if exists notification_schedules_point_check;
alter table public.notification_schedules
  add constraint notification_schedules_point_check check (
    (lat is null and lon is null)
    or (lat between 32.5 and 39 and lon between 124 and 132)
  );

-- 예전 함수(인자 6개)를 지우고 위치 인자 둘을 기본값 null로 더한 함수로 바꾼다.
-- 인자 6개로 부르는 예전 Edge Function도 그대로 동작한다(배포 순서: 이 migration → notifications 함수).
drop function if exists public.replace_notification_schedule(text, uuid, uuid, text, timestamptz, text);

create or replace function public.replace_notification_schedule(
  p_user text, p_subscription uuid, p_token uuid, p_look text, p_time timestamptz, p_timezone text,
  p_lat double precision default null, p_lon double precision default null
)
returns setof public.notification_schedules language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user, 0));
  if not exists(select 1 from notification_subscriptions where id=p_subscription and user_id=p_user and access_token=p_token and revoked_at is null) then
    raise exception 'subscription_not_found';
  end if;
  update notification_schedules set status='cancelled', updated_at=now() where user_id=p_user and status in ('pending','sending');
  return query insert into notification_schedules(user_id,subscription_id,look_id,scheduled_for,timezone,lat,lon)
    values(p_user,p_subscription,p_look,p_time,p_timezone,p_lat,p_lon) returning *;
end $$;

revoke all on function public.replace_notification_schedule(text,uuid,uuid,text,timestamptz,text,double precision,double precision) from public,anon,authenticated;
grant execute on function public.replace_notification_schedule(text,uuid,uuid,text,timestamptz,text,double precision,double precision) to service_role;

comment on column public.notification_schedules.lat is
  'Rounded (0.01°) latitude of the region chosen in the app, used only for the reminder weather text.';
