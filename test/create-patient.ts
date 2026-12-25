import type { PatientRecord } from '../src/scoring.ts';

/** Scores 0 in every category by default, so each test only sets the field it is about. */
export function createPatient(overrides: Partial<PatientRecord>) {
  return {
    patient_id: 'P1',
    blood_pressure: '110/70',
    temperature: 98.6,
    age: 30,
    ...overrides,
  };
}
