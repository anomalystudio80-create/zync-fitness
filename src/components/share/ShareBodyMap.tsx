import { StyleSheet, View } from "react-native";

import { USE_KIT_BODY_MAP } from "@/components/avatar/kit/assets";
import { useKitBodyMap } from "@/components/avatar/kit/bodyMapRuntime";
import { KitImageStack } from "@/components/avatar/kit/KitImageStack";
import { ImageStackBody } from "@/components/avatar/minimal/ImageStackBody";
import { useMinimalBodyMap } from "@/components/avatar/minimal/bodyMapRuntime";
import type { MuscleGroup } from "@/lib/muscles";
import type { MuscleStateMap } from "@/services/database";
import type { BiologicalSex } from "@/types/database";

type Props = {
  facing: "front" | "back";
  states: Partial<MuscleStateMap>;
  targeted: MuscleGroup[];
  sex?: BiologicalSex | null;
};

/**
 * Capture-friendly Body Map: same kit / minimal paint as AnatomyAvatar, but
 * the Image stack compositor (view-shot cannot snapshot a Skia Canvas).
 */
export function ShareBodyMap({ facing, states, targeted, sex = "male" }: Props) {
  return USE_KIT_BODY_MAP ? (
    <KitShareMap facing={facing} states={states} targeted={targeted} sex={sex} />
  ) : (
    <MinimalShareMap facing={facing} states={states} targeted={targeted} sex={sex} />
  );
}

function KitShareMap({ facing, states, targeted, sex }: Props) {
  const { layout, setLayout, artBox, zones, baseSource, contentOffset } = useKitBodyMap({
    states,
    facing,
    targeted,
    sex,
    active: false,
    preferPngBase: true,
  });

  return (
    <View
      collapsable={false}
      style={styles.root}
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        setLayout((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
      }}
    >
      {artBox && layout.width > 0 ? (
        <View
          collapsable={false}
          style={[styles.art, { left: artBox.x, top: artBox.y, width: artBox.width, height: artBox.height }]}
        >
          <View
            collapsable={false}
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
              active={false}
            />
          </View>
        </View>
      ) : null}
    </View>
  );
}

function MinimalShareMap({ facing, states, targeted, sex }: Props) {
  const { layout, setLayout, artBox, zones, baseSource } = useMinimalBodyMap({
    states,
    facing,
    targeted,
    sex,
    active: false,
    preferPngBase: true,
  });

  return (
    <View
      collapsable={false}
      style={styles.root}
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        setLayout((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
      }}
    >
      {artBox && layout.width > 0 ? (
        <View
          collapsable={false}
          style={[styles.art, { left: artBox.x, top: artBox.y, width: artBox.width, height: artBox.height }]}
        >
          <ImageStackBody
            base={baseSource}
            zones={zones}
            width={artBox.width}
            height={artBox.height}
            active={false}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, width: "100%", height: "100%" },
  art: { position: "absolute", overflow: "hidden" },
});
