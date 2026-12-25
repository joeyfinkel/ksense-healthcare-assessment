import type { Assessment } from './scoring.ts';

const HIGH_RISK_THRESHOLD = 4;

/** The request body for a submission. */
export interface AlertLists {
  high_risk_patients: string[];
  fever_patients: string[];
  data_quality_issues: string[];
}

/** The lists are independent, so one patient can appear in all three. */
export function buildAlertLists(assessments: Assessment[]): AlertLists {
  function listIdsWhere(isMatch: (assessment: Assessment) => boolean) {
    return assessments
      .filter(isMatch)
      .map((assessment) => assessment.patientId)
      .sort();
  }

  return {
    high_risk_patients: listIdsWhere(({ totalRisk }) => totalRisk >= HIGH_RISK_THRESHOLD),
    fever_patients: listIdsWhere(({ hasFever }) => hasFever),
    data_quality_issues: listIdsWhere(({ invalidFields }) => invalidFields.length > 0),
  };
}
