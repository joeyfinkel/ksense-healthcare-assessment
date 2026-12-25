const MAX_ATTEMPTS = 6;
const BASE_BACKOFF_MS = 500;
const MAX_BACKOFF_MS = 8_000;

export interface RetryOptions {
  sleep: (ms: number) => Promise<void>;
  onRetry: (message: string) => void;
}

/** A failed attempt. `retryAfterMs` is the wait the server asked for, if any. */
export class RequestError extends Error {
  readonly isRetryable: boolean;
  readonly retryAfterMs: number | null;

  constructor(message: string, isRetryable: boolean, retryAfterMs: number | null = null) {
    super(message);
    this.name = 'RequestError';
    this.isRetryable = isRetryable;
    this.retryAfterMs = retryAfterMs;
  }
}

/** Wraps `operation` so that it runs again whenever it throws a retryable RequestError. */
export function withRetry<Options extends object, Result>(
  operation: (options: Options) => Promise<Result>,
  { sleep, onRetry }: RetryOptions,
): (options: Options) => Promise<Result> {
  return async (options) => {
    for (let attempt = 1; ; attempt++) {
      try {
        return await operation(options);
      } catch (error) {
        if (!(error instanceof RequestError) || !error.isRetryable) {
          throw error;
        }

        if (attempt === MAX_ATTEMPTS) {
          throw new Error(`${error.message} (gave up after ${attempt} attempts)`, { cause: error });
        }

        const delayMs = error.retryAfterMs ?? calculateBackoffMs(attempt);

        onRetry(`${error.message}; retrying in ${(delayMs / 1000).toFixed(1)}s`);
        await sleep(delayMs);
      }
    }
  };
}

function calculateBackoffMs(attempt: number) {
  const ceilingMs = Math.min(BASE_BACKOFF_MS * 2 ** (attempt - 1), MAX_BACKOFF_MS);

  return ceilingMs / 2 + Math.random() * (ceilingMs / 2);
}
