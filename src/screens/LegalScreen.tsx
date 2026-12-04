import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Text } from "@/components/ui/ScaledText";

import { PageHeader } from "@/components/ui/SectionHeading";
import { Screen } from "@/components/ui/Screen";
import { Body } from "@/components/ui/Typography";
import { legalUpdated, type LegalSection } from "@/content/legal";
import { TYPE } from "@/lib/fonts";
import { UI, ZYNC } from "@/lib/theme";
import { t } from "@/i18n";

export function LegalScreen({
  title,
  sections,
}: {
  title: string;
  sections: LegalSection[];
}) {
  return (
    <Screen edges={{ bottom: false }} glow="subtle">
      <View className="flex-row items-center px-5 pb-4 pt-1">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("common.back")}
          onPress={() => {
            if (router.canGoBack()) router.back();
          }}
          style={({ pressed }) => [styles.backPill, pressed && { opacity: 0.7 }]}
        >
          <MaterialCommunityIcons name="chevron-left" size={18} color={ZYNC.ink} />
          <Text style={styles.back}>{t("common.back")}</Text>
        </Pressable>
      </View>
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
      >
        <View className="px-5">
          <PageHeader kicker="Zync" title={title} />
          <View style={styles.updatedPill}>
            <MaterialCommunityIcons name="clock-outline" size={14} color={ZYNC.ghost} />
            <Body style={styles.updated}>{t("legal.updated", { date: legalUpdated() })}</Body>
          </View>
          {sections.map((section) => (
            <View key={section.heading} style={styles.section}>
              <View style={styles.accent} />
              <Text accessibilityRole="header" style={styles.heading}>
                {section.heading}
              </Text>
              {section.paragraphs.map((paragraph) => (
                <Body key={paragraph} style={styles.paragraph}>
                  {paragraph}
                </Body>
              ))}
            </View>
          ))}
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  backPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    paddingLeft: 8,
    paddingRight: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: UI.glassBorder,
    backgroundColor: UI.glassFill,
  },
  back: { ...TYPE.satoshiBold, fontSize: 14, color: ZYNC.ink },
  accent: { width: 28, height: 3, borderRadius: 2, marginBottom: 10, backgroundColor: ZYNC.orange },
  updatedPill: {
    alignSelf: "flex-start",
    marginTop: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: UI.glassBorder,
    backgroundColor: UI.glassFill,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  updated: { marginTop: 0, fontSize: 13, color: ZYNC.ghost },
  section: {
    marginTop: 14,
    borderRadius: UI.radius.card,
    borderWidth: 1,
    borderColor: UI.cardBorder,
    backgroundColor: ZYNC.surface,
    padding: 18,
  },
  heading: { ...TYPE.clash, fontSize: 18, lineHeight: 23, letterSpacing: -0.3, color: ZYNC.ink },
  paragraph: { marginTop: 8, fontSize: 15, lineHeight: 22, color: ZYNC.ghost },
});
