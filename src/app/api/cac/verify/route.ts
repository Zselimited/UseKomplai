import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getUserProfile } from "@/lib/supabase/queries";
import { cacProviderConfigured, lookupCacRegister, namesMatch } from "@/lib/cacVerify";
import { sendCacOfficerAlert } from "@/lib/officerAlert";
import { BUSINESS_TYPE_LABELS } from "@/app/(marketing)/dashboard/BusinessDetailsCard";

// Called by the app right after a business saves a CAC number.
//  1. If a verification provider is connected, checks the CAC register.
//  2. If the number still needs a person, alerts the Rulla officer on
//     WhatsApp (once per number) so they can check the CAC public search
//     and approve it on the admin dashboard.
// Only a member of the business can trigger it, and results are written
// with the service key because business users are never allowed to set
// them (see guard_business_cac).

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as { businessId?: unknown } | null;
  const businessId = typeof body?.businessId === "string" ? body.businessId : null;
  if (!businessId) return NextResponse.json({ error: "businessId is required" }, { status: 400 });

  const supabase = await createSupabaseServerClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const { data: business } = await supabase
    .from("businesses")
    .select(
      "id, legal_name, rc_bn_number, business_type, industry, state_of_operation, cac_status, cac_officer_notified_at, business_members!inner(user_id)"
    )
    .eq("id", businessId)
    .eq("business_members.user_id", userId)
    .maybeSingle();
  if (!business) return NextResponse.json({ error: "Business not found" }, { status: 404 });

  if (business.cac_status !== "pending" || !business.rc_bn_number) {
    return NextResponse.json({ status: business.cac_status });
  }

  let admin: ReturnType<typeof createSupabaseAdminClient>;
  try {
    admin = createSupabaseAdminClient();
  } catch {
    // No service key on this server: the number still shows in the admin queue.
    return NextResponse.json({ status: "pending", manual: true });
  }

  let status = "pending";

  if (cacProviderConfigured()) {
    const result = await lookupCacRegister(business.rc_bn_number);
    if (result.outcome !== "unavailable") {
      let update: Record<string, string | null>;
      if (result.outcome === "not_found") {
        update = {
          cac_status: "rejected",
          cac_registered_name: null,
          cac_register_status: null,
          cac_check_note: "This number isn't on the CAC register for the legal structure you chose.",
        };
      } else {
        const inactive = !!result.registerStatus && /inactive|not active|struck|dissolved/i.test(result.registerStatus);
        const confident = namesMatch(business.legal_name, result.registeredName) && !inactive;
        update = {
          cac_status: confident ? "verified" : "pending",
          cac_registered_name: result.registeredName,
          cac_register_status: result.registerStatus,
          cac_check_note: confident
            ? null
            : inactive
              ? `Found on the CAC register but marked "${result.registerStatus}". A Rulla officer will confirm.`
              : `Registered as "${result.registeredName}". A Rulla officer will confirm it's your business.`,
        };
      }
      const { error } = await admin
        .from("businesses")
        .update({ ...update, cac_checked_at: new Date().toISOString(), cac_check_method: "provider", cac_checked_by: null })
        .eq("id", business.id)
        .eq("rc_bn_number", business.rc_bn_number)
        .eq("cac_status", "pending");
      if (!error) status = update.cac_status as string;
    }
  }

  if (status === "pending" && !business.cac_officer_notified_at) {
    // Claim the alert first so two quick saves never send it twice.
    const { data: claimed } = await admin
      .from("businesses")
      .update({ cac_officer_notified_at: new Date().toISOString() })
      .eq("id", business.id)
      .eq("rc_bn_number", business.rc_bn_number)
      .is("cac_officer_notified_at", null)
      .select("id");

    if (claimed?.length) {
      const owner = await getUserProfile(supabase, userId);
      const origin = process.env.NEXT_PUBLIC_SITE_URL || request.nextUrl.origin;
      const sent = await sendCacOfficerAlert({
        businessName: business.legal_name,
        cacNumber: business.rc_bn_number,
        businessType: business.business_type
          ? BUSINESS_TYPE_LABELS[business.business_type] ?? business.business_type
          : "Not set",
        state: business.state_of_operation,
        industry: business.industry,
        ownerName: owner?.full_name ?? null,
        ownerEmail: owner?.email ?? null,
        ownerPhone: owner?.phone ?? null,
        adminUrl: `${origin}/admin/business/${business.id}`,
      });
      // Nothing set up yet: free the claim so a later save can try again.
      if (!sent) {
        await admin.from("businesses").update({ cac_officer_notified_at: null }).eq("id", business.id);
      }
    }
  }

  return NextResponse.json({ status });
}
