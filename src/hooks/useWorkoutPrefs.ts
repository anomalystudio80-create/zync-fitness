import { useCallback, useEffect, useState } from "react";

import { useAuth } from "@/hooks/useAuth";
import { trackAppEvent } from "@/lib/appEvents";
import {
  readWorkoutPrefs,
  writeWorkoutPrefs,
  type WorkoutPrefs,
} from "@/lib/workoutPrefs";

const FALLBACK: WorkoutPrefs = { restTimerEnabled: true };

/**
 * Device-local workout prefs (rest timer on/off). Shared by pre-workout and
 * the in-session pause menu.
 */
export function useWorkoutPrefs() {
  const { session } = useAuth();
  const userId = session?.userId ?? null;
  const [prefs, setPrefs] = useState<WorkoutPrefs>(FALLBACK);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let alive = true;
    if (!userId) {
      setPrefs(FALLBACK);
      setReady(true);
      return;
    }
    setReady(false);
    void readWorkoutPrefs(userId).then((next) => {
      if (!alive) return;
      setPrefs(next);
      setReady(true);
    });
    return () => {
      alive = false;
    };
  }, [userId]);

  const setRestTimerEnabled = useCallback(
    async (enabled: boolean) => {
      setPrefs((current) => ({ ...current, restTimerEnabled: enabled }));
      trackAppEvent("rest_timer_pref_changed", { enabled });
      if (!userId) return;
      const next = await writeWorkoutPrefs(userId, { restTimerEnabled: enabled });
      setPrefs(next);
    },
    [userId],
  );

  return {
    ready,
    restTimerEnabled: prefs.restTimerEnabled,
    setRestTimerEnabled,
  };
}
