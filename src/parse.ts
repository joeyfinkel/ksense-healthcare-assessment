export interface BloodPressure {
  systolic: number;
  diastolic: number;
}

const UNSIGNED_DECIMAL = /^\d+(?:\.\d+)?$/;

/**
 * Returns the reading as a number, or null when it is missing or malformed.
 *
 * `Number()` and `parseFloat()` are too lenient for this: `Number('')` and
 * `Number(null)` are 0, and `parseFloat('98.6abc')` is 98.6. Each would turn
 * bad data into a normal-looking reading.
 */
export function parseReading(value: unknown) {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 ? value : null;
  }

  if (typeof value !== 'string') {
    return null;
  }

  const text = value.trim();

  return UNSIGNED_DECIMAL.test(text) ? Number(text) : null;
}

/** Parses "systolic/diastolic". A reading missing either half is invalid. */
export function parseBloodPressure(value: unknown) {
  if (typeof value !== 'string') {
    return null;
  }

  const parts = value.split('/');

  if (parts.length !== 2) {
    return null;
  }

  const systolic = parseReading(parts[0]);
  const diastolic = parseReading(parts[1]);

  if (systolic === null || diastolic === null) {
    return null;
  }

  return { systolic, diastolic };
}
