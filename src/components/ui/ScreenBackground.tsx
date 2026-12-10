import type { ReactNode } from "react";
import {
  Image,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { useAnimatedStyle, type SharedValue } from "react-native-reanimated";

import { hexAlpha } from "@/lib/routines/splitVisual";
import { ZYNC } from "@/lib/theme";

import grainTile from "../../../assets/textures/grain.png";
import circuitTile from "../../../assets/textures/brand-circuit.png";

type Props = {
  /** Focused split accent (mesh + floor glow). */
  color: string;
  /** Second gradient stop for the mesh. */
  secondary?: string;
  /** Optional crossfade target accent. */
  nextColor?: string;
  nextSecondary?: string;
  /**
   * 0 = `color`, 1 = `nextColor`. Pass a Reanimated shared value while swiping;
   * omit for a static screen.
   */
  blend?: SharedValue<number>;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
};

/**
 * Dark readable backdrop for the split carousel + custom-routine paywall:
 * multi-blob color mesh, top spotlight cone, floor glow, fine grain, and a
 * faint brand circuit/lightning tile. Static textures over live blur.
 */
export function ScreenBackground({
  color,
  secondary,
  nextColor,
  nextSecondary,
  blend,
  style,
  children,
}: Props) {
  const mid = secondary ?? color;
  const nextA = nextColor ?? color;
  const nextB = nextSecondary ?? nextA;

  const meshA = useAnimatedStyle(() => {
    if (!blend) return { opacity: 1 };
    const t = Math.min(1, Math.max(0, blend.value));
    return { opacity: 1 - t };
  });
  const meshB = useAnimatedStyle(() => {
    if (!blend) return { opacity: 0 };
    return { opacity: Math.min(1, Math.max(0, blend.value)) };
  });

  return (
    <View style={[styles.root, style]} pointerEvents="box-none">
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: ZYNC.obsidian }]} />

        <Animated.View style={[StyleSheet.absoluteFill, meshA]}>
          <MeshBlobs a={color} b={mid} />
          <FloorGlow color={color} />
        </Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, meshB]}>
          <MeshBlobs a={nextA} b={nextB} />
          <FloorGlow color={nextA} />
        </Animated.View>

        <LinearGradient
          colors={["rgba(255,255,255,0.14)", "rgba(255,255,255,0.04)", "transparent"]}
          locations={[0, 0.28, 0.7]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={styles.spotlight}
        />
        <LinearGradient
          colors={["rgba(255,255,255,0.06)", "transparent"]}
          start={{ x: 0.15, y: 0 }}
          end={{ x: 0.85, y: 0.55 }}
          style={styles.rayLeft}
        />
        <LinearGradient
          colors={["rgba(255,255,255,0.05)", "transparent"]}
          start={{ x: 0.85, y: 0 }}
          end={{ x: 0.2, y: 0.5 }}
          style={styles.rayRight}
        />

        <Image source={grainTile} style={styles.grain} resizeMode="repeat" />
        <Image source={circuitTile} style={styles.circuit} resizeMode="repeat" />
      </View>
      {children}
    </View>
  );
}

function MeshBlobs({ a, b }: { a: string; b: string }) {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <View
        style={[
          styles.blob,
          {
            top: "8%",
            left: "8%",
            width: "70%",
            height: "42%",
            backgroundColor: hexAlpha(a, 0.33),
          },
        ]}
      />
      <View
        style={[
          styles.blob,
          {
            top: "18%",
            right: "-8%",
            width: "58%",
            height: "36%",
            backgroundColor: hexAlpha(b, 0.22),
          },
        ]}
      />
      <View
        style={[
          styles.blob,
          {
            top: "42%",
            left: "-12%",
            width: "55%",
            height: "34%",
            backgroundColor: hexAlpha(b, 0.16),
          },
        ]}
      />
      <LinearGradient
        colors={[hexAlpha(a, 0.2), hexAlpha(b, 0.08), "transparent"]}
        locations={[0, 0.45, 1]}
        start={{ x: 0.5, y: 0.2 }}
        end={{ x: 0.5, y: 0.95 }}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

function FloorGlow({ color }: { color: string }) {
  return (
    <>
      <LinearGradient
        colors={[hexAlpha(color, 0), hexAlpha(color, 0.2), hexAlpha(color, 0)]}
        start={{ x: 0.5, y: 0.35 }}
        end={{ x: 0.5, y: 1 }}
        style={styles.floor}
      />
      <View
        style={[
          styles.floorEllipse,
          { backgroundColor: hexAlpha(color, 0.18), shadowColor: color },
        ]}
      />
    </>
  );
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFill,
    overflow: "hidden",
  },
  blob: {
    position: "absolute",
    borderRadius: 999,
  },
  spotlight: {
    position: "absolute",
    top: 0,
    left: "10%",
    right: "10%",
    height: "52%",
  },
  rayLeft: {
    position: "absolute",
    top: 0,
    left: 0,
    width: "55%",
    height: "48%",
  },
  rayRight: {
    position: "absolute",
    top: 0,
    right: 0,
    width: "55%",
    height: "48%",
  },
  floor: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: "42%",
  },
  floorEllipse: {
    position: "absolute",
    alignSelf: "center",
    bottom: "18%",
    width: "72%",
    height: 90,
    borderRadius: 999,
    shadowOpacity: 0.55,
    shadowRadius: 40,
    shadowOffset: { width: 0, height: 0 },
  },
  grain: {
    ...StyleSheet.absoluteFill,
    opacity: 0.55,
  },
  circuit: {
    ...StyleSheet.absoluteFill,
  },
});
