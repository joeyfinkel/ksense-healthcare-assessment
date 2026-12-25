import { describe, expect, it } from 'vitest';
import { createDemoMedClient } from '../src/client.ts';

type Reply = () => Response | Promise<Response>;

function replyWithJson(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return () => new Response(JSON.stringify(body), { status, headers });
}

function replyWithStandardFormat(ids: string[], total: number) {
  return replyWithJson({ data: createRecords(ids), pagination: { total } });
}

function replyWithAlternateFormat(ids: string[], total: number) {
  return replyWithJson({ patients: createRecords(ids), total_records: total });
}

function replyWithServerError(status: number) {
  return replyWithJson({ error: 'Server error' }, status);
}

function failToConnect() {
  return Promise.reject(new TypeError('fetch failed'));
}

function createRecords(ids: string[]) {
  return ids.map((patient_id) => ({ patient_id }));
}

function listIds(patients: { patient_id: string }[]) {
  return patients.map((patient) => patient.patient_id);
}

/** Answers each request with the next reply. Waits are recorded, not slept. */
function createMockedClient(...replies: Reply[]) {
  const requests: { url: string; init: RequestInit }[] = [];
  const waits: number[] = [];
  const client = createDemoMedClient({
    apiKey: 'test-key',
    baseUrl: 'https://api.test',
    fetch: async (url, init) => {
      const reply = replies.shift();

      requests.push({ url: String(url), init: init ?? {} });

      if (!reply) {
        throw new Error('The mocked API ran out of replies');
      }

      return reply();
    },
    sleep: async (ms) => {
      waits.push(ms);
    },
  });

  return { client, requests, waits };
}

describe('fetchAllPatients', () => {
  it('follows pages until it has every patient, sending the API key', async () => {
    const { client, requests } = createMockedClient(
      replyWithStandardFormat(['A', 'B'], 3),
      replyWithStandardFormat(['C'], 3),
    );

    expect(listIds(await client.fetchAllPatients())).toEqual(['A', 'B', 'C']);
    expect(requests.map((request) => request.url)).toEqual([
      'https://api.test/patients?page=1&limit=20',
      'https://api.test/patients?page=2&limit=20',
    ]);
    expect(new Headers(requests[0]?.init.headers).get('x-api-key')).toBe('test-key');
  });

  it('accepts either response format, even within one run', async () => {
    const { client } = createMockedClient(
      replyWithAlternateFormat(['A', 'B'], 3),
      replyWithStandardFormat(['C'], 3),
    );

    expect(listIds(await client.fetchAllPatients())).toEqual(['A', 'B', 'C']);
  });

  it('counts a patient repeated across pages once', async () => {
    const { client } = createMockedClient(
      replyWithStandardFormat(['A', 'B'], 3),
      replyWithStandardFormat(['B', 'C'], 3),
    );

    expect(listIds(await client.fetchAllPatients())).toEqual(['A', 'B', 'C']);
  });

  it('throws instead of returning a partial list', async () => {
    const { client } = createMockedClient(
      replyWithStandardFormat(['A', 'B'], 3),
      replyWithStandardFormat([], 3),
    );

    await expect(client.fetchAllPatients()).rejects.toThrow('2 of 3 patients');
  });
});

describe('retries', () => {
  it('waits as long as the 429 body asks', async () => {
    const { client, waits } = createMockedClient(
      replyWithJson({ retry_after: 13 }, 429),
      replyWithStandardFormat(['A'], 1),
    );

    expect(listIds(await client.fetchAllPatients())).toEqual(['A']);
    expect(waits).toEqual([13_000]);
  });

  it('falls back to the Retry-After header', async () => {
    const { client, waits } = createMockedClient(
      replyWithJson({}, 429, { 'retry-after': '7' }),
      replyWithStandardFormat(['A'], 1),
    );

    await client.fetchAllPatients();
    expect(waits).toEqual([7_000]);
  });

  it.each([
    ['a 500', replyWithServerError(500)],
    ['a 503', replyWithServerError(503)],
    ['a network failure', failToConnect],
    ['a 200 that is not JSON', () => new Response('<html>')],
    ['a 200 without a patient array', replyWithJson({ pagination: { total: 1 } })],
    ['a 200 without a total', replyWithJson({ data: createRecords(['A']) })],
    ['a 200 with a patient that has no ID', replyWithJson({ data: [{ age: 40 }], pagination: { total: 1 } })],
  ])('recovers from %s', async (_name, failure) => {
    const { client, waits } = createMockedClient(failure, replyWithStandardFormat(['A'], 1));

    expect(listIds(await client.fetchAllPatients())).toEqual(['A']);
    expect(waits).toHaveLength(1);
  });

  it('backs off for longer each time, then gives up', async () => {
    const { client, requests, waits } = createMockedClient(
      ...Array.from({ length: 6 }, () => replyWithServerError(503)),
    );

    await expect(client.fetchAllPatients()).rejects.toThrow('gave up after 6 attempts');
    expect(requests).toHaveLength(6);
    expect(waits).toEqual([...waits].sort((a, b) => a - b));
  });

  it('does not retry a rejected API key', async () => {
    const { client, requests } = createMockedClient(replyWithJson({ error: 'Invalid API key' }, 401));

    await expect(client.fetchAllPatients()).rejects.toThrow('401');
    expect(requests).toHaveLength(1);
  });
});

describe('submitAlerts', () => {
  const alerts = { high_risk_patients: ['A'], fever_patients: [], data_quality_issues: ['B'] };

  it("posts the lists and returns the API's feedback", async () => {
    const { client, requests } = createMockedClient(replyWithJson({ success: true }));

    expect(await client.submitAlerts(alerts)).toEqual({ success: true });
    expect(requests[0]?.url).toBe('https://api.test/submit-assessment');
    expect(requests[0]?.init.method).toBe('POST');
    expect(JSON.parse(String(requests[0]?.init.body))).toEqual(alerts);
  });

  it('retries a 429, which cannot have used up an attempt', async () => {
    const { client, requests } = createMockedClient(
      replyWithJson({ retry_after: 1 }, 429),
      replyWithJson({ success: true }),
    );

    await client.submitAlerts(alerts);
    expect(requests).toHaveLength(2);
  });

  it.each([
    ['a 500', replyWithServerError(500)],
    ['a network failure', failToConnect],
  ])('does not retry %s, which may have used up an attempt', async (_name, failure) => {
    const { client, requests } = createMockedClient(failure);

    await expect(client.submitAlerts(alerts)).rejects.toThrow();
    expect(requests).toHaveLength(1);
  });
});
