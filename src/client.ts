import type { AlertLists } from './alerts.ts';
import { isObject, parseJson } from './json.ts';
import { parsePatientPage } from './patient-page.ts';
import { RequestError, withRetry, type RetryOptions } from './retry.ts';
import type { PatientRecord } from './scoring.ts';

const DEFAULT_BASE_URL = 'https://assessment.ksensetech.com/api';
const PAGE_SIZE = 20;
const REQUEST_TIMEOUT_MS = 10_000;

interface ClientOptions extends Partial<RetryOptions> {
  apiKey: string;
  baseUrl?: string;
  fetch?: typeof fetch;
}

interface RequestOptions<T> {
  path: string;
  method: 'GET' | 'POST';
  body?: string;
  parse: (body: unknown) => T;
  /** Whether it is safe to send the request again when its outcome is unknown. */
  isIdempotent: boolean;
}

export function createDemoMedClient({
  apiKey,
  baseUrl = DEFAULT_BASE_URL,
  fetch = globalThis.fetch,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  onRetry = () => {},
}: ClientOptions) {
  const request = withRetry(sendRequest, { sleep, onRetry });

  /**
   * Fetches pages in order until every patient the API reports has been seen.
   * Throws rather than return a partial list, because a missing patient would
   * silently produce wrong alert lists.
   */
  async function fetchAllPatients() {
    const patients = new Map<string, PatientRecord>();

    for (let page = 1; ; page++) {
      const countBefore = patients.size;
      const result = await request({
        path: `/patients?page=${page}&limit=${PAGE_SIZE}`,
        method: 'GET',
        parse: parsePatientPage,
        isIdempotent: true,
      });

      for (const patient of result.patients) {
        patients.set(patient.patient_id, patient);
      }

      if (patients.size >= result.total) {
        return [...patients.values()];
      }

      if (patients.size === countBefore) {
        throw new Error(
          `Incomplete patient list: page ${page} added nobody new, with ${patients.size} of ${result.total} patients fetched`,
        );
      }
    }
  }

  /** Uses up one of a limited number of attempts, so unclear failures are not retried. */
  async function submitAlerts(alerts: AlertLists) {
    return request({
      path: '/submit-assessment',
      method: 'POST',
      body: JSON.stringify(alerts),
      parse: (responseBody) => responseBody,
      isIdempotent: false,
    });
  }

  async function sendRequest<T>({ path, method, body, parse, isIdempotent }: RequestOptions<T>) {
    const label = `${method} ${path}`;
    let response: Response;
    let text: string;

    try {
      response = await fetch(`${baseUrl}${path}`, {
        method,
        body,
        headers: { 'x-api-key': apiKey, 'content-type': 'application/json' },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      text = await response.text();
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);

      throw new RequestError(`${label} failed: ${reason}`, isIdempotent);
    }

    const responseBody = parseJson(text);

    if (response.status === 429) {
      // The server turned the request away before acting on it, so any request can be resent.
      throw new RequestError(`${label} was rate limited`, true, readRetryAfterMs(response, responseBody));
    }

    if (!response.ok) {
      const isRetryable = isIdempotent && response.status >= 500;

      throw new RequestError(`${label} returned ${response.status}: ${text.slice(0, 200)}`, isRetryable);
    }

    try {
      return parse(responseBody);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);

      throw new RequestError(`${label} returned an unusable body: ${reason}`, isIdempotent);
    }
  }

  return { fetchAllPatients, submitAlerts };
}

/** This API sends the wait as `retry_after` in the body. The header is the standard fallback. */
function readRetryAfterMs(response: Response, body: unknown) {
  const seconds = Number((isObject(body) && body.retry_after) || response.headers.get('retry-after'));

  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : null;
}
