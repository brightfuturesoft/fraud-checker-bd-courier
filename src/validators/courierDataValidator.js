/**
 * Courier data validation helpers (ported from CourierDataValidator).
 */

/**
 * Validate and normalize a Bangladeshi mobile number.
 *
 * Accepts: 01XXXXXXXXX, 8801XXXXXXXXX, +8801XXXXXXXXX
 * Returns the normalized 01XXXXXXXXX form.
 *
 * @param {string} phone
 * @returns {string}
 * @throws {Error} if the number is invalid
 */
export function checkBdMobile(phone) {
  const normalized = String(phone).trim().replace(/[\s-]/g, '');
  const local = normalized.replace(/^\+?880/, '0');

  if (/^01[3-9]\d{8}$/.test(local)) {
    return local;
  }

  throw new Error(`Invalid Bangladeshi mobile number: ${phone}`);
}

/**
 * Ensure required environment variables are present (ported from enforceConfig).
 *
 * @param {string[]} keys
 * @throws {Error} listing the missing keys
 */
export function enforceConfig(keys) {
  const missing = keys.filter((key) => !process.env[key] || process.env[key].trim() === '');

  if (missing.length > 0) {
    throw new Error(`Missing required configuration: ${missing.join(', ')}`);
  }
}

/**
 * Distinguish validation errors from other failures (useful for HTTP status mapping).
 *
 * @param {Error} error
 * @returns {boolean}
 */
export function isValidationError(error) {
  return error instanceof Error && error.message.startsWith('Invalid Bangladeshi mobile number');
}
