import { TERMS_SECTIONS } from "@/content/legal";
import { LegalScreen } from "@/screens/LegalScreen";

export default function TermsRoute() {
  return <LegalScreen title="Terms" sections={TERMS_SECTIONS} />;
}
