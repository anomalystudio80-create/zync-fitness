import { router } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { Screen } from "@/components/ui/Screen";
import { Body, Heading, Label } from "@/components/ui/Typography";
import { LEGAL_UPDATED, type LegalSection } from "@/content/legal";
import { FONTS, TYPE } from "@/lib/fonts";
import { ZYNC } from "@/lib/theme";

export function LegalScreen({
  title,
  sections,
}: {
  title: string;
  sections: LegalSection[];
}) {
  return (
    <Screen edges={{ bottom: false }}>
      <View className="flex-row items-center px-5 pb-2 pt-1">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => {
            if (router.canGoBack()) router.back();
          }}
          className="py-2 pr-4 active:opacity-70"
        >
          <Text style={styles.back}>Back</Text>
        </Pressable>
      </View>
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
      >
        <View className="px-5">
          <Label style={styles.kicker}>Zync</Label>
          <Heading accessibilityRole="header" style={styles.title}>
            {title}
          </Heading>
          <Body style={styles.updated}>Updated {LEGAL_UPDATED}</Body>
          {sections.map((section) => (
            <View key={section.heading} style={styles.section}>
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
  back: {
    fontFamily: FONTS.satoshiBold,
    fontSize: 15,
    color: ZYNC.steel,
    fontWeight: "700",
  },
  kicker: {
    fontSize: 11,
    letterSpacing: 1.6,
  },
  title: {
    marginTop: 4,
    fontSize: 28,
    letterSpacing: 0.3,
  },
  updated: {
    marginTop: 8,
    fontSize: 13,
    color: ZYNC.ghost,
  },
  section: {
    marginTop: 22,
  },
  heading: {
    ...TYPE.satoshiBold,
    fontSize: 16,
    color: ZYNC.ink,
  },
  paragraph: {
    marginTop: 8,
    fontSize: 15,
    lineHeight: 22,
    color: ZYNC.ghost,
  },
});
