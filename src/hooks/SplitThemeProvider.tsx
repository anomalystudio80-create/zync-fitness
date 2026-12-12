import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Easing,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";

import { useRoutines } from "@/hooks/RoutinesProvider";
import { trackAppEvent } from "@/lib/appEvents";
import {
  makeTheme,
  themeForSplitKind,
  type SplitTheme,
  type SplitThemeId,
} from "@/lib/splitTheme";

const CROSSFADE_MS = 450;

type SplitThemeContextValue = {
  theme: SplitTheme;
  previous: SplitTheme;
  /** 0 = current theme fully shown; animates 1→0 when the split changes. */
  blend: SharedValue<number>;
  themeFor: (id: SplitThemeId | null | undefined) => SplitTheme;
};

const SplitThemeContext = createContext<SplitThemeContextValue | null>(null);

export function SplitThemeProvider({ children }: { children: ReactNode }) {
  const { activeRoutine } = useRoutines();
  const reduceMotion = useReducedMotion();
  const target = useMemo(
    () => themeForSplitKind(activeRoutine?.splitKind ?? null),
    [activeRoutine?.splitKind],
  );
  const [theme, setTheme] = useState(target);
  const [previous, setPrevious] = useState(target);
  const blend = useSharedValue(0);
  const currentId = useRef(target.id);
  const booted = useRef(false);

  useEffect(() => {
    if (!booted.current) {
      booted.current = true;
      currentId.current = target.id;
      setTheme(target);
      setPrevious(target);
      blend.value = 0;
      return;
    }
    if (target.id === currentId.current) return;
    trackAppEvent("split_theme_changed", { from: currentId.current, to: target.id });
    setPrevious((prev) => {
      // Keep the outgoing theme for the crossfade layer.
      void prev;
      return makeTheme(currentId.current);
    });
    currentId.current = target.id;
    setTheme(target);
    const ms = reduceMotion ? 150 : CROSSFADE_MS;
    blend.value = 1;
    blend.value = withTiming(0, {
      duration: ms,
      easing: Easing.inOut(Easing.cubic),
    });
  }, [blend, reduceMotion, target]);

  const value = useMemo<SplitThemeContextValue>(
    () => ({
      theme,
      previous,
      blend,
      themeFor: (id) => makeTheme(id ?? "brand"),
    }),
    [blend, previous, theme],
  );

  return <SplitThemeContext.Provider value={value}>{children}</SplitThemeContext.Provider>;
}

export function useSplitTheme(overrideId?: SplitThemeId | null): SplitTheme {
  const ctx = useContext(SplitThemeContext);
  if (!ctx) return makeTheme(overrideId ?? "brand");
  if (overrideId !== undefined && overrideId !== null) return ctx.themeFor(overrideId);
  return ctx.theme;
}

/** Preview / screenshot helper: pin the theme regardless of active routine. */
export function ForceSplitTheme({
  id,
  children,
}: {
  id: SplitThemeId;
  children: ReactNode;
}) {
  const theme = useMemo(() => makeTheme(id), [id]);
  const blend = useSharedValue(0);
  const value = useMemo<SplitThemeContextValue>(
    () => ({
      theme,
      previous: theme,
      blend,
      themeFor: (next) => makeTheme(next ?? "brand"),
    }),
    [blend, theme],
  );
  return <SplitThemeContext.Provider value={value}>{children}</SplitThemeContext.Provider>;
}

export function useSplitThemeTransition(): SplitThemeContextValue {
  const ctx = useContext(SplitThemeContext);
  if (!ctx) {
    const brand = makeTheme("brand");
    const blend = { value: 0 } as SharedValue<number>;
    return {
      theme: brand,
      previous: brand,
      blend,
      themeFor: (id) => makeTheme(id ?? "brand"),
    };
  }
  return ctx;
}
