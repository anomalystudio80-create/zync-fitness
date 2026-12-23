import { Pressable, StyleSheet, View } from "react-native";

import { USE_KIT_BODY_MAP } from "@/components/avatar/kit/assets";
import { useKitBodyMap } from "@/components/avatar/kit/bodyMapRuntime";
import { KitImageStack } from "@/components/avatar/kit/KitImageStack";
import { ImageStackBody } from "@/components/avatar/minimal/ImageStackBody";
import {
  useMinimalBodyMap,
  type AnatomyAvatarProps,
} from "@/components/avatar/minimal/bodyMapRuntime";
import { t } from "@/i18n";

export type { AnatomyAvatarProps } from "@/components/avatar/minimal/bodyMapRuntime";

/**
 * Web / default body map.
 * Kit (ChatGPT ceramic + exclusive masks) is the 1.2 default; set
 * USE_KIT_BODY_MAP=false to roll back to minimal v3.
 */
export function AnatomyAvatar(props: AnatomyAvatarProps) {
  return USE_KIT_BODY_MAP ? <KitAnatomyAvatar {...props} /> : <MinimalAnatomyAvatar {...props} />;
}

function KitAnatomyAvatar({
  states = {},
  facing = "front",
  targeted = [],
  selected = null,
  onSelectMuscle,
  compact = false,
  sex = "male",
  active = true,
}: AnatomyAvatarProps) {
  void compact;
  const { layout, setLayout, artBox, onTap, zones, baseSource, contentOffset } = useKitBodyMap({
    states,
    facing,
    targeted,
    selected,
    onSelectMuscle,
    sex,
    active,
    preferPngBase: true,
  });

  return (
    <View
      style={styles.root}
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        setLayout((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
      }}
      accessibilityLabel={t("avatar.bodyMap")}
      testID="anatomy-avatar-kit"
    >
      {artBox && layout.width > 0 ? (
        <Pressable
          disabled={!onSelectMuscle}
          onPress={(event) => onTap(event.nativeEvent.locationX, event.nativeEvent.locationY)}
          style={StyleSheet.absoluteFill}
          hitSlop={8}
          accessibilityRole={onSelectMuscle ? "button" : undefined}
          accessibilityLabel={onSelectMuscle ? t("avatar.pickMuscle") : undefined}
        >
          <View style={[styles.art, { left: artBox.x, top: artBox.y, width: artBox.width, height: artBox.height }]}>
            <View
              style={{
                width: artBox.width,
                height: artBox.height,
                transform: [
                  { translateX: contentOffset.dx * artBox.scale },
                  { translateY: contentOffset.dy * artBox.scale },
                ],
              }}
            >
              <KitImageStack
                base={baseSource}
                zones={zones}
                width={artBox.width}
                height={artBox.height}
                active={active}
              />
            </View>
          </View>
        </Pressable>
      ) : null}
    </View>
  );
}

function MinimalAnatomyAvatar({
  states = {},
  facing = "front",
  targeted = [],
  selected = null,
  onSelectMuscle,
  compact = false,
  sex = "male",
  active = true,
}: AnatomyAvatarProps) {
  void compact;
  const { layout, setLayout, artBox, onTap, zones, baseSource } = useMinimalBodyMap({
    states,
    facing,
    targeted,
    selected,
    onSelectMuscle,
    sex,
    active,
    preferPngBase: true,
  });

  return (
    <View
      style={styles.root}
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        setLayout((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
      }}
      accessibilityLabel={t("avatar.bodyMap")}
      testID="anatomy-avatar-minimal"
    >
      {artBox && layout.width > 0 ? (
        <Pressable
          disabled={!onSelectMuscle}
          onPress={(event) => onTap(event.nativeEvent.locationX, event.nativeEvent.locationY)}
          style={StyleSheet.absoluteFill}
          accessibilityRole={onSelectMuscle ? "button" : undefined}
          accessibilityLabel={onSelectMuscle ? t("avatar.pickMuscle") : undefined}
        >
          <View style={[styles.art, { left: artBox.x, top: artBox.y, width: artBox.width, height: artBox.height }]}>
            <ImageStackBody
              base={baseSource}
              zones={zones}
              width={artBox.width}
              height={artBox.height}
              active={active}
            />
          </View>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, width: "100%", height: "100%" },
  art: { position: "absolute", overflow: "hidden" },
});
