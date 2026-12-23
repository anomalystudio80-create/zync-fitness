# Custom routines & split picker (1.2)

Status: client-first. Routines live in AsyncStorage (`zync.routines.v1.<userId>`).  
Migration `supabase/migrations/0008_custom_routines.sql` is written locally and **not applied**.

## Data model

```ts
RoutinesState { version: 1; routines: CustomRoutine[]; activeRoutineId: string | null }
CustomRoutine { id; name; splitKind; days: RoutineDay[]; source; createdAt; updatedAt }
RoutineDay { id; day; name; focus; exercises: RoutineExercise[] }
RoutineExercise { id; name; sets; reps; restSeconds; rpe; weightKg; target_muscles: MuscleGroup[] }
```

Every exercise carries `target_muscles` from the 12 ids in `src/lib/muscles.ts` so the body map, fatigue, and readiness stay valid for any split.

## Free vs Premium

| | Free | Premium |
|---|---|---|
| AI 3-day protocol (push/pull/legs) | Active plan | Fallback when no active custom routine |
| Entry points (Elegir split / Crear mi rutina) | Visible + lock → paywall `custom_routine` | Open |
| Create / edit / activate | Locked | Allowed |
| Stored routines after downgrade | Kept on device, **read-only**; `activeRoutineId` cleared | Editable |

Gating helper: `routineAccess(isPremium)` in `src/lib/routines/gating.ts`.  
Funnel: `trackPaywallEvent("custom_routine_locked")` + `/paywall?moment=custom_routine`.

## Splits

| Kind | Days |
|---|---|
| Full Body | 2–3 |
| Upper / Lower | 4 |
| Push / Pull / Legs | 3 or 6 |
| Arnold | 3 |
| Bro | 5 |
| PHUL | 4 |

`generateRoutineFromSplit` clamps to the split’s allowed day counts, respects `sessionMinutes` (lift count) and equipment (no barbells without full gym).

## Flows

1. **Elegir split** → horizontal carousel (`Cambia tu rutina`) → pick template (+ day count when needed) → generate → editor. Free users may swipe the carousel; activating opens `/paywall-custom-routine`.
2. **Crear mi rutina** → blank or from template → edit days/exercises → set active. Free → dedicated paywall.
3. **CRUD**: rename, duplicate, delete; add/remove/reorder days; add/swap/reorder/remove exercises; sets/reps/rest/RPE/weight.
4. **Today**: if Premium and `activeRoutineId` set, pending workout = `routineToWorkoutDraft(activeRoutineDay(...))`. Day chips on Today switch the pending day when the session has not started. Otherwise AI protocol unchanged.
5. **Coach**: may propose swaps/deloads for the active day; never overwrites user edits without a proposal card confirmation (existing proposal flow).

## Edge cases

- **Switch split mid-day**: if Today’s session has **not** started, rebuild pending from the new active routine. If started or completed, keep Today and let the new routine start tomorrow (`shouldApplyActiveRoutineToday`).
- **Delete active routine**: `activeRoutineId` → null; Today falls back to the AI protocol.
- **Downgrade from Premium**: `onPremiumDowngrade` clears `activeRoutineId`; routines remain listed read-only.
- **Empty day**: Today still opens; start CTA may show waiting/empty lifts (same as a thin AI day).
- **Muscle mapping**: builder only offers library lifts with mapped muscles; custom names require picking muscles before save.

## Sync (0008 not applied yet)

`syncRoutinesWithCloud` merges with **newest `updatedAt` wins** per routine id, then best-effort upserts. If the table is missing or the network fails, local AsyncStorage stays the source of truth.
