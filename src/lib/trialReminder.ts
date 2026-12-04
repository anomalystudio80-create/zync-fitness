import * as Notifications from "expo-notifications";

import { t } from "@/i18n";
import { trackPaywallEvent } from "@/lib/paywallEvents";
import { trialReminderDate, type ReminderCapability } from "@/lib/subscription/trial";

const REMINDER_ID = "zync-trial-reminder";

/** "denied" only when iOS won't let us ask again; undetermined still counts as available. */
export async function getReminderCapability(): Promise<ReminderCapability> {
  try {
    const status = await Notifications.getPermissionsAsync();
    if (status.granted) return "available";
    return status.canAskAgain ? "available" : "denied";
  } catch {
    return "denied";
  }
}

/**
 * Local notification 2 days before a free trial converts. Asks permission at
 * that moment (right after the trial starts); does nothing if declined.
 * Returns true when a reminder is scheduled.
 */
export async function scheduleTrialReminder(expiresAt: Date | null, priceLine: string): Promise<boolean> {
  const at = trialReminderDate(expiresAt, new Date());
  if (!at) {
    trackPaywallEvent("trial_reminder_skipped", { reason: "too-late" });
    return false;
  }
  try {
    let permission = await Notifications.getPermissionsAsync();
    if (!permission.granted && permission.canAskAgain) {
      permission = await Notifications.requestPermissionsAsync();
    }
    if (!permission.granted) {
      trackPaywallEvent("trial_reminder_skipped", { reason: "no-permission" });
      return false;
    }
    await Notifications.cancelScheduledNotificationAsync(REMINDER_ID).catch(() => undefined);
    await Notifications.scheduleNotificationAsync({
      identifier: REMINDER_ID,
      content: {
        title: t("notify.trialEndsTitle"),
        body: t("notify.trialEndsBody", { price: priceLine }),
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at },
    });
    trackPaywallEvent("trial_reminder_scheduled", { at: at.toISOString() });
    return true;
  } catch {
    trackPaywallEvent("trial_reminder_skipped", { reason: "error" });
    return false;
  }
}
