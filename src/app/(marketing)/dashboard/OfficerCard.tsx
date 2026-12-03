import { IconWhatsApp, IconArrowRight } from "@/components/icons";
import { buildOfficerSupportLink, type OfficerContact } from "@/lib/whatsapp";

export default function OfficerCard({ contact }: { contact: OfficerContact }) {
  const whatsAppLink = buildOfficerSupportLink(contact, "General compliance support");

  return (
    <a href={whatsAppLink} target="_blank" rel="noopener noreferrer" className="officer-card">
      <div className="officer-card-top">
        <span className="officer-card-wa" aria-label="WhatsApp">
          <IconWhatsApp />
        </span>
      </div>

      <h3>Speak to a Rulla Officer</h3>
      <p>
        A trained account officer who files what&apos;s due and helps
        explain your numbers.
      </p>

      <span className="officer-card-cta">
        Chat now
        <IconArrowRight className="btn-arrow" />
      </span>
    </a>
  );
}
