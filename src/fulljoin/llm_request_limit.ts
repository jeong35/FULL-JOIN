export type LlmRequestLimitDecision = {
  allowed: boolean;
  remaining: number;
  retry_after_ms: number;
};

type WindowState = {
  started_at_ms: number;
  count: number;
};

/**
 * In-memory fixed-window limiter used only by the proposed attack-eval mock.
 * Runtime integration and the production/staging threshold require team approval.
 */
export class LlmRequestLimitMock {
  readonly #limit: number;
  readonly #windowMs: number;
  readonly #windows = new Map<string, WindowState>();

  constructor(input: { limit: number; window_ms: number }) {
    if (!Number.isInteger(input.limit) || input.limit < 1) throw new Error("limit must be a positive integer");
    if (!Number.isInteger(input.window_ms) || input.window_ms < 1) throw new Error("window_ms must be a positive integer");
    this.#limit = input.limit;
    this.#windowMs = input.window_ms;
  }

  consume(subject: string, nowMs: number): LlmRequestLimitDecision {
    if (subject.trim() === "") throw new Error("subject must not be empty");
    if (!Number.isFinite(nowMs)) throw new Error("nowMs must be finite");

    const previous = this.#windows.get(subject);
    const window = previous === undefined || nowMs - previous.started_at_ms >= this.#windowMs
      ? { started_at_ms: nowMs, count: 0 }
      : previous;

    if (window.count >= this.#limit) {
      return {
        allowed: false,
        remaining: 0,
        retry_after_ms: Math.max(0, window.started_at_ms + this.#windowMs - nowMs),
      };
    }

    window.count += 1;
    this.#windows.set(subject, window);
    return {
      allowed: true,
      remaining: this.#limit - window.count,
      retry_after_ms: 0,
    };
  }
}
