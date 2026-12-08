alter table public.llm_operation_metrics
  add column if not exists request_id uuid;

comment on column public.llm_operation_metrics.request_id is
  'Joins privacy-minimized model metrics to llm_request_traces. Nullable for records created before tracing.';

create index if not exists llm_operation_metrics_request_id_idx
  on public.llm_operation_metrics (request_id)
  where request_id is not null;

create table if not exists public.llm_request_traces (
  request_id uuid primary key,
  trace_source text not null check (trace_source in ('operational', 'synthetic')),
  feature text not null check (feature in ('style_tagging', 'chat')),
  requested_at timestamptz not null,
  safe_input jsonb not null check (jsonb_typeof(safe_input) = 'object'),
  steps jsonb not null check (jsonb_typeof(steps) = 'array'),
  safe_output jsonb not null check (jsonb_typeof(safe_output) = 'object'),
  model text check (model is null or char_length(model) between 1 and 120),
  prompt_version text not null check (char_length(prompt_version) between 1 and 80),
  release_git_sha text check (release_git_sha is null or release_git_sha ~ '^[0-9a-f]{7,64}$'),
  latency_ms integer not null check (latency_ms >= 0),
  error boolean not null,
  error_type text check (error_type is null or char_length(error_type) between 1 and 80),
  recorded_at timestamptz not null default now(),
  constraint llm_request_traces_error_shape check (
    (error and error_type is not null) or (not error and error_type is null)
  )
);

comment on table public.llm_request_traces is
  'Allowlisted, privacy-minimized request traces. Never stores raw prompts, chat answers, image data or paths, URLs, credentials, or raw user identifiers.';
comment on column public.llm_request_traces.trace_source is
  'operational for normal product traffic; synthetic only when the server validates the dedicated trace token.';

create index if not exists llm_request_traces_requested_at_idx
  on public.llm_request_traces (requested_at desc, request_id);
create index if not exists llm_request_traces_source_feature_idx
  on public.llm_request_traces (trace_source, feature, requested_at desc);

alter table public.llm_request_traces enable row level security;
revoke all on table public.llm_request_traces from anon, authenticated;
grant select, insert on table public.llm_request_traces to service_role;
