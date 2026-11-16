import AsyncStorage from "@react-native-async-storage/async-storage";
import { getLocales } from "expo-localization";
import i18n from "i18next";
import { initReactI18next, useTranslation } from "react-i18next";

import en from "./en";
import es from "./es";

export type AppLanguage = "en" | "es";

const STORAGE_KEY = "zync.language";

function deviceLanguage(): AppLanguage {
  try {
    const code = getLocales()[0]?.languageCode?.toLowerCase() ?? "en";
    return code.startsWith("es") ? "es" : "en";
  } catch {
    return "en";
  }
}

void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, es: { translation: es } },
  lng: deviceLanguage(),
  fallbackLng: "en",
  interpolation: { escapeValue: false },
  returnNull: false,
});

// Apply a saved choice as soon as storage answers.
void AsyncStorage.getItem(STORAGE_KEY)
  .then((saved) => {
    if ((saved === "en" || saved === "es") && saved !== i18n.language) {
      void i18n.changeLanguage(saved);
    }
  })
  .catch(() => undefined);

export function getLanguage(): AppLanguage {
  return i18n.language?.startsWith("es") ? "es" : "en";
}

export async function setLanguage(lang: AppLanguage): Promise<void> {
  await i18n.changeLanguage(lang);
  try {
    await AsyncStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // Non-fatal: the choice still applies for this session.
  }
}

/** Translation hook: `const { t, language, setLanguage } = useI18n();` */
export function useI18n() {
  const { t } = useTranslation();
  return { t, language: getLanguage(), setLanguage };
}

/** Non-hook translate for alerts, services, and module-level helpers. */
export const t = i18n.t.bind(i18n);

export default i18n;
