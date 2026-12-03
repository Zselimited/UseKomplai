// The Rulla officer's WhatsApp line. Click-to-chat uses the standard
// https://wa.me/<digits>?text=<message> scheme (no country "+", no spaces).
// WhatsApp opens with the message typed in but not sent, so the user can
// review and edit it before pressing send. Nothing is sent automatically.
const OFFICER_WHATSAPP_NUMBER = "2347067599891";

export function buildOfficerWhatsAppLink(message: string): string {
  return `https://wa.me/${OFFICER_WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
}

/** The signed-in user's details, prefilled into every officer message. */
export type OfficerContact = {
  contactName: string | null;
  businessName: string | null;
  email: string | null;
  cacNumber: string | null;
  isRegistered: boolean | null;
};

/**
 * Builds the standard "Speak to a Rulla Officer" message from the user's
 * own business profile. `area` is the compliance obligation they tapped,
 * e.g. "VAT (Value Added Tax)", or a general request when none was chosen.
 */
export function buildOfficerSupportMessage(contact: OfficerContact, area: string): string {
  const cac = contact.cacNumber?.trim()
    ? contact.cacNumber.trim()
    : contact.isRegistered === true
      ? "Not provided"
      : "Not Registered";

  return [
    "Hello Rulla Officer,",
    "",
    "I need assistance with my business compliance.",
    "",
    "Here are my business details:",
    "",
    `Contact Name: ${contact.contactName?.trim() || "Not provided"}`,
    `Business Name: ${contact.businessName?.trim() || "Not provided"}`,
    `Email Address: ${contact.email?.trim() || "Not provided"}`,
    `CAC Registration Number: ${cac}`,
    "",
    `Area of Assistance: ${area}`,
    "",
    "I would appreciate your guidance on the requirements, necessary documentation and action required.",
    "",
    "Thank you. I look forward to your response.",
  ].join("\n");
}

export function buildOfficerSupportLink(contact: OfficerContact, area: string): string {
  return buildOfficerWhatsAppLink(buildOfficerSupportMessage(contact, area));
}
