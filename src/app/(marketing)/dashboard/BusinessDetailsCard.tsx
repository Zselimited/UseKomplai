import type { Business, BusinessProfile } from "@/lib/supabase/queries";
import { IconBuilding } from "@/components/icons";

const FILING_STATUS_LABELS: Record<string, string> = {
  regularly: "Yes, regularly",
  sometimes: "Sometimes",
  no: "No",
  not_applicable: "Not applicable",
  unsure: "Not sure",
};

const CAC_RETURN_LABELS: Record<string, string> = {
  this_year: "This year",
  last_year: "Last year",
  over_a_year_ago: "Over a year ago",
  never: "Never",
  unsure: "Not sure",
};

const TURNOVER_BAND_LABELS: Record<string, string> = {
  none: "Not generating revenue yet",
  under_5m: "Below ₦5m",
  "5m_25m": "₦5m–₦25m",
  "25m_50m": "₦25m–₦50m",
  "50m_100m": "₦50m–₦100m",
  "100m_500m": "₦100m–₦500m",
  above_500m: "Above ₦500m",
};

export const BUSINESS_TYPE_LABELS: Record<string, string> = {
  sole_proprietorship: "Sole Proprietorship / Business Name",
  llc: "Limited Liability Company",
  partnership: "Partnership",
  llp: "Limited Liability Partnership (LLP)",
  incorporated_trustee: "Incorporated Trustee (NGO / Association)",
  other: "Other",
};

function FilingStatusPill({ value }: { value: string | null | undefined }) {
  if (!value) {
    return <span className="status-pill status-not_enough_info">Not provided</span>;
  }
  const label = FILING_STATUS_LABELS[value] ?? value;
  const tone =
    value === "regularly" ? "status-likely_applicable" : value === "sometimes" ? "status-needs_review" : "status-may_apply";
  return <span className={`status-pill ${tone}`}>{label}</span>;
}

function yesNo(value: boolean | null | undefined): string {
  if (value === true) return "Yes";
  if (value === false) return "No";
  return "Not provided";
}

/** Full business profile, shown on its own screen (/dashboard/business). */
export default function BusinessDetailsCard({
  business,
  profile,
}: {
  business: Business;
  profile: BusinessProfile | null;
}) {
  const typeLabel = business.business_type
    ? BUSINESS_TYPE_LABELS[business.business_type] ?? business.business_type
    : "Not provided";
  const turnover = profile?.estimated_annual_revenue_band;

  const rows: { label: string; value: React.ReactNode }[] = [
    { label: "Business name", value: business.legal_name },
    { label: "Business type", value: typeLabel },
    { label: "Registered with CAC", value: yesNo(profile?.is_registered) },
    { label: "RC / BN number", value: business.rc_bn_number || "Not provided" },
    { label: "Date registered", value: business.date_registered || "Not provided" },
    { label: "Industry", value: business.industry || "Not provided" },
    { label: "Main state", value: business.state_of_operation || "Not provided" },
    { label: "Operates in more than one state", value: yesNo(business.operates_in_multiple_states) },
    { label: "Has employees", value: yesNo(profile?.has_employees) },
    { label: "Number of employees", value: profile?.number_of_employees ?? "Not provided" },
    { label: "Pays contractors or vendors", value: yesNo(profile?.uses_contractors) },
    { label: "Annual turnover", value: turnover ? TURNOVER_BAND_LABELS[turnover] ?? turnover : "Not provided" },
    { label: "Files VAT returns", value: <FilingStatusPill value={profile?.vat_filing_status} /> },
    { label: "Remits PAYE", value: <FilingStatusPill value={profile?.paye_filing_status} /> },
    { label: "Deducts/remits WHT", value: <FilingStatusPill value={profile?.wht_filing_status} /> },
    {
      label: "Last CAC annual return",
      value: profile?.cac_last_return_status
        ? CAC_RETURN_LABELS[profile.cac_last_return_status] ?? profile.cac_last_return_status
        : "Not provided",
    },
  ];

  return (
    <section className="card dash-section">
      <div className="modal-detail-head" style={{ marginBottom: "1rem" }}>
        <span className="obligation-icon">
          <IconBuilding />
        </span>
        <div>
          <h2 className="dash-section-title" style={{ marginBottom: 0 }}>
            {business.legal_name}
          </h2>
          <span className="obligation-code" style={{ textTransform: "none" }}>
            {typeLabel}
          </span>
        </div>
      </div>

      <dl className="data-list">
        {rows.map((row) => (
          <div className="data-row" key={row.label}>
            <dt>{row.label}</dt>
            <dd>{row.value}</dd>
          </div>
        ))}
      </dl>

      {business.description && (
        <p className="muted" style={{ fontSize: "0.85rem", marginTop: "1rem" }}>
          {business.description}
        </p>
      )}

      <p className="muted" style={{ fontSize: "0.8rem", marginTop: "1rem" }}>
        To change a compliance answer, open the matching area on your dashboard and update it there. Your score
        updates straight away.
      </p>
    </section>
  );
}
