import { expect, type ExamArea } from "../harness.ts";
import { excerpt, readSrc } from "../source.ts";

export const deletionArea: ExamArea = {
  id: "6",
  name: "Account Deletion & Lock Trigger Contract",
  checks: [
    {
      id: "6.1",
      name: "Client delete-account path invokes the Edge Function and surfaces failure",
      run() {
        const client = excerpt(
          "src/services/supabaseBackend.ts",
          /async deleteAccount\(\)/,
          /onAuthStateChange/,
        );
        expect(/functions\.invoke\(\s*"delete-account"/.test(client), "supabaseBackend.deleteAccount does not invoke delete-account");
        expect(/Could not delete your account/.test(client), "client does not surface a delete failure");

        const hook = excerpt("src/hooks/useAuth.tsx", /deleteAccount: async \(\) =>/, /signOut: async/);
        expect(/backend\.deleteAccount\(\)/.test(hook), "useAuth.deleteAccount does not call the backend");
        expect(/setSession\(null\)/.test(hook), "successful delete does not clear the local session");

        const ui = readSrc("app/(tabs)/profile.tsx");
        expect(/deleteAccount/.test(ui), "Profile has no delete-account action");
      },
    },
    {
      id: "6.2",
      name: "Edge Function deletes the auth user (documented cascade of public.users)",
      run() {
        const fn = readSrc("supabase/functions/delete-account/index.ts");
        expect(/deleteUser\(auth\.user\.id\)/.test(fn), "delete-account does not call auth.admin.deleteUser");
        expect(/on delete cascade/i.test(fn), "function comment should document ON DELETE CASCADE");
      },
    },
    {
      id: "6.3",
      name: "workouts.user_id references public.users ON DELETE CASCADE",
      run() {
        const init = readSrc("supabase/migrations/0001_init.sql");
        const workouts =
          /create table if not exists public\.workouts \(([\s\S]*?)\);/.exec(init)?.[1] ?? "";
        expect(workouts.length > 0, "could not find public.workouts in 0001_init.sql");
        expect(
          /user_id uuid not null references public\.users \(id\) on delete cascade/.test(workouts),
          "workouts.user_id is not ON DELETE CASCADE to public.users",
        );
        expect(
          /id uuid primary key references auth\.users \(id\) on delete cascade/.test(init),
          "public.users.id is not ON DELETE CASCADE from auth.users",
        );
      },
    },
    {
      id: "6.4",
      name: "workouts_touch_lock BEFORE DELETE must not block cascading a Completed workout on account delete",
      run() {
        const sql = readSrc(
          "supabase/migrations/20261221003000_harden_workout_lock_and_unilateral_sets.sql",
        );
        expect(/NOT APPLIED LIVE/.test(sql), "hardening migration lost its NOT APPLIED LIVE marker");
        expect(
          /create trigger workouts_touch_lock/.test(sql) &&
            /before insert or update or delete on public\.workouts/.test(sql),
          "workouts_touch_lock is not BEFORE INSERT OR UPDATE OR DELETE",
        );

        const triggerFn = excerpt(
          "supabase/migrations/20261221003000_harden_workout_lock_and_unilateral_sets.sql",
          /create or replace function public\.touch_workout_lock/,
          /drop trigger if exists workouts_touch_lock/,
        );
        const refusesDelete =
          /if tg_op = 'DELETE'/.test(triggerFn) &&
          /old\.status = 'Completed'/.test(triggerFn) &&
          /raise exception 'AS-64: completed workouts cannot be modified or deleted'/.test(triggerFn);
        expect(refusesDelete, "BEFORE DELETE no longer raises AS-64 on Completed rows");

        const cascadeSql = readSrc(
          "supabase/migrations/20261221004000_allow_account_delete_cascade_on_workouts.sql",
        );
        expect(/NOT APPLIED LIVE/.test(cascadeSql), "account-delete cascade migration lost its NOT APPLIED LIVE marker");
        const cascadeFn = excerpt(
          "supabase/migrations/20261221004000_allow_account_delete_cascade_on_workouts.sql",
          /create or replace function public\.touch_workout_lock/,
          /drop trigger if exists workouts_touch_lock/,
        );
        const allowsUserCascade =
          /TG_TABLE_NAME/.test(cascadeFn) === false &&
          (/current_user/.test(cascadeFn) ||
            /session_user/.test(cascadeFn) ||
            /auth\.uid/.test(cascadeFn) ||
            /pg_trigger_depth/.test(cascadeFn) ||
            /cascade/.test(cascadeFn.toLowerCase()));
        expect(
          allowsUserCascade,
          "touch_workout_lock raises AS-64 on DELETE of a Completed/locked row with no exception for ON DELETE CASCADE from public.users. Once this migration is applied, auth.admin.deleteUser → public.users cascade → workouts DELETE fails for any athlete who has finished a session. Account deletion then returns 500.",
        );
      },
    },
  ],
};
