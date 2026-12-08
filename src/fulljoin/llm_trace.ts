export type LlmTraceSource = "operational" | "synthetic";
export type LlmTraceFeature = "style_tagging" | "chat";
export type LlmTraceStepStatus = "success" | "failure" | "skipped";

type TraceScalar = string | number | boolean | null;
export type SafeTraceValue = TraceScalar | SafeTraceValue[] | { [key: string]: SafeTraceValue };

export type LlmTraceStep = {
  name: string;
  status: LlmTraceStepStatus;
  latency_ms: number;
  detail: Record<string, SafeTraceValue>;
};

export type LlmRequestTraceRecord = {
  request_id: string;
  trace_source: LlmTraceSource;
  feature: LlmTraceFeature;
  requested_at: string;
  safe_input: Record<string, SafeTraceValue>;
  steps: LlmTraceStep[];
  safe_output: Record<string, SafeTraceValue>;
  model: string | null;
  prompt_version: string;
  release_git_sha: string | null;
  latency_ms: number;
  error: boolean;
  error_type: string | null;
};

const FORBIDDEN_EXACT_KEYS = /^(authorization|cookie|jwt|pin|password|secret|api[_-]?key|email|phone|contact|message|raw_message|caption|prompt|answer|content|user[_-]?id|nickname|image|image_data|image_url|image_path|image_base64|url)$/iu;
const FORBIDDEN_SUFFIX_KEYS = /_(token|secret|api[_-]?key|email|phone|contact|url)$/iu;
const SECRET_VALUE = /(bearer\s+\S+|sk-[a-z0-9_-]{12,}|eyJ[a-z0-9_-]{8,}\.[a-z0-9_-]{8,}\.[a-z0-9_-]{8,})/iu;
const EMAIL_VALUE = /\b[^\s@]+@[^\s@]+\.[^\s@]+\b/u;
const PHONE_VALUE = /(?:\+?82[- ]?)?0?1[016789][- ]?\d{3,4}[- ]?\d{4}/u;
const URL_VALUE = /https?:\/\/\S+/iu;

function safeString(value: string): string {
  if (SECRET_VALUE.test(value) || EMAIL_VALUE.test(value) || PHONE_VALUE.test(value) || URL_VALUE.test(value)) {
    return "[REDACTED]";
  }
  return value.length <= 160 ? value : `${value.slice(0, 157)}...`;
}

export function sanitizeTraceValue(value: unknown): SafeTraceValue {
  if (value === null) return null;
  if (typeof value === "boolean" || typeof value === "number") return value;
  if (typeof value === "string") return safeString(value);
  if (Array.isArray(value)) return value.slice(0, 50).map(sanitizeTraceValue);
  if (typeof value === "object") {
    const safe: Record<string, SafeTraceValue> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      safe[key] = FORBIDDEN_EXACT_KEYS.test(key) || FORBIDDEN_SUFFIX_KEYS.test(key)
        ? "[REDACTED]"
        : sanitizeTraceValue(entry);
    }
    return safe;
  }
  return String(value);
}

function safeObject(value: Record<string, unknown>): Record<string, SafeTraceValue> {
  return sanitizeTraceValue(value) as Record<string, SafeTraceValue>;
}

export function traceSourceForHeaders(input: {
  requested_source: string | null;
  provided_token: string | null;
  expected_token: string | null;
}): LlmTraceSource {
  return input.requested_source === "synthetic" &&
      input.expected_token !== null && input.expected_token.length >= 24 &&
      input.provided_token === input.expected_token
    ? "synthetic"
    : "operational";
}

export function syntheticEvaluationCaseId(input: {
  trace_source: LlmTraceSource;
  header_value: string | null;
}): string | null {
  if (input.trace_source !== "synthetic") return null;
  const value = input.header_value?.trim() ?? "";
  return /^[a-z0-9][a-z0-9_-]{0,31}$/u.test(value) ? value : null;
}

export class LlmTraceCollector {
  requestId: string;
  readonly traceSource: LlmTraceSource;
  readonly feature: LlmTraceFeature;
  readonly requestedAt: string;
  readonly promptVersion: string;
  readonly releaseGitSha: string | null;
  readonly startedAt: number;
  readonly steps: LlmTraceStep[] = [];
  safeInput: Record<string, SafeTraceValue> = {};
  finished = false;

  constructor(input: {
    request_id: string;
    trace_source: LlmTraceSource;
    feature: LlmTraceFeature;
    prompt_version: string;
    release_git_sha: string | null;
    now?: Date;
    started_at?: number;
  }) {
    this.requestId = input.request_id;
    this.traceSource = input.trace_source;
    this.feature = input.feature;
    this.promptVersion = input.prompt_version;
    this.releaseGitSha = input.release_git_sha;
    this.requestedAt = (input.now ?? new Date()).toISOString();
    this.startedAt = input.started_at ?? performance.now();
  }

  setRequestId(requestId: string): void {
    if (this.steps.length > 0 || this.finished) throw new Error("trace request_id cannot change after recording begins");
    this.requestId = requestId;
  }

  setInput(value: Record<string, unknown>): void {
    this.safeInput = { ...this.safeInput, ...safeObject(value) };
  }

  step(name: string, status: LlmTraceStepStatus, detail: Record<string, unknown> = {}, latencyMs = 0): void {
    this.steps.push({
      name: safeString(name),
      status,
      latency_ms: Math.max(0, Math.round(latencyMs)),
      detail: safeObject(detail),
    });
  }

  finish(input: {
    safe_output: Record<string, unknown>;
    model?: string | null;
    error_type?: string | null;
    finished_at?: number;
  }): LlmRequestTraceRecord {
    this.finished = true;
    return {
      request_id: this.requestId,
      trace_source: this.traceSource,
      feature: this.feature,
      requested_at: this.requestedAt,
      safe_input: this.safeInput,
      steps: this.steps,
      safe_output: safeObject(input.safe_output),
      model: input.model ?? null,
      prompt_version: this.promptVersion,
      release_git_sha: this.releaseGitSha,
      latency_ms: Math.max(0, Math.round((input.finished_at ?? performance.now()) - this.startedAt)),
      error: input.error_type !== undefined && input.error_type !== null,
      error_type: input.error_type ?? null,
    };
  }
}
