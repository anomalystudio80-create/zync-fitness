import { termsSections } from "@/content/legal";
import { LegalScreen } from "@/screens/LegalScreen";
import { t, useI18n } from "@/i18n";

export default function TermsRoute() {
  useI18n();
  return <LegalScreen title={t("legal.terms")} sections={termsSections()} />;
}
