import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { EVENT_NAMES } from "../src/fulljoin/events.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const migrationUrl = new URL(
  "../supabase/migrations/20261130132823_align_user_events_event_name_check.sql",
  import.meta.url,
);

function quotedValues(source) {
  return [...source.matchAll(/'([a-z_]+)'/gu)].map((match) => match[1]);
}

function sortedUnique(values) {
  return [...new Set(values)].sort();
}

const serverNames = [...EVENT_NAMES];
const mobileSource = readFileSync(new URL("../mobile/src/data/events.ts", import.meta.url), "utf8");
const mobileArray = mobileSource.match(/export const EVENT_NAMES = \[([\s\S]*?)\] as const;/u)?.[1] ?? "";
const mobileNames = quotedValues(mobileArray);
const migrationSource = readFileSync(migrationUrl, "utf8");
const constraintArray = migrationSource.match(/check \(name = any \(array\[([\s\S]*?)\]::text\[\]\)\)/u)?.[1] ?? "";
const migrationNames = quotedValues(constraintArray);

assert.equal(serverNames.length, 113, "Unexpected canonical event count; update the DB contract intentionally.");
assert.deepEqual(mobileNames, serverNames, "Mobile and server event contracts differ.");
assert.deepEqual(migrationNames, serverNames, "Migration CHECK constraint and server event contracts differ.");
assert.equal(new Set(migrationNames).size, migrationNames.length, "Migration CHECK list contains duplicates.");
assert.match(migrationSource, /drop constraint if exists user_events_event_name_check/u);
assert.match(migrationSource, /add constraint user_events_event_name_check/u);
assert.match(migrationSource, /validate constraint user_events_event_name_check/u);
assert.match(migrationSource, /\nbegin;[\s\S]*commit;\s*$/u);

function localDatabaseContainer() {
  const output = execFileSync("docker", [
    "ps", "--filter", "name=supabase_db_full-join", "--format", "{{.Names}}",
  ], { cwd: root, encoding: "utf8" }).trim();
  const containers = output.split("\n").filter(Boolean);
  assert.equal(containers.length, 1, "Expected exactly one running full-join local Supabase database.");
  return containers[0];
}

function psql(container, sql) {
  return execFileSync("docker", [
    "exec", container, "psql", "-U", "postgres", "-d", "postgres", "-X", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-c", sql,
  ], { cwd: root, encoding: "utf8" }).trim();
}

if (process.argv.includes("--local-db")) {
  const container = localDatabaseContainer();
  const definition = psql(container, `
    select pg_get_constraintdef(oid)
    from pg_constraint
    where conrelid = 'public.user_events'::regclass
      and conname = 'user_events_event_name_check';
  `);
  const databaseNames = sortedUnique(quotedValues(definition));
  assert.deepEqual(databaseNames, sortedUnique(serverNames), "Applied DB CHECK constraint differs from EVENT_NAMES.");

  const values = serverNames.map((name, index) => (
    `('contract-device', 'contract-session', '${name}', '{}'::jsonb, 'contract-${index}')`
  )).join(",\n");
  psql(container, `
    begin;
    insert into public.user_events (device_id, session_id, name, props, user_id)
    values ${values};
    do $contract$
    begin
      begin
        insert into public.user_events (device_id, session_id, name, props, user_id)
        values ('contract-device', 'contract-session', 'not_in_event_contract', '{}'::jsonb, 'contract-invalid');
        raise exception 'unknown event unexpectedly accepted';
      exception
        when check_violation then null;
      end;
    end
    $contract$;
    rollback;
  `);
  console.log(`Event DB contract integration passed: ${serverNames.length} allowed, unknown rejected.`);
} else {
  console.log(`Event contract source check passed: mobile/server/migration all contain ${serverNames.length} names.`);
}
