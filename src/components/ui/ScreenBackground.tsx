import type { ReactNode } from "react";
import {
  Image,
  StyleSheet,
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { useAnimatedStyle, type SharedValue } from "react-native-reanimated";
import Svg, {
  Defs,
  Ellipse,
  Filter,
  FeGaussianBlur,
  G,
  LinearGradient as SvgLinearGradient,
  Stop,
  Polygon,
} from "react-native-svg";

import { ZYNC } from "@/lib/theme";

import floorGlow from "../../../assets/bg/floor-glow.png";
import raysPng from "../../../assets/bg/rays-780x1000.png";
import circuitTile from "../../../assets/bg/pattern-circuit-1170.png";
import grainTile from "../../../assets/bg/grain-256.png";

export type ScreenBackgroundVariant = "stage" | "focus" | "celebrate" | "data" | "heat";

type Props = {
  /** Focused split accent (mesh + floor glow). */
  color: string;
  /** Second gradient stop for the mesh. */
  secondary?: string;
  /** Optional crossfade target accent. */
  nextColor?: string;
  nextSecondary?: string;
  /**
   * 0 = `color`, 1 = `nextColor`. Pass a Reanimated shared value while swiping
   * or during a SplitThemeProvider crossfade.
   */
  blend?: SharedValue<number>;
  /** Intensity / layer preset. Default `stage`. */
  variant?: ScreenBackgroundVariant;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
};

/**
 * Soft diffuse backdrop: SVG feGaussianBlur mesh (no hard edges), static ray /
 * floor / grain / circuit textures. No full-screen live blur.
 */
export function ScreenBackground({
  color,
  secondary,
  nextColor,
  nextSecondary,
  blend,
  variant = "stage",
  style,
  children,
}: Props) {
  const mid = secondary ?? color;
  const nextA = nextColor ?? color;
  const nextB = nextSecondary ?? nextA;
  const { width, height } = useWindowDimensions();
  const intensity = variant === "celebrate" ? 1.15 : variant === "data" ? 0.85 : variant === "heat" ? 0.8 : variant === "focus" ? 0.9 : 1;
  const showRays = variant !== "data" && variant !== "heat";
  const showFloor = variant === "stage" || variant === "celebrate" || variant === "heat";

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
          <View style={{ flex: 1, opacity: intensity }}>
            <MeshBlobs a={color} b={mid} width={width} height={height} />
            {showFloor ? (
              <Image
                source={floorGlow}
                tintColor={mid}
                style={[styles.floor, { width: width * 1.2, left: -width * 0.1 }]}
                resizeMode="contain"
              />
            ) : null}
          </View>
        </Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, meshB]}>
          <View style={{ flex: 1, opacity: intensity }}>
            <MeshBlobs a={nextA} b={nextB} width={width} height={height} />
            {showFloor ? (
              <Image
                source={floorGlow}
                tintColor={nextB}
                style={[styles.floor, { width: width * 1.2, left: -width * 0.1 }]}
                resizeMode="contain"
              />
            ) : null}
          </View>
        </Animated.View>

        {showRays ? (
          <>
            <LinearGradient
              colors={["rgba(255,255,255,0.42)", "rgba(255,255,255,0.12)", "transparent"]}
              locations={[0, 0.14, 0.7]}
              start={{ x: 0.5, y: 0 }}
              end={{ x: 0.5, y: 1 }}
              style={styles.spotlight}
            />
            <Image
              source={raysPng}
              style={[styles.raysImg, { width, height: height * 0.62, opacity: 0.28 * intensity }]}
              resizeMode="cover"
            />
            <LightRays width={width} height={height} />
          </>
        ) : null}

        <Image source={grainTile} style={styles.grain} resizeMode="repeat" />
        <Image source={circuitTile} style={[styles.circuit, { opacity: 0.055 }]} resizeMode="repeat" />
        <LinearGradient
          colors={["transparent", "rgba(10,10,14,0.45)"]}
          locations={[0.55, 1]}
          style={StyleSheet.absoluteFill}
        />
      </View>
      {children}
    </View>
  );
}

