import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getUserProfile } from "@/lib/supabase/queries";
import { loadRecipients } from "@/lib/businessDeadlines";
import { emailButton, emailLayout, escapeHtml, sendEmail, siteUrl } from "@/lib/email";

// Called by the admin dashboard right after an admin approves, flags or
// rejects a business's CAC number. Emails everyone who gets that
// business's alerts, so they don't have to log in to find out.

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as { businessId?: unknown } | null;
  const businessId = typeof body?.businessId === "string" ? body.businessId : null;
  if (!businessId) return NextResponse.json({ error: "businessId is required" }, { status: 400 });

  const supabase = await createSupabaseServerClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const me = await getUserProfile(supabase, userId);
  if (me?.role !== "admin") return NextResponse.json({ error: "Admins only" }, { status: 403 });

  let admin: ReturnType<typeof createSupabaseAdminClient>;
  try {
    admin = createSupabaseAdminClient();
  } catch {
    return NextResponse.json({ sent: false, reason: "not configured" });
  }

  const { data: b } = await admin
    .from("businesses")
    .select("id, legal_name, rc_bn_number, cac_status, cac_registered_name, cac_check_note")
    .eq("id", businessId)
    .maybeSingle();
  if (!b) return NextResponse.json({ error: "Business not found" }, { status: 404 });
  if (!["verified", "issue", "rejected"].includes(b.cac_status)) return NextResponse.json({ sent: false });

  const people = (await loadRecipients(admin, [b.id])).get(b.id) ?? [];
  if (people.length === 0) return NextResponse.json({ sent: false, reason: "no recipients" });

  const number = b.rc_bn_number ?? "your CAC number";
  const note = b.cac_check_note?.trim() || "";
  let subject: string;
  let lead: string;
  let next: string;
  if (b.cac_status === "verified") {
    subject = `CAC confirmed for ${b.legal_name}`;
    lead = `Good news. We checked <strong>${escapeHtml(number)}</strong> on the CAC register and confirmed it${
      b.cac_registered_name ? ` as <strong>${escapeHtml(b.cac_registered_name)}</strong>` : ""
    }.`;
    next = "Your CAC status on Rulla now shows as confirmed. There's nothing more you need to do.";
  } else if (b.cac_status === "issue") {
    subject = `Your CAC number needs attention | ${b.legal_name}`;
    lead = `We found <strong>${escapeHtml(number)}</strong> on the CAC register, but there's a problem${
      note ? `: <strong>${escapeHtml(note)}</strong>` : "."
    }`;
    next = "Open your dashboard to see what to do next. If you have questions, tap Get help there to message a Rulla officer.";
  } else {
    subject = `We couldn't confirm your CAC number | ${b.legal_name}`;
    lead = `We couldn't find <strong>${escapeHtml(number)}</strong> on the CAC register${note ? `. Reason: <strong>${escapeHtml(note)}</strong>` : "."}`;
    next = "Please check the number on your CAC certificate and enter it again on your dashboard. We'll check it again straight away.";
  }

  const html = emailLayout(
    `<p style="margin:0 0 14px">Hello,</p>
     <p style="margin:0 0 14px">${lead}</p>
     <p style="margin:0 0 20px">${escapeHtml(next)}</p>
     ${emailButton("Open my dashboard", `${siteUrl()}/dashboard`)}`,
    "You're getting this because this email is set to receive alerts for this business on Rulla."
  );
  const text = [lead.replace(/<[^>]+>/g, ""), next, `${siteUrl()}/dashboard`].join("\n\n");

  let sentCount = 0;
  for (const to of people) {
    const result = await sendEmail({ to, subject, html, text });
    if (result.ok) sentCount++;
  }
  return NextResponse.json({ sent: sentCount > 0, count: sentCount });
}
