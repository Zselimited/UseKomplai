/**
 * Server-only: checks a CAC number against the CAC register through Dojah
 * (https://docs.dojah.io/docs/nigeria/lookup-cac). Only runs when
 * DOJAH_APP_ID and DOJAH_SECRET_KEY are set on the server. Without them
 * every number waits for a Rulla admin to confirm it by hand.
 *
 * Never import this from a Client Component, it reads secret keys.
 */
import { normalizeCacNumber } from "@/lib/cac";

export type RegisterLookup =
  | { outcome: "found"; registeredName: string; registerStatus: string | null }
  | { outcome: "not_found" }
  | { outcome: "unavailable"; reason: string };

const DOJAH_COMPANY_TYPE: Record<string, string> = {
  RC: "COMPANY",
  BN: "BUSINESS_NAME",
  IT: "INCORPORATED_TRUSTEES",
  LP: "LIMITED_PARTNERSHIP",
  LLP: "LIMITED_LIABILITY_PARTNERSHIP",
};

export function cacProviderConfigured(): boolean {
  return !!process.env.DOJAH_APP_ID && !!process.env.DOJAH_SECRET_KEY;
}

export async function lookupCacRegister(rawNumber: string): Promise<RegisterLookup> {
  const appId = process.env.DOJAH_APP_ID;
  const secret = process.env.DOJAH_SECRET_KEY;
  if (!appId || !secret) return { outcome: "unavailable", reason: "No verification provider connected yet." };

  const match = /^(LLP|RC|BN|IT|LP)(\d+)$/.exec(normalizeCacNumber(rawNumber));
  if (!match) return { outcome: "not_found" };
  const [, prefix, digits] = match;

  const base = process.env.DOJAH_BASE_URL || "https://api.dojah.io";
  const url = `${base}/api/v1/kyc/cac/basic?rc_number=${encodeURIComponent(digits)}&company_type=${DOJAH_COMPANY_TYPE[prefix]}`;

  let response: Response;
  try {
    response = await fetch(url, {
      headers: { AppId: appId, Authorization: secret },
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    return { outcome: "unavailable", reason: "The CAC register didn't respond. We'll check it by hand." };
  }

  if (response.status === 404) return { outcome: "not_found" };
  if (!response.ok) {
    return { outcome: "unavailable", reason: `Verification provider error (${response.status}). We'll check it by hand.` };
  }

  const body = (await response.json().catch(() => null)) as { entity?: Record<string, unknown> } | null;
  const entity = body?.entity;
  const name = typeof entity?.company_name === "string" ? entity.company_name.trim() : "";
  if (!entity || !name) return { outcome: "not_found" };
  return {
    outcome: "found",
    registeredName: name,
    registerStatus: typeof entity.status === "string" ? entity.status : null,
  };
}

/** Words that differ between how people write their name and how CAC stores it. */
const NOISE = /\b(LIMITED|LTD|PLC|NIGERIA|NIG|ENTERPRISES?|VENTURES?|INTERNATIONAL|INTL|COMPANY|CO|AND|THE|GLOBAL|SERVICES?|RESOURCES?|INVESTMENTS?)\b/g;

function simplifyName(name: string): string {
  return name
    .toUpperCase()
    .replace(/&/g, " AND ")
    .replace(/[^A-Z0-9 ]/g, " ")
    .replace(NOISE, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * True when the name the business gave and the name on the CAC register
 * are clearly the same business ("Freepin Ltd" and "FREEPIN LIMITED").
 * Anything less certain goes to a person instead of being guessed.
 */
export function namesMatch(given: string, registered: string): boolean {
  const a = simplifyName(given);
  const b = simplifyName(registered);
  if (!a || !b) return false;
  return a === b || a.replace(/ /g, "") === b.replace(/ /g, "");
}
