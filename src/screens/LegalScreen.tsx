import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { PageHeader } from "@/components/ui/SectionHeading";
import { Screen } from "@/components/ui/Screen";
import { Body } from "@/components/ui/Typography";
import { legalUpdated, type LegalSection } from "@/content/legal";
import { TYPE } from "@/lib/fonts";
import { ZYNC } from "@/lib/theme";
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
          style={styles.backPill}
          className="active:opacity-70"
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
          <Body style={styles.updated}>{t("legal.updated", { date: legalUpdated() })}</Body>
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
    borderColor: "rgba(255,255,255,0.10)",
    backgroundColor: "rgba(28,30,38,0.88)",
  },
  back: {
    ...TYPE.satoshiBold,
    fontSize: 14,
    color: ZYNC.ink,
  },
  accent: {
    width: 24,
    height: 3,
    borderRadius: 2,
    marginBottom: 10,
    backgroundColor: ZYNC.orange,
  },
  updated: {
    marginTop: 8,
    fontSize: 13,
    color: ZYNC.ghost,
  },
  section: {
    marginTop: 18,
    padding: 16,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    backgroundColor: "rgba(28,30,38,0.88)",
  },
  heading: {
    ...TYPE.clash,
    fontSize: 17,
    color: ZYNC.ink,
  },
  paragraph: {
    marginTop: 8,
    fontSize: 15,
    lineHeight: 22,
    color: ZYNC.ghost,
  },
});
