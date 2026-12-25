import { isObject } from './json.ts';
import type { PatientRecord } from './scoring.ts';

interface PatientPage {
  patients: PatientRecord[];
  total: number;
}

/**
 * The API answers in one of two response formats, seemingly at random:
 *   { data, pagination: { total, ... }, metadata }
 *   { patients, total_records, current_page, per_page, count }
 */
export function parsePatientPage(body: unknown): PatientPage {
  if (!isObject(body)) {
    throw new Error('expected a JSON object');
  }

  const patients = body.data ?? body.patients;
  const total = isObject(body.pagination) ? body.pagination.total : body.total_records;

  if (!Array.isArray(patients)) {
    throw new Error('no patient array');
  }

  if (typeof total !== 'number') {
    throw new Error('no patient total');
  }

  if (!patients.every(isPatientRecord)) {
    throw new Error('a patient has no ID');
  }

  return { patients, total };
}

function isPatientRecord(value: unknown): value is PatientRecord {
  return isObject(value) && typeof value.patient_id === 'string' && value.patient_id !== '';
}
