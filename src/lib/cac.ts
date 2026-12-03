/**
 * CAC registration number checks.
 *
 * Every CAC number has a fixed shape: a registration-type prefix followed
 * by digits, e.g. RC1234567 (company), BN1234567 (business name),
 * IT123456 (incorporated trustee), LP/LLP12345 (partnerships). Anything
 * else, such as random digits or text, is rejected the same way an
 * invalid email address is.
 *
 * A number with the right shape is still only "well-formed", not proven
 * to exist. Confirming it against the CAC register needs a lookup
 * provider; until one is connected, Rulla never labels a number as
 * verified.
 */

const CAC_PATTERN = /^(RC|BN|IT|LLP|LP)(\d{3,8})$/;

/** Uppercases and strips spaces, dashes and dots: "rc 123-456" becomes "RC123456". */
export function normalizeCacNumber(raw: string): string {
  return raw.toUpperCase().replace(/[\s.\-/]/g, "");
}

export function isValidCacNumber(raw: string): boolean {
  const normalized = normalizeCacNumber(raw);
  const match = CAC_PATTERN.exec(normalized);
  if (!match) return false;
  // All zeros is never a real registration.
  return !/^0+$/.test(match[2]);
}

export const CAC_NUMBER_ERROR =
  "Enter a valid CAC number. It starts with RC, BN, IT, LP or LLP followed by digits, for example RC1234567 or BN3456789.";

/** Nigerian mobile numbers: 0803 123 4567, 08031234567 or +2348031234567. */
export function isValidNigerianPhone(raw: string): boolean {
  const digits = raw.replace(/[\s\-()]/g, "");
  return /^(\+?234|0)[789][01]\d{8}$/.test(digits);
}

export const PHONE_ERROR = "Enter a valid Nigerian phone number, for example 0803 123 4567.";
