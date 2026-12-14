import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Supabase email links (password reset, email confirmation) point here with
// a `code` param. We exchange it for a session (sets auth cookies) before
// sending the user on to wherever they actually need to land.
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = searchParams.get("next") ?? "/start";
  const safeNext = next.startsWith("/") ? next : "/start";

  if (code) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${origin}${safeNext}`);
    }
  }

  // A failed reset link goes back to the reset page so they can ask for a new one.
  const failed = safeNext === "/reset-password" ? "/forgot-password?error=link_expired" : "/login?error=link_expired";
  return NextResponse.redirect(`${origin}${failed}`);
}
