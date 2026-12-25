# DemoMed patient risk scoring

Fetches every patient from the DemoMed Healthcare API, scores their risk, and builds three alert lists: high risk, fever and data quality issues.

## Run it

Needs Node 22.18 or later and pnpm. There are no runtime dependencies.

```sh
pnpm install
cp .env.example .env   # then add your API key
pnpm analyze           # dry run: prints the lists, submits nothing
pnpm submit            # submits the lists, using one of the 3 attempts
pnpm test
pnpm typecheck
```

## How it is organized

| File | Purpose |
| --- | --- |
| `src/client.ts` | `createDemoMedClient`: requests and pagination |
| `src/patient-page.ts` | Validates a page of patients in either response format |
| `src/retry.ts` | `withRetry`: wraps a request function with retries |
| `src/parse.ts` | Turns raw values into numbers, or `null` if they are invalid |
| `src/scoring.ts` | Scoring rules |
| `src/alerts.ts` | Builds the three alert lists |
| `src/json.ts` | Small helpers for untyped JSON |
| `src/cli.ts` | Connects the pieces |

## What the API does, and how this handles it

- **Two response formats.** Most responses use `data` and `pagination.total`. Some use `patients` and `total_records`, which the brief does not mention. Both are accepted.
- **Rate limits.** The wait time is in the response body as `retry_after`, not in a `Retry-After` header. The client waits that long before retrying.
- **Server errors, timeouts and unusable responses.** Patient requests are retried up to 6 attempts in total, waiting longer each time.
- **Incomplete data.** The number of unique patients must reach the total the API reports. If it does not, the run fails, because a missing patient would make the lists wrong.
- **Submissions.** Only a 429 is retried. After a 5xx or a dropped connection, the attempt may already have been counted, so the error is shown instead.

## Decisions the brief leaves open

- An invalid value scores 0, but the patient's other scores still count. A patient can be both high risk and a data quality issue, like DEMO007.
- Numbers sent as text, such as `"101.0"`, are valid. Partly numeric text, such as `"101F"` or `"53 years"`, is not.
- A value between two bands, such as 99.55°F, takes the lower band. The current data has none.
- Values are not checked for medical plausibility, because the brief sets no limits.

## How I verified this

**Checked against the live API**

- Worked out all 47 patients' scores from the raw records, separately from the code. The lists matched: 20 high risk, 9 fever, 8 data quality issues.
- Ran the full program six times. The lists were identical each time, although the runs hit three rate limits (waiting up to 27 seconds) and two 503 errors along the way.
- Submitted the lists once and scored 100%: 20 of 20 high risk, 9 of 9 fever and 8 of 8 data quality issues.
- Compared patient records across 15 successful responses in both formats. The records never changed, only the format around them.
- Patient IDs run from DEMO001 to DEMO048 without DEMO011. The API reports a total of 47, so this is a gap in the data and not a missed patient.

Four of those patients, worked through from their raw records:

| Patient | Blood pressure | Temperature | Age | Total | Lists |
| --- | --- | --- | --- | --- | --- |
| DEMO007 | `150/95`: 3 | `TEMP_ERROR`: 0 | 41: 1 | 4 | High risk, data quality |
| DEMO008 | `125/82`: 2 | 102.3: 2 | 59: 1 | 5 | High risk, fever |
| DEMO023 | `150/`: 0 | 99.7: 1 | 54: 1 | 2 | Fever, data quality |
| DEMO036 | missing: 0 | 99.2: 0 | 47: 1 | 1 | Data quality |

I pulled these four patients' raw values directly from the API, without this project's code, and checked each score against the brief's rules. All four were correct.

**Edge cases tried**

- Every scoring boundary, and blood pressures whose two halves fall in different stages.
- Every invalid example in the brief, plus `"N/A"` (which contains the `/` separator), `"120/80/70"`, blank strings, `NaN`, negative numbers and absent fields.
- An invalid API key and a missing one. Both stop with a clear error.

**Checked that the tests catch mistakes**

Introduced 17 bugs one at a time, such as changing `>=` to `>` at each boundary, dropping the second response format and retrying a failed submission. The tests caught all 17.

**What I would test next**

- A 500 response and a dropped connection from the live API. Neither occurred during these runs, so they are only tested with a mocked API.
- The command line itself, which has only been run by hand.
- Patients being added or removed while pages are being fetched.

## AI usage

Claude Code (Claude Opus 5.6) wrote the code, tests and this README from the assessment brief, and ran most of the checks listed above.

I verified the code and the results myself. In the code, I questioned the parts I wasn't sure about, such as why the pagination loop has no condition, and asked for the changes described below. For the results, I pulled four patients' raw values from the API and checked their scores against the brief. I also submitted the lists, which scored 100%.

I changed the design of the API client. Claude first wrote it as a class. I asked why, and there was no strong reason: it has one instance and no inheritance. It is now a factory function, with retries in a separate higher-order function. I also had the function that `withRetry` returns take a single object instead of separate arguments, and had the code reworked to follow my own coding and naming conventions.

The behavior did not need correcting after the first version, mainly because the API was sampled before the client was written. The brief shows one response format and does not say where the rate limit wait time is. A client written from the brief alone would have failed on the second format and looked for a `Retry-After` header that is never sent. The live comparison and the 17 deliberate bugs were how the result was verified.
