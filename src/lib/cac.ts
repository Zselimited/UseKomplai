/**
 * CAC registration number checks.
 *
 * Every CAC number has a fixed shape: a registration-type prefix followed
 * by digits, e.g. RC1234567 (company), BN1234567 (business name),
 * IT123456 (incorporated trustee), LP/LLP12345 (partnerships). On top of
 * the shape, Rulla rejects numbers that are clearly made up (all the same
 * digit, straight runs like 1234567, the examples shown in our own
 * placeholders) and numbers whose prefix doesn't match the legal structure
 * the business chose (a limited company always has an RC number).
 *
 * A number that passes is still only "believable", not proven to exist.
 * Confirming it against the CAC register needs a lookup provider; until
 * one is connected, Rulla never labels a number as verified, and the admin
 * dashboard links each number to the CAC public search for a manual check.
 */

const CAC_PATTERN = /^(RC|BN|IT|LLP|LP)(\d{3,8})$/;

/** Numbers that appear as examples in Rulla's own forms, so never real input. */
const EXAMPLE_NUMBERS = new Set(["1234567", "3456789", "123456", "12345"]);

/** Which prefixes each legal structure can have. */
const PREFIXES_BY_TYPE: Record<string, string[]> = {
  sole_proprietorship: ["BN"],
  llc: ["RC"],
  partnership: ["BN", "LP"],
  llp: ["LLP"],
  incorporated_trustee: ["IT"],
};

const PREFIX_NAMES: Record<string, string> = {
  BN: "BN",
  RC: "RC",
  LP: "LP",
  LLP: "LLP",
  IT: "IT",
};

const TYPE_NAMES: Record<string, string> = {
  sole_proprietorship: "A business name",
  llc: "A limited company",
  partnership: "A partnership",
  llp: "A limited liability partnership",
  incorporated_trustee: "An incorporated trustee",
};

/** Uppercases and strips spaces, dashes and dots: "rc 123-456" becomes "RC123456". */
export function normalizeCacNumber(raw: string): string {
  return raw.toUpperCase().replace(/[\s.\-/]/g, "");
}

/** True for digit strings nobody is ever actually issued: 0000000, 7777777, 1234567, 9876543. */
function looksMadeUp(digits: string): boolean {
  if (/^(\d)\1+$/.test(digits)) return true;
  if (EXAMPLE_NUMBERS.has(digits)) return true;
  if (digits.length >= 5) {
    let up = true;
    let down = true;
    for (let i = 1; i < digits.length; i++) {
      const diff = Number(digits[i]) - Number(digits[i - 1]);
      if (diff !== 1 && !(digits[i - 1] === "9" && digits[i] === "0")) up = false;
      if (diff !== -1) down = false;
    }
    if (up || down) return true;
  }
  return false;
}

export const CAC_NUMBER_ERROR =
  "Enter a valid CAC number. It starts with RC, BN, IT, LP or LLP followed by digits, for example RC1234567 or BN3456789.";

export const CAC_MADE_UP_ERROR =
  "That doesn't look like a real CAC number. Please copy it exactly from your CAC certificate.";

export const CAC_TAKEN_ERROR =
  "This CAC number is already registered on Rulla by another business. Check the number on your CAC certificate, or message the Rulla officer if you think this is a mistake.";

/**
 * Why a CAC number is not acceptable, or null when it is. Pass the business
 * type when it's known so the prefix can be checked against it.
 */
export function cacNumberError(raw: string, businessType?: string | null): string | null {
  const match = CAC_PATTERN.exec(normalizeCacNumber(raw));
  if (!match) return CAC_NUMBER_ERROR;
  const [, prefix, digits] = match;
  if (looksMadeUp(digits)) return CAC_MADE_UP_ERROR;
  const allowed = businessType ? PREFIXES_BY_TYPE[businessType] : undefined;
  if (allowed && !allowed.includes(prefix)) {
    const expected = allowed.map((p) => PREFIX_NAMES[p]).join(" or ");
    return `${TYPE_NAMES[businessType!]} has a CAC number that starts with ${expected}. Check your certificate, or change your legal structure if you picked the wrong one.`;
  }
  return null;
}

export function isValidCacNumber(raw: string, businessType?: string | null): boolean {
  return cacNumberError(raw, businessType) === null;
}

/** The CAC public search, where the team can confirm a number by hand. */
export const CAC_PUBLIC_SEARCH_URL = "https://search.cac.gov.ng/home";

/** Nigerian mobile numbers: 0803 123 4567, 08031234567 or +2348031234567. */
export function isValidNigerianPhone(raw: string): boolean {
  const digits = raw.replace(/[\s\-()]/g, "");
  return /^(\+?234|0)[789][01]\d{8}$/.test(digits);
}

export const PHONE_ERROR = "Enter a valid Nigerian phone number, for example 0803 123 4567.";
