import { privacySections } from "@/content/legal";
import { LegalScreen } from "@/screens/LegalScreen";
import { t, useI18n } from "@/i18n";

export default function PrivacyRoute() {
  useI18n();
  return <LegalScreen title={t("legal.privacy")} sections={privacySections()} />;
}
