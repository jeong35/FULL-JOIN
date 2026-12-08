select cron.schedule(
  'prune-llm-request-traces-30-days',
  '17 3 * * *',
  $$delete from public.llm_request_traces where recorded_at < now() - interval '30 days'$$
)
where not exists (
  select 1
  from cron.job
  where jobname = 'prune-llm-request-traces-30-days'
);

comment on table public.llm_request_traces is
  'Allowlisted, privacy-minimized request traces. Never stores raw prompts, chat answers, image data or paths, URLs, credentials, or raw user identifiers. Rows are retained for 30 days.';
