/**
 * Rule explanations and sources are stored in the database and some were
 * written with em dashes. The product style is no em dashes anywhere, so
 * any database text shown to a user passes through this first.
 */
const EM_DASH = new RegExp(`\\s*${String.fromCharCode(0x2014)}\\s*`, "g");

export function cleanText<T extends string | null | undefined>(value: T): T {
  if (typeof value !== "string") return value;
  return value.replace(EM_DASH, ", ") as T;
}
