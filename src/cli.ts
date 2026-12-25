import { parseArgs } from 'node:util';
import { buildAlertLists } from './alerts.ts';
import { createDemoMedClient } from './client.ts';
import { assessPatient } from './scoring.ts';

async function main() {
  const { values } = parseArgs({ options: { submit: { type: 'boolean', default: false } } });
  const apiKey = process.env.DEMOMED_API_KEY;

  if (!apiKey) {
    throw new Error('Set DEMOMED_API_KEY in .env (see .env.example)');
  }

  // Progress goes to stderr so stdout holds only JSON.
  const client = createDemoMedClient({ apiKey, onRetry: (message) => console.error(message) });
  const patients = await client.fetchAllPatients();
  const assessments = patients.map(assessPatient);
  const alerts = buildAlertLists(assessments);

  console.error(`Assessed ${patients.length} patients`);

  for (const { patientId, invalidFields } of assessments) {
    if (invalidFields.length > 0) {
      console.error(`  ${patientId}: invalid ${invalidFields.join(', ')}`);
    }
  }

  console.log(JSON.stringify(alerts, null, 2));

  if (!values.submit) {
    console.error('Dry run: nothing was submitted. Use `pnpm submit` to submit.');

    return;
  }

  console.log(JSON.stringify(await client.submitAlerts(alerts), null, 2));
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
