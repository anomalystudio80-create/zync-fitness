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
 * floor / grain / circuit textures. Obsidian base with corner glows — most of
 * the screen stays near #12131A (mocks: ~25–35% peak mesh, dark by mid-screen).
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
  // Keep wash soft; celebrate can push a touch higher.
  const intensity =
    variant === "celebrate" ? 0.85 : variant === "data" ? 0.45 : variant === "heat" ? 0.5 : variant === "focus" ? 0.55 : 0.6;
  const showRays = variant !== "data" && variant !== "heat";
  // Floor glow on workout/Hoy/celebrate so the bottom rim has a hint of color
  // without flooding the mid-screen.
  const showFloor = variant !== "data";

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
                style={[styles.floor, { width: width * 1.15, left: -width * 0.075 }]}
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
                style={[styles.floor, { width: width * 1.15, left: -width * 0.075 }]}
                resizeMode="contain"
              />
            ) : null}
          </View>
        </Animated.View>

        {/* Kill residual mid/bottom wash so the lower half stays near obsidian. */}
        <LinearGradient
          colors={["transparent", "rgba(18,19,26,0.35)", "rgba(18,19,26,0.88)", ZYNC.obsidian]}
          locations={[0, 0.22, 0.48, 0.72]}
          style={StyleSheet.absoluteFill}
        />

        {showRays ? (
          <>
            <LinearGradient
              colors={["rgba(255,255,255,0.18)", "rgba(255,255,255,0.05)", "transparent"]}
              locations={[0, 0.12, 0.55]}
              start={{ x: 0.5, y: 0 }}
              end={{ x: 0.5, y: 1 }}
              style={styles.spotlight}
            />
            <Image
              source={raysPng}
              style={[styles.raysImg, { width, height: height * 0.55, opacity: 0.14 * intensity }]}
              resizeMode="cover"
            />
            <LightRays width={width} height={height} />
          </>
        ) : null}

        <Image source={grainTile} style={styles.grain} resizeMode="repeat" />
        <Image source={circuitTile} style={[styles.circuit, { opacity: 0.04 }]} resizeMode="repeat" />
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
          <FeGaussianBlur stdDeviation="56" />
        </Filter>
        <Filter id={`softTight-${uid}`} x="-50%" y="-50%" width="200%" height="200%">
          <FeGaussianBlur stdDeviation="40" />
        </Filter>
      </Defs>
      {/* Top-corner mesh only — peak ~25–35% after intensity, no mid-screen blobs. */}
      <G filter={`url(#soft-${uid})`} opacity={0.48}>
        <Ellipse cx={width * 0.18} cy={height * 0.05} rx={width * 0.42} ry={height * 0.16} fill={a} />
      </G>
      <G filter={`url(#soft-${uid})`} opacity={0.4}>
        <Ellipse cx={width * 0.86} cy={height * 0.08} rx={width * 0.36} ry={height * 0.14} fill={b} />
      </G>
      <G filter={`url(#softTight-${uid})`} opacity={0.22}>
        <Ellipse cx={width * 0.52} cy={-height * 0.02} rx={width * 0.3} ry={height * 0.1} fill={a} />
      </G>
    </Svg>
  );
}

function LightRays({ width, height }: { width: number; height: number }) {
  const rayH = height * 0.55;
  return (
    <Svg width={width} height={rayH} style={styles.raysSvg} pointerEvents="none">
      <Defs>
        <SvgLinearGradient id="rayFade" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.18" />
          <Stop offset="40%" stopColor="#FFFFFF" stopOpacity="0.05" />
          <Stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </SvgLinearGradient>
        <Filter id="rayBlur" x="-40%" y="-10%" width="180%" height="120%">
          <FeGaussianBlur stdDeviation="16" />
        </Filter>
      </Defs>
      <G filter="url(#rayBlur)" opacity={0.7}>
        <Polygon
          points={`${width * 0.5},0 ${width * 0.24},${rayH} ${width * 0.76},${rayH}`}
          fill="url(#rayFade)"
        />
        <Polygon
          points={`${width * 0.28},0 ${width * 0.02},${rayH} ${width * 0.36},${rayH}`}
          fill="url(#rayFade)"
          opacity={0.65}
        />
        <Polygon
          points={`${width * 0.72},0 ${width * 0.64},${rayH} ${width * 0.98},${rayH}`}
          fill="url(#rayFade)"
          opacity={0.6}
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
    left: "4%",
    right: "4%",
    height: "42%",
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
    bottom: -36,
    height: 160,
    opacity: 0.16,
  },
  grain: {
    ...StyleSheet.absoluteFill,
    opacity: 0.06,
  },
  circuit: {
    ...StyleSheet.absoluteFill,
  },
});
