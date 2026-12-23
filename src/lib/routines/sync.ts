/**
 * Optional cloud sync for custom routines (migration 0008).
 * Newest `updatedAt` wins per routine id. Local AsyncStorage remains the
 * source of truth when the table is missing or the network fails.
 *
 * Do not apply 0008 from the agent — this module only talks to Supabase when
 * the project already has the tables.
 */

import { mergeRoutinesNewestWins } from "./merge";
import { parseRoutinesState } from "./crud";
import { emptyRoutinesState, type CustomRoutine, type RoutinesState } from "./types";
import { writeRoutinesState } from "./store";

export type SyncResult = {
  ok: boolean;
  state: RoutinesState;
  /** Why cloud was skipped or failed (never throws to callers). */
  reason?: "disabled" | "missing_table" | "offline" | "ok";
};

type RemoteRoutineRow = {
  id: string;
  name: string;
  split_kind: string;
  source: string;
  days: unknown;
  created_at: string;
  updated_at: string;
};

type RemotePrefsRow = {
  active_routine_id: string | null;
  updated_at: string;
};

export { mergeRoutinesNewestWins };

export async function syncRoutinesWithCloud(
  userId: string,
  local: RoutinesState,
  localPrefsAt: string | null = null,
): Promise<SyncResult> {
  let configured = false;
  try {
    const mod = await import("@/services/supabase");
    configured = Boolean(mod.isSupabaseConfigured);
    if (!configured) {
      return { ok: true, state: local, reason: "disabled" };
    }

    // Tables land with migration 0008; until applied they are absent from Database types.
    const supabase = mod.getSupabase() as unknown as {
      from: (table: string) => {
        select: (cols: string) => {
          eq: (col: string, value: string) => Promise<{ data: unknown; error: { message: string } | null }> & {
            maybeSingle: () => Promise<{ data: unknown; error: { message: string } | null }>;
          };
        };
        upsert: (row: Record<string, unknown>) => Promise<{ error: { message: string } | null }>;
      };
    };

    const { data: rows, error } = await supabase
      .from("custom_routines")
      .select("id,name,split_kind,source,days,created_at,updated_at")
      .eq("user_id", userId);

    if (error) {
      const missing = /relation|does not exist|schema cache/i.test(error.message);
      return { ok: true, state: local, reason: missing ? "missing_table" : "offline" };
    }

    const remoteRoutines = (rows as RemoteRoutineRow[] | null)?.map(rowToRoutine) ?? [];
    const { data: prefs } = await supabase
      .from("custom_routine_prefs")
      .select("active_routine_id,updated_at")
      .eq("user_id", userId)
      .maybeSingle();

    const prefsRow = prefs as RemotePrefsRow | null;
    const remote: RoutinesState = {
      version: 1,
      routines: remoteRoutines,
      activeRoutineId: prefsRow?.active_routine_id ?? null,
    };

    const merged = mergeRoutinesNewestWins(local, remote, {
      localPrefsAt,
      remotePrefsAt: prefsRow?.updated_at ?? null,
    });

    for (const routine of merged.routines) {
      const { error: upsertError } = await supabase.from("custom_routines").upsert({
        id: routine.id,
        user_id: userId,
        name: routine.name,
        split_kind: routine.splitKind,
        source: routine.source,
        days: routine.days,
        created_at: routine.createdAt,
        updated_at: routine.updatedAt,
      });
      if (upsertError) {
        const missing = /relation|does not exist|schema cache/i.test(upsertError.message);
        return { ok: true, state: local, reason: missing ? "missing_table" : "offline" };
      }
    }

    await supabase.from("custom_routine_prefs").upsert({
      user_id: userId,
      active_routine_id: merged.activeRoutineId,
      updated_at: new Date().toISOString(),
    });

    await writeRoutinesState(userId, merged);
    return { ok: true, state: merged, reason: "ok" };
  } catch {
    return { ok: true, state: local, reason: configured ? "offline" : "disabled" };
  }
}

function rowToRoutine(row: RemoteRoutineRow): CustomRoutine {
  const parsed = parseRoutinesState({
    version: 1,
    activeRoutineId: null,
    routines: [
      {
        id: row.id,
        name: row.name,
        splitKind: row.split_kind,
        source: row.source,
        days: row.days,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      },
    ],
  });
  return parsed.routines[0] ?? {
    id: row.id,
    name: row.name,
    splitKind: "custom",
    source: "custom",
    days: [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function emptySyncState(): RoutinesState {
  return emptyRoutinesState();
}
