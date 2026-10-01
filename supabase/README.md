# Supabase setup

The app runs fully offline against a seeded mock backend until credentials
exist, so this is optional until you want real persistence.

## 1. Apply the schema

Either paste every file in `migrations/` into the Supabase SQL editor (in
order: `0001`, `0002`, `0003`, `0004`, `0005`, `0006`), or link the project and push:

```bash
npx supabase link --project-ref <your-project-ref>
npx supabase db push
```

## 2. Point the app at the project

```bash
cp .env.example .env
```

Fill in `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` from
**Project Settings → API**, then restart with `npx expo start --clear`.
`services/database.ts` switches from the mock backend automatically.

## 3. Deploy AI Edge Functions

Protocol generation and Flex Card insights call `zync-ai`. The daily coach
calls `trainer`. Both read `OPENAI_API_KEY` from Edge Function secrets — never
from `EXPO_PUBLIC_*`.

```bash
supabase secrets set OPENAI_API_KEY=sk-...
supabase functions deploy zync-ai
supabase functions deploy trainer
```

The app invokes them with `supabase.functions.invoke`. If Supabase is not
configured or the function fails, `aiCoach.ts` falls back to static templates
and the check-in hook uses the mock trainer.

## What the migration creates

| Object | Purpose |
| --- | --- |
| `users` | Profile mirroring `auth.users`, plus sex, prefs, and streak counters |
| `muscle_states` | One row per user per muscle group; drives the 3D avatar |
| `workouts` | One per day, including checked-in rest days |
| `workout_exercises` | Prescribed movements with a `target_muscles` array |
| `messages` | Persistent Coach thread (`user` / `assistant` turns) |
| `fuel_targets` | Optional custom calorie and macro target. Missing row means the app computes one |
| `fuel_entries` | Today's food log, including pre- and post-workout slots |
| `sleep_checks` | Well / Okay / Rough for a local date. The device keeps a same-day cache |
| `on_auth_user_created` | Creates the profile and seeds all 12 muscle states |
| `record_streak_checkin()` | Smart-streak logic, safe against double check-ins |

Row level security is enabled on all eight tables. `workout_exercises` has no
`user_id`, so its policy proves ownership through the parent workout.

## Regenerating types

`src/types/database.ts` is hand-written to match this schema. Once linked, you
can replace it with generated output:

```bash
npx supabase gen types typescript --linked > src/types/database.generated.ts
```
