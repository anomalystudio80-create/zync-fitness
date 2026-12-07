import { Pressable, StyleSheet, View } from "react-native";

import { ImageStackBody } from "@/components/avatar/minimal/ImageStackBody";
import {
  useMinimalBodyMap,
  type AnatomyAvatarProps,
} from "@/components/avatar/minimal/bodyMapRuntime";
import { t } from "@/i18n";

export type { AnatomyAvatarProps } from "@/components/avatar/minimal/bodyMapRuntime";

/**
 * Web / default body map: PNG base + tinted greyscale mask Images.
 * Native builds resolve `AnatomyAvatar.native.tsx` (Skia) instead.
 */
export function AnatomyAvatar({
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
