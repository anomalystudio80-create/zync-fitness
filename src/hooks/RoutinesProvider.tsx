import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { useAuth } from "@/hooks/useAuth";
import { t } from "@/i18n";
import { createId } from "@/lib/id";
import { useSubscription } from "@/lib/subscription";
import {
  addRoutine,
  defaultDayName,
  deleteRoutine,
  duplicateRoutine,
  emptyRoutinesState,
  generateRoutineFromSplit,
  getActiveRoutine,
  onPremiumDowngrade,
  readRoutinesState,
  shouldApplyPremiumDowngrade,
  renameRoutine,
  replaceActiveTemplateRoutine,
  routineAccess,
  setActiveRoutine,
  updateRoutinesState,
  syncRoutinesWithCloud,
  writeRoutinesState,
  type CustomRoutine,
  type GenerateSplitInput,
  type RoutineAccess,
  type RoutinesState,
  type SplitKind,
} from "@/lib/routines";

type RoutinesContextValue = {
  ready: boolean;
  state: RoutinesState;
  access: RoutineAccess;
  activeRoutine: CustomRoutine | null;
  refresh: () => Promise<void>;
  createFromSplit: (input: Omit<GenerateSplitInput, "kind"> & { kind: SplitKind; activate?: boolean }) => Promise<CustomRoutine>;
  createBlank: (name: string, activate?: boolean) => Promise<CustomRoutine>;
  rename: (routineId: string, name: string) => Promise<void>;
  duplicate: (routineId: string) => Promise<CustomRoutine | null>;
  remove: (routineId: string) => Promise<void>;
  activate: (routineId: string | null) => Promise<void>;
  replaceState: (map: (state: RoutinesState) => RoutinesState) => Promise<RoutinesState>;
};

const RoutinesContext = createContext<RoutinesContextValue | null>(null);

export function RoutinesProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const { isPremium, isLoading: subscriptionLoading, fetchFailed } = useSubscription();
  const [ready, setReady] = useState(false);
  const [state, setState] = useState<RoutinesState>(emptyRoutinesState);
  const access = useMemo(() => routineAccess(isPremium), [isPremium]);
  const userId = session?.userId ?? null;

  const refresh = useCallback(async () => {
    if (!userId) {
      setState(emptyRoutinesState());
      setReady(true);
      return;
    }
    let next = await readRoutinesState(userId);
    if (
      shouldApplyPremiumDowngrade({
        isPremium,
        isLoading: subscriptionLoading,
        fetchFailed,
        activeRoutineId: next.activeRoutineId,
      })
    ) {
      next = await writeRoutinesState(userId, onPremiumDowngrade(next));
    }
    setState(next);
    setReady(true);
  }, [fetchFailed, isPremium, subscriptionLoading, userId]);

  useEffect(() => {
    setReady(false);
    void refresh();
  }, [refresh]);

  const replaceState = useCallback(
    async (map: (current: RoutinesState) => RoutinesState) => {
      if (!userId) return emptyRoutinesState();
      const next = await updateRoutinesState(userId, map);
      setState(next);
      // Newest-wins sync when 0008 exists; no-op / local fallback otherwise.
      void syncRoutinesWithCloud(userId, next).then((result) => {
        if (result.reason === "ok") setState(result.state);
      });
      return next;
    },
    [userId],
  );

  const createFromSplit = useCallback(
    async (input: Omit<GenerateSplitInput, "kind"> & { kind: SplitKind; activate?: boolean }) => {
      const routine = generateRoutineFromSplit(input);
      const activate = Boolean(input.activate) && access.canEdit;
      await replaceState((current) =>
        activate ? replaceActiveTemplateRoutine(current, routine) : addRoutine(current, routine, false),
      );
      return routine;
    },
    [access.canEdit, replaceState],
  );

  const createBlank = useCallback(
    async (name: string, activate = false) => {
      const now = new Date().toISOString();
      const routine: CustomRoutine = {
        id: createId(),
        name: name.trim() || t("routines.blankName"),
        splitKind: "custom",
        source: "custom",
        createdAt: now,
        updatedAt: now,
        days: [
          {
            id: createId(),
            day: 1,
            name: defaultDayName(1),
            focus: "",
            exercises: [],
          },
        ],
      };
      await replaceState((current) => addRoutine(current, routine, activate && access.canEdit));
      return routine;
    },
    [access.canEdit, replaceState],
  );

  const value = useMemo<RoutinesContextValue>(
    () => ({
      ready,
      state,
      access,
      activeRoutine: getActiveRoutine(state),
      refresh,
      createFromSplit,
      createBlank,
      rename: async (routineId, name) => {
        await replaceState((current) => renameRoutine(current, routineId, name));
      },
      duplicate: async (routineId) => {
        let created: CustomRoutine | null = null;
        await replaceState((current) => {
          const before = new Set(current.routines.map((routine) => routine.id));
          const next = duplicateRoutine(current, routineId);
          created = next.routines.find((routine) => !before.has(routine.id)) ?? null;
          return next;
        });
        return created;
      },
      remove: async (routineId) => {
        await replaceState((current) => deleteRoutine(current, routineId));
      },
      activate: async (routineId) => {
        if (!access.canEdit) return;
        await replaceState((current) => setActiveRoutine(current, routineId));
      },
      replaceState,
    }),
    [access, createBlank, createFromSplit, ready, refresh, replaceState, state],
  );

  return <RoutinesContext.Provider value={value}>{children}</RoutinesContext.Provider>;
}

export function useRoutines(): RoutinesContextValue {
  const ctx = useContext(RoutinesContext);
  if (!ctx) throw new Error("useRoutines requires RoutinesProvider");
  return ctx;
}
