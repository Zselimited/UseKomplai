import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Email links from the Supabase templates point here with a token_hash.
// Unlike /auth/callback (which needs the same browser that asked for the
// email), this works when the link is opened on another phone, in the
// Gmail app's browser, or on a different computer.
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const next = searchParams.get("next") ?? (type === "recovery" ? "/reset-password" : "/start");
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/start";

  if (tokenHash && type) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) return NextResponse.redirect(`${origin}${safeNext}`);
  }

  const failed = type === "recovery" ? "/forgot-password?error=link_expired" : "/login?error=link_expired";
  return NextResponse.redirect(`${origin}${failed}`);
}
