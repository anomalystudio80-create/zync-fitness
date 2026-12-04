# Onboarding / paywall: server changes needing approval (NOT applied)

Written 2026-11-29. Section 1 is live (see its status). Section 2 is NOT approved and not deployed. The client code ships
with both features switched off or ignored server-side until these land.

## 1. One free meal-photo scan per user (client flag `FREE_SCAN_SERVER_READY`)

**STATUS: APPROVED AND APPLIED 2026-11-29 (COT).** Migration
`20261130001056_meal_scan_free` is live; zync-ai v8 is deployed (verify_jwt on,
unchanged); `FREE_SCAN_SERVER_READY = true`. As built, the free scan is taken
before the daily AI cap is counted and is refunded if that cap refuses the call
or the model call fails / finds no food. The original proposal follows.

Today `enforceMealScanQuota` (supabase/functions/_shared/auth.ts) returns
`402 premium-required` for every non-Premium user, so the client keeps the
free scan hidden (`src/lib/fuel/freeScan.ts`, `FREE_SCAN_SERVER_READY = false`).

Proposed change (needs approval: DB migration + zync-ai deploy + app release):

1. Migration `meal_scan_free`:
   ```sql
   create table if not exists public.meal_scan_free (
     user_id uuid primary key references auth.users (id) on delete cascade,
     used_at timestamptz not null default now()
   );
   alter table public.meal_scan_free enable row level security;
   revoke all on table public.meal_scan_free from public, anon, authenticated;
   grant all on table public.meal_scan_free to postgres, service_role;

   -- true = this call took the one free scan; false = already used.
   create or replace function public.consume_free_meal_scan(p_user_id uuid)
   returns boolean language plpgsql security definer set search_path = '' as $$
   begin
     if p_user_id is null then raise exception 'user required'; end if;
     insert into public.meal_scan_free (user_id) values (p_user_id) on conflict do nothing;
     return found;
   end; $$;

   -- Give it back when the scan fails (model error / no food), so failures don't burn it.
   create or replace function public.refund_free_meal_scan(p_user_id uuid)
   returns void language sql security definer set search_path = '' as $$
     delete from public.meal_scan_free where user_id = p_user_id;
   $$;
   revoke all on function public.consume_free_meal_scan(uuid), public.refund_free_meal_scan(uuid)
     from public, anon, authenticated;
   grant execute on function public.consume_free_meal_scan(uuid), public.refund_free_meal_scan(uuid)
     to service_role;
   ```
2. `enforceMealScanQuota`: replace `if (!premium) return scanDenied("premium-required", 402);` with:
   call `bump_ai_usage` (same daily abuse cap), then `consume_free_meal_scan`;
   `true` → `{ premium: false, remaining: 0, free: true }`; `false` → 402 premium-required.
3. `handleMealPhoto` (zync-ai): when `grant.free` and the model call fails or
   finds no food, call `refund_free_meal_scan` before returning.
4. Keep `decideMealScan` in `_shared/mealScan.ts` and `src/lib/fuel/mealScan.ts`
   in lockstep (add a `freeScanAvailable` input) and extend tests/meal-scan.test.ts.
5. Same app release: set `FREE_SCAN_SERVER_READY = true`.

Note: one free scan is per account. Deleting and recreating an account would get another one;
acceptable at this size.

## 2. Coach personality in the Coach prompt

Onboarding stores `{ tone: "motivador" | "directo" | "tranquilo", accent }`
on the device (`src/services/deviceStores.ts`). The live Coach prompt is rebuilt
in `supabase/functions/trainer/index.ts` (`buildSystemPrompt`), which ignores it.

Proposed change (needs trainer deploy + app release):

1. Client: add `coach_tone` to the trainer request `context` (only the three
   allowlisted ids, never free text).
2. trainer `buildSystemPrompt`: if `context.coach_tone` is one of the three ids,
   append the fixed line from `COACH_TONE_PROMPT` (src/lib/coachStyle.ts, copy it
   inline; Deno can't import /src). Anything else is ignored.
3. Mirror in `src/services/ai/prompt.ts` (kept in lockstep) and add a test.
4. Deploy trainer BEFORE the app sends the field, so older servers never see it.

Until then the tone only shows in the UI ("Tu coach motivador · en línea") and
in the plan card; replies don't change.
