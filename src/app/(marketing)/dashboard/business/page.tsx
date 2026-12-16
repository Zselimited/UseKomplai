import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getUserBusiness, getBusinessProfile, getUserProfile } from "@/lib/supabase/queries";
import { buildOfficerSupportLink, type OfficerContact } from "@/lib/whatsapp";
import AccountDetailsCard from "../AccountDetailsCard";
import BusinessDetailsCard from "../BusinessDetailsCard";
import OfficerCard from "../OfficerCard";
import AlertsCalendarCard from "../AlertsCalendarCard";
import AppShell from "../AppShell";
import FeedbackPrompt from "../FeedbackPrompt";

export const metadata: Metadata = {
  title: "Business profile | Rulla",
};

export default async function BusinessProfilePage() {
  const supabase = await createSupabaseServerClient();

  const { data: claimsData } = await supabase.auth.getClaims();
  const claims = claimsData?.claims;

  if (!claims) {
    redirect("/login?next=/dashboard/business");
  }

  const [business, userProfile] = await Promise.all([getUserBusiness(supabase, claims.sub), getUserProfile(supabase, claims.sub)]);

  if (!business) {
    redirect("/onboarding");
  }

  const [profile, alertSettings, requestHeaders] = await Promise.all([
    getBusinessProfile(supabase, business.id),
    // Null until the notifications migration has been run.
    supabase
      .from("businesses")
      .select("alert_emails, calendar_token")
      .eq("id", business.id)
      .maybeSingle()
      .then(({ data, error }) =>
        error || !data ? null : { alertEmails: (data.alert_emails as string[] | null) ?? [], calendarToken: data.calendar_token as string }
      ),
    headers(),
  ]);
  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host") ?? "www.getrulla.com";
  const proto = requestHeaders.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const siteOrigin = `${proto}://${host}`;
  const email = userProfile?.email ?? (typeof claims.email === "string" ? claims.email : "");
  const displayName = userProfile?.full_name?.trim() ?? "";

  const contact: OfficerContact = {
    contactName: displayName || null,
    businessName: business.legal_name,
    email: email || null,
    cacNumber: business.rc_bn_number,
    isRegistered: profile?.is_registered ?? null,
  };

  return (
    <AppShell
      greeting="Business profile"
      businessLine={business.legal_name}
      avatarLetter={(displayName[0] ?? email[0] ?? "?").toUpperCase()}
      notifications={[]}
      isAdmin={userProfile?.role === "admin"}
      supportLink={buildOfficerSupportLink(contact, "General compliance support")}
    >
      <Link href="/dashboard" prefetch={false} className="dash-back">
        ← Back to dashboard
      </Link>
      <div className="profile-grid">
        <div className="profile-main">
          <AccountDetailsCard profile={userProfile} fallbackEmail={email} businessName={business.legal_name} />
          <BusinessDetailsCard business={business} profile={profile} />
          <AlertsCalendarCard businessId={business.id} ownerEmail={email} siteOrigin={siteOrigin} settings={alertSettings} />
        </div>
        <aside className="profile-rail">
          <OfficerCard contact={contact} />
        </aside>
      </div>
      <FeedbackPrompt />
    </AppShell>
  );
}
