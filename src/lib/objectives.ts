import type { ComponentProps } from "react";
import type { MaterialCommunityIcons } from "@expo/vector-icons";

import type { Objective } from "@/types/database";
import { t } from "@/i18n";

type IconName = ComponentProps<typeof MaterialCommunityIcons>["name"];

export type ObjectiveMeta = {
  label: string;
  /** One-line promise shown under the label during onboarding. */
  tagline: string;
  icon: IconName;
  /** Injected into the AI system prompt so programming matches intent. */
  aiBrief: string;
};

export const OBJECTIVE_META: Record<Objective, ObjectiveMeta> = {
  Hypertrophy: {
    get label() { return t("objectives.Hypertrophy.label"); },
    get tagline() { return t("objectives.Hypertrophy.tagline"); },
    icon: "arm-flex",
    aiBrief:
      "Prioritise hypertrophy: 8-15 rep ranges, 10-20 weekly sets per muscle group, " +
      "and steady progressive overload.",
  },
  Strength: {
    get label() { return t("objectives.Strength.label"); },
    get tagline() { return t("objectives.Strength.tagline"); },
    icon: "weight-lifter",
    aiBrief:
      "Prioritise maximal strength: compound lifts in the 3-6 rep range, longer rest " +
      "periods, and intensity over total volume.",
  },
  Marathon: {
    get label() { return t("objectives.Marathon.label"); },
    get tagline() { return t("objectives.Marathon.tagline"); },
    icon: "run-fast",
    aiBrief:
      "Prioritise aerobic endurance: mostly zone 2 volume with one weekly quality " +
      "session, plus minimal-fatigue strength work to stay injury-free.",
  },
  "Fat Loss": {
    get label() { return t("objectives.Fat_Loss.label"); },
    get tagline() { return t("objectives.Fat_Loss.tagline"); },
    icon: "fire",
    aiBrief:
      "Prioritise fat loss while retaining muscle: keep loads meaningful, add " +
      "circuits and conditioning, and respect that recovery is slower in a deficit.",
  },
  "General Health": {
    get label() { return t("objectives.General_Health.label"); },
    get tagline() { return t("objectives.General_Health.tagline"); },
    icon: "heart-pulse",
    aiBrief:
      "Prioritise general health: balanced full-body work, mobility, and consistency " +
      "over intensity. Never prescribe punishing sessions.",
  },
};
