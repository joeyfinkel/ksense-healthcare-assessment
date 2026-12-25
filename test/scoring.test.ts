import { describe, expect, it } from 'vitest';
import { assessPatient, type PatientRecord } from '../src/scoring.ts';
import { createPatient } from './create-patient.ts';

function assess(overrides: Partial<PatientRecord>) {
  return assessPatient(createPatient(overrides));
}

describe('blood pressure', () => {
  it.each([
    ['119/79', 0, 'top of normal'],
    ['120/79', 1, 'bottom of elevated'],
    ['129/79', 1, 'top of elevated'],
    ['130/79', 2, 'bottom of stage 1, systolic'],
    ['139/79', 2, 'top of stage 1, systolic'],
    ['140/79', 3, 'bottom of stage 2, systolic'],
    ['119/80', 2, 'bottom of stage 1, diastolic'],
    ['119/89', 2, 'top of stage 1, diastolic'],
    ['119/90', 3, 'bottom of stage 2, diastolic'],
  ])('scores %s as %i (%s)', (reading, expected) => {
    const result = assess({ blood_pressure: reading });

    expect(result.scores.blood_pressure).toBe(expected);
    expect(result.invalidFields).toEqual([]);
  });

  it.each([
    ['125/85', 2, 'elevated systolic, stage 1 diastolic'],
    ['135/95', 3, 'stage 1 systolic, stage 2 diastolic'],
    ['145/70', 3, 'stage 2 systolic, normal diastolic'],
    ['110/95', 3, 'normal systolic, stage 2 diastolic'],
  ])('uses the higher stage for %s, scoring %i (%s)', (reading, expected) => {
    expect(assess({ blood_pressure: reading }).scores.blood_pressure).toBe(expected);
  });

  it.each(['150/', '/90', '/', 'INVALID', 'N/A', 'abc/80', '120/80/70', '120', '', '  ', null, undefined, 120])(
    'scores %j as 0 and reports it',
    (reading) => {
      const result = assess({ blood_pressure: reading });

      expect(result.scores.blood_pressure).toBe(0);
      expect(result.invalidFields).toEqual(['blood_pressure']);
    },
  );
});

describe('temperature', () => {
  it.each([
    [99.5, 0, false],
    [99.6, 1, true],
    [100.9, 1, true],
    [101, 2, true],
    ['101.0', 2, true],
  ])('scores %j as %i with fever=%s', (reading, expected, hasFever) => {
    const result = assess({ temperature: reading });

    expect(result.scores.temperature).toBe(expected);
    expect(result.hasFever).toBe(hasFever);
    expect(result.invalidFields).toEqual([]);
  });

  it.each(['TEMP_ERROR', 'invalid', '101F', '', '  ', null, undefined, Number.NaN, -5])(
    'scores %j as 0, without a fever, and reports it',
    (reading) => {
      const result = assess({ temperature: reading });

      expect(result.scores.temperature).toBe(0);
      expect(result.hasFever).toBe(false);
      expect(result.invalidFields).toEqual(['temperature']);
    },
  );
});

describe('age', () => {
  it.each([
    [0, 0],
    [39, 0],
    [40, 1],
    [65, 1],
    [66, 2],
    ['66', 2],
  ])('scores %j as %i', (age, expected) => {
    const result = assess({ age });

    expect(result.scores.age).toBe(expected);
    expect(result.invalidFields).toEqual([]);
  });

  it.each(['fifty-three', 'unknown', '53 years', '', '  ', null, undefined, -1])(
    'scores %j as 0 and reports it',
    (age) => {
      const result = assess({ age });

      expect(result.scores.age).toBe(0);
      expect(result.invalidFields).toEqual(['age']);
    },
  );
});

describe('total risk', () => {
  it('adds the three category scores', () => {
    expect(assess({ blood_pressure: '150/95', temperature: 101.5, age: 70 }).totalRisk).toBe(7);
  });

  it('reports every invalid field on a record that has only an ID', () => {
    expect(assessPatient({ patient_id: 'P1' })).toMatchObject({
      totalRisk: 0,
      hasFever: false,
      invalidFields: ['blood_pressure', 'temperature', 'age'],
    });
  });
});
