import { z } from "zod";

export const BETA_NICKNAME_MIN = 2;
export const BETA_NICKNAME_MAX = 12;

export function normalizeBetaNickname(raw: string): string {
  return raw.normalize("NFC").trim().replace(/\s+/gu, " ");
}

export function betaSignupEnabled(raw: string | undefined): boolean {
  return raw?.trim().toLowerCase() === "true";
}

export function betaLimitSetting(
  raw: string | undefined,
  fallback: number,
  bounds: { min: number; max: number },
): number {
  if (raw === undefined || raw.trim() === "") return fallback;
  if (!/^[0-9]+$/u.test(raw.trim())) return fallback;
  const value = Number(raw.trim());
  return Number.isSafeInteger(value) && value >= bounds.min && value <= bounds.max ? value : fallback;
}

export function createInternalBetaCredentials(): { email: string; password: string } {
  const id = crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(36));
  const password = [...bytes].map((value) => value.toString(16).padStart(2, "0")).join("");
  return { email: `beta-${id}@accounts.odit.invalid`, password };
}

export const betaLoginInputSchema = z.object({
  nickname: z.string().transform(normalizeBetaNickname).pipe(z.string().min(BETA_NICKNAME_MIN).max(BETA_NICKNAME_MAX)),
  pin: z.string().regex(/^[0-9]{4}$/u),
}).strict();

export const betaLoginResultSchema = z.object({
  auth_user_id: z.uuid(),
  nickname: z.string().min(BETA_NICKNAME_MIN).max(BETA_NICKNAME_MAX),
  outcome: z.literal("ok"),
}).strict();

export const betaSessionResponseSchema = z.object({
  user: z.object({ id: z.uuid(), nickname: z.string() }).strict(),
  session: z.object({
    access_token: z.string().min(20),
    refresh_token: z.string().min(20),
    expires_at: z.number().int().positive(),
  }).strict(),
  returning: z.boolean(),
  account_created: z.boolean(),
  styles: z.array(z.string()),
}).strict();
