import { createClient } from "@supabase/supabase-js";

const USER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const COHORTS = new Set(["participant", "team", "synthetic", "unclassified"]);
const [userId, cohort] = process.argv.slice(2);

if (typeof userId !== "string" || !USER_ID.test(userId) || typeof cohort !== "string" || !COHORTS.has(cohort)) {
  throw new Error("Usage: node scripts/set-analytics-cohort.mjs <auth-user-uuid> <participant|team|synthetic|unclassified>");
}

const url = process.env.SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceRoleKey) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");

const db = createClient(url, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
const { data: authUser, error: authError } = await db.auth.admin.getUserById(userId);
if (authError !== null || authUser.user === null) throw authError ?? new Error("auth_user_not_found");

const { error } = await db.from("analytics_user_cohorts").upsert(
  { user_id: userId, cohort, updated_at: new Date().toISOString() },
  { onConflict: "user_id" },
);
if (error !== null) throw error;

console.log(JSON.stringify({ user_id: userId, cohort, updated: true }));
