import { PRIVACY_SECTIONS } from "@/content/legal";
import { LegalScreen } from "@/screens/LegalScreen";

export default function PrivacyRoute() {
  return <LegalScreen title="Privacy" sections={PRIVACY_SECTIONS} />;
}
