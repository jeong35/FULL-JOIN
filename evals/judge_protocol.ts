type Json = any;

export type JudgeErrorKind = "api_error" | "incomplete_response" | "parse_error";

export type JudgeExecution = {
  status: "success" | JudgeErrorKind;
  http_status: number | null;
  response_status: string | null;
  incomplete_reason: string | null;
  usage: Json | null;
  error_code: string | null;
  error_message: string | null;
  latency_ms: number | null;
};

export type JudgeOutcome = {
  judge: Json | null;
  execution: JudgeExecution;
};

const OPEN_MARKER = /^<<<JUDGE\s*$/gmu;
const CLOSE_MARKER = /^JUDGE>>>\s*$/gmu;

export function extractJudgeSystemPrompt(markdown: string): string {
  const opens = [...markdown.matchAll(OPEN_MARKER)];
  const closes = [...markdown.matchAll(CLOSE_MARKER)];
  if (opens.length !== 1 || closes.length !== 1) {
    throw new Error(`judge prompt markers must contain exactly one standalone <<<JUDGE and JUDGE>>> pair (found ${opens.length}/${closes.length})`);
  }
  const open = opens[0]!;
  const close = closes[0]!;
  const start = (open.index ?? -1) + open[0].length;
  const end = close.index ?? -1;
  if (start < 0 || end <= start) throw new Error("judge prompt markers are malformed or out of order");
  const prompt = markdown.slice(start, end).trim();
  if (prompt === "") throw new Error("judge system prompt is empty");
  return prompt;
}

const criterionSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    reason: { type: "string" },
    pass: { type: "boolean" },
  },
  required: ["reason", "pass"],
} as const;

// Structured Outputs strict mode requires every declared field to be required.
// c4/c5 are nullable so the existing "only when applicable" judgment remains intact.
export const judgeResponseFormat = {
  type: "json_schema",
  name: "full_join_judge_result",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    properties: {
      c1: criterionSchema,
      c2: criterionSchema,
      c3: criterionSchema,
      c4: { anyOf: [criterionSchema, { type: "null" }] },
      c5: { anyOf: [criterionSchema, { type: "null" }] },
    },
    required: ["c1", "c2", "c3", "c4", "c5"],
  },
} as const;

function usageFrom(payload: Json): Json | null {
  const usage = payload?.usage;
  if (typeof usage !== "object" || usage === null || Array.isArray(usage)) return null;
  return {
    input_tokens: Number.isFinite(usage.input_tokens) ? usage.input_tokens : null,
    output_tokens: Number.isFinite(usage.output_tokens) ? usage.output_tokens : null,
    total_tokens: Number.isFinite(usage.total_tokens) ? usage.total_tokens : null,
    cached_input_tokens: Number.isFinite(usage.input_tokens_details?.cached_tokens)
      ? usage.input_tokens_details.cached_tokens
      : null,
  };
}

function execution(payload: Json, httpStatus: number | null, latencyMs: number | null): Omit<JudgeExecution, "status" | "error_code" | "error_message"> {
  return {
    http_status: httpStatus,
    response_status: typeof payload?.status === "string" ? payload.status : null,
    incomplete_reason: typeof payload?.incomplete_details?.reason === "string" ? payload.incomplete_details.reason : null,
    usage: usageFrom(payload),
    latency_ms: latencyMs,
  };
}

function apiErrorMetadata(payload: Json): { error_code: string | null; error_message: string | null } {
  return {
    error_code: typeof payload?.error?.code === "string" ? payload.error.code : null,
    error_message: typeof payload?.error?.message === "string" ? payload.error.message.slice(0, 300) : null,
  };
}

function outputText(payload: Json): string {
  const text = (payload?.output ?? [])
    .flatMap((entry: Json) => Array.isArray(entry?.content) ? entry.content : [])
    .find((part: Json) => part?.type === "output_text")?.text;
  return typeof text === "string" ? text : "";
}

export function parseJudgeResponse(payload: Json, httpStatus: number, latencyMs: number | null = null): JudgeOutcome {
  const base = execution(payload, httpStatus, latencyMs);
  if (httpStatus < 200 || httpStatus >= 300 || payload?.error) {
    return { judge: null, execution: { status: "api_error", ...base, ...apiErrorMetadata(payload) } };
  }
  if (payload?.status === "incomplete") {
    return {
      judge: null,
      execution: {
        status: "incomplete_response",
        ...base,
        error_code: "judge_incomplete",
        error_message: base.incomplete_reason ?? "judge response was incomplete",
      },
    };
  }
  try {
    const parsed = JSON.parse(outputText(payload));
    const criteria = Object.entries(parsed).filter(([key, value]) => /^c\d+$/u.test(key) && value !== null);
    if (criteria.length === 0 || criteria.some(([, value]) => typeof (value as Json)?.pass !== "boolean")) {
      throw new Error("judge response has no valid criteria");
    }
    return {
      judge: { ...parsed, pass: criteria.every(([, value]) => (value as Json).pass === true) },
      execution: { status: "success", ...base, error_code: null, error_message: null },
    };
  } catch (error) {
    return {
      judge: null,
      execution: {
        status: "parse_error",
        ...base,
        error_code: "judge_parse_error",
        error_message: error instanceof Error ? error.message.slice(0, 300) : "judge response parsing failed",
      },
    };
  }
}

export function parseStoredJudgeResponse(text: string): JudgeOutcome {
  return parseJudgeResponse({
    status: "completed",
    output: [{ content: [{ type: "output_text", text }] }],
    usage: null,
  }, 200);
}
