import type { Metadata } from "next";
import AssessmentFlow from "./AssessmentFlow";

export const metadata: Metadata = {
  title: "Compliance Assessment | Rulla",
  description:
    "Answer a few questions about your business and see which CAC and tax filings likely apply to you.",
};

// Public, no login required. This is intentionally NOT in proxy.ts's
// protected-paths list.
export default function AssessmentPage() {
  return <AssessmentFlow />;
}
