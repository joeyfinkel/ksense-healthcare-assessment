import { parseBloodPressure, parseReading, type BloodPressure } from './parse.ts';

const FEVER_THRESHOLD_F = 99.6;
const HIGH_FEVER_THRESHOLD_F = 101;

/** A patient as the API returns it. Only the ID has been validated. */
export interface PatientRecord {
  patient_id: string;
  blood_pressure?: unknown;
  temperature?: unknown;
  age?: unknown;
}

type VitalField = 'blood_pressure' | 'temperature' | 'age';

export type Assessment = ReturnType<typeof assessPatient>;

/** Invalid vitals score 0 and are listed in `invalidFields`. */
export function assessPatient(patient: PatientRecord) {
  const bloodPressure = parseBloodPressure(patient.blood_pressure);
  const temperature = parseReading(patient.temperature);
  const age = parseReading(patient.age);
  const invalidFields: VitalField[] = [];

  if (bloodPressure === null) {
    invalidFields.push('blood_pressure');
  }

  if (temperature === null) {
    invalidFields.push('temperature');
  }

  if (age === null) {
    invalidFields.push('age');
  }

  const scores = {
    blood_pressure: bloodPressure === null ? 0 : scoreBloodPressure(bloodPressure),
    temperature: temperature === null ? 0 : scoreTemperature(temperature),
    age: age === null ? 0 : scoreAge(age),
  };

  return {
    patientId: patient.patient_id,
    scores,
    totalRisk: scores.blood_pressure + scores.temperature + scores.age,
    hasFever: temperature !== null && temperature >= FEVER_THRESHOLD_F,
    invalidFields,
  };
}

/** Scores each half on its own and keeps the higher stage, as the brief asks. */
function scoreBloodPressure({ systolic, diastolic }: BloodPressure) {
  return Math.max(scoreSystolic(systolic), scoreDiastolic(diastolic));
}

function scoreSystolic(systolic: number) {
  if (systolic >= 140) {
    return 3;
  }

  if (systolic >= 130) {
    return 2;
  }

  if (systolic >= 120) {
    return 1;
  }

  return 0;
}

/** There is no 1-point diastolic band: "elevated" requires diastolic below 80. */
function scoreDiastolic(diastolic: number) {
  if (diastolic >= 90) {
    return 3;
  }

  if (diastolic >= 80) {
    return 2;
  }

  return 0;
}

function scoreTemperature(temperature: number) {
  if (temperature >= HIGH_FEVER_THRESHOLD_F) {
    return 2;
  }

  if (temperature >= FEVER_THRESHOLD_F) {
    return 1;
  }

  return 0;
}

function scoreAge(age: number) {
  if (age > 65) {
    return 2;
  }

  if (age >= 40) {
    return 1;
  }

  return 0;
}
