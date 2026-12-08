BEGIN;
SELECT plan(10);

SELECT has_table('public', 'llm_request_traces', 'trace table exists');
SELECT ok(
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.llm_request_traces'::regclass),
  'trace table has RLS enabled'
);
SELECT ok(
  NOT has_table_privilege('anon', 'public.llm_request_traces', 'select,insert,update,delete'),
  'anon has no trace privileges'
);
SELECT ok(
  NOT has_table_privilege('authenticated', 'public.llm_request_traces', 'select,insert,update,delete'),
  'authenticated has no trace privileges'
);
SELECT ok(
  has_table_privilege('service_role', 'public.llm_request_traces', 'select'),
  'service role can select traces'
);
SELECT ok(
  has_table_privilege('service_role', 'public.llm_request_traces', 'insert'),
  'service role can insert traces'
);

SET LOCAL ROLE anon;
SELECT throws_ok(
  $$SELECT count(*) FROM public.llm_request_traces$$,
  '42501',
  NULL,
  'anon cannot read traces'
);
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$INSERT INTO public.llm_request_traces (
    request_id, trace_source, feature, requested_at, safe_input, steps, safe_output,
    prompt_version, latency_ms, error, error_type
  ) VALUES (
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'synthetic', 'chat', now(), '{}', '[]', '{}',
    'chat-response-v3', 1, false, NULL
  )$$,
  '42501',
  NULL,
  'authenticated cannot insert traces'
);
RESET ROLE;

SET LOCAL ROLE service_role;
SELECT lives_ok(
  $$INSERT INTO public.llm_request_traces (
    request_id, trace_source, feature, requested_at, safe_input, steps, safe_output,
    prompt_version, latency_ms, error, error_type
  ) VALUES (
    'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'synthetic', 'chat', now(), '{}', '[]', '{}',
    'chat-response-v3', 1, false, NULL
  )$$,
  'service role inserts a trace'
);
SELECT results_eq(
  $$SELECT trace_source FROM public.llm_request_traces WHERE request_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'$$,
  ARRAY['synthetic'::text],
  'service role reads the inserted trace'
);
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