function MeshBlobs({
  a,
  b,
  width,
  height,
}: {
  a: string;
  b: string;
  width: number;
  height: number;
}) {
  // Unique filter ids per color pair so crossfaded meshes don't clash.
  const uid = `${a}${b}`.replace(/[^a-zA-Z0-9]/g, "").slice(0, 18);
  return (
    <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <Filter id={`soft-${uid}`} x="-50%" y="-50%" width="200%" height="200%">
          <FeGaussianBlur stdDeviation="48" />
        </Filter>
        <Filter id={`softTight-${uid}`} x="-50%" y="-50%" width="200%" height="200%">
          <FeGaussianBlur stdDeviation="36" />
        </Filter>
      </Defs>
      <G filter={`url(#soft-${uid})`} opacity={0.55}>
        <Ellipse cx={width * 0.38} cy={height * 0.22} rx={width * 0.55} ry={height * 0.28} fill={a} />
      </G>
      <G filter={`url(#soft-${uid})`} opacity={0.42}>
        <Ellipse cx={width * 0.78} cy={height * 0.3} rx={width * 0.48} ry={height * 0.24} fill={b} />
      </G>
      <G filter={`url(#softTight-${uid})`} opacity={0.32}>
        <Ellipse cx={width * 0.18} cy={height * 0.52} rx={width * 0.42} ry={height * 0.22} fill={b} />
      </G>
      <G filter={`url(#softTight-${uid})`} opacity={0.26}>
        <Ellipse cx={width * 0.62} cy={height * 0.58} rx={width * 0.4} ry={height * 0.2} fill={a} />
      </G>
      <G filter={`url(#soft-${uid})`} opacity={0.3}>
        <Ellipse cx={width * 0.5} cy={height * 0.82} rx={width * 0.55} ry={height * 0.16} fill={a} />
      </G>
    </Svg>
  );
}

function LightRays({ width, height }: { width: number; height: number }) {
  const rayH = height * 0.65;
  return (
    <Svg width={width} height={rayH} style={styles.raysSvg} pointerEvents="none">
      <Defs>
        <SvgLinearGradient id="rayFade" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.34" />
          <Stop offset="45%" stopColor="#FFFFFF" stopOpacity="0.1" />
          <Stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </SvgLinearGradient>
        <Filter id="rayBlur" x="-40%" y="-10%" width="180%" height="120%">
          <FeGaussianBlur stdDeviation="14" />
        </Filter>
      </Defs>
      <G filter="url(#rayBlur)" opacity={0.9}>
        <Polygon
          points={`${width * 0.5},0 ${width * 0.22},${rayH} ${width * 0.78},${rayH}`}
          fill="url(#rayFade)"
        />
        <Polygon
          points={`${width * 0.3},0 ${width * 0.02},${rayH} ${width * 0.38},${rayH}`}
          fill="url(#rayFade)"
          opacity={0.7}
        />
        <Polygon
          points={`${width * 0.7},0 ${width * 0.62},${rayH} ${width * 0.98},${rayH}`}
          fill="url(#rayFade)"
          opacity={0.65}
        />
      </G>
    </Svg>
  );
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFill,
    overflow: "hidden",
  },
  spotlight: {
    position: "absolute",
    top: 0,
    left: "2%",
    right: "2%",
    height: "58%",
  },
  raysSvg: {
    position: "absolute",
    top: 0,
    left: 0,
  },
  raysImg: {
    position: "absolute",
    top: 0,
    left: 0,
  },
  floor: {
    position: "absolute",
    bottom: -20,
    height: 220,
    opacity: 0.55,
  },
  grain: {
    ...StyleSheet.absoluteFill,
    opacity: 0.08,
  },
  circuit: {
    ...StyleSheet.absoluteFill,
  },
});
