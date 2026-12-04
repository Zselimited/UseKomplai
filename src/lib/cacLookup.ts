import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * True when another business on Rulla already uses this CAC number.
 * Returns false if the check itself fails, the database trigger is the
 * backstop in that case.
 */
export async function cacNumberTaken(
  supabase: SupabaseClient,
  number: string,
  businessId?: string | null
): Promise<boolean> {
  const { data, error } = await supabase.rpc("cac_number_in_use", {
    p_number: number,
    p_business_id: businessId ?? null,
  });
  if (error) return false;
  return data === true;
}

/** True for the database error raised when a CAC number is already used. */
export function isCacTakenError(error: { message?: string } | null | undefined): boolean {
  return !!error?.message?.includes("cac_number_taken");
}

/** Asks the server to check the saved CAC number against the CAC register. */
export async function requestCacCheck(businessId: string): Promise<void> {
  try {
    await fetch("/api/cac/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ businessId }),
    });
  } catch {
    // The admin queue still picks it up for a manual check.
  }
}
