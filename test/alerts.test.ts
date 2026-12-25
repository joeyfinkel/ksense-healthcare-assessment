import { describe, expect, it } from 'vitest';
import { buildAlertLists } from '../src/alerts.ts';
import { assessPatient, type PatientRecord } from '../src/scoring.ts';
import { createPatient } from './create-patient.ts';

function buildListsFor(...patients: Partial<PatientRecord>[]) {
  return buildAlertLists(patients.map((patient) => assessPatient(createPatient(patient))));
}

describe('alert lists', () => {
  it('starts high risk at a total of 4', () => {
    const lists = buildListsFor(
      { patient_id: 'THREE', blood_pressure: '140/90', age: 30 },
      { patient_id: 'FOUR', blood_pressure: '140/90', age: 40 },
    );

    expect(lists.high_risk_patients).toEqual(['FOUR']);
  });

  it('puts one patient in every list that applies', () => {
    const lists = buildListsFor({ patient_id: 'ALL', blood_pressure: 'N/A', temperature: 102, age: 80 });

    expect(lists).toEqual({
      high_risk_patients: ['ALL'],
      fever_patients: ['ALL'],
      data_quality_issues: ['ALL'],
    });
  });

  it('leaves healthy patients out and sorts IDs', () => {
    const lists = buildListsFor(
      { patient_id: 'B', temperature: 100 },
      { patient_id: 'HEALTHY' },
      { patient_id: 'A', temperature: 100 },
    );

    expect(lists).toEqual({
      high_risk_patients: [],
      fever_patients: ['A', 'B'],
      data_quality_issues: [],
    });
  });
});
