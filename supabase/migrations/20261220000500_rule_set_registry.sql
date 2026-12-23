-- M3 rule-set registry (v1.0-rc5).
--
-- NOT APPLIED LIVE. Local file only until someone pushes this migration.
-- Ordered BEFORE M2 (20261220001000_muscle_intelligence_ledger.sql) so the
-- ledger can pin `rule_set_version` / `classification_version` against a
-- known registry row.
--
-- PR #9 delivers the deterministic pure-TS read projection + this local
-- schema. The server write RPC, workout lock, and K-2 resolution flow are
-- scoped as the next server phase and are NOT granted here.

-- NOT APPLIED LIVE

create table if not exists public.muscle_rule_sets (
  version text primary key,
  classification_version text not null,
  snapshot_schema_version integer not null,
  notes text,
  created_at timestamptz not null default timezone('utc'::text, now())
);

insert into public.muscle_rule_sets (
  version,
  classification_version,
  snapshot_schema_version,
  notes
)
values (
  'muscle-rules-1.0.0',
  'muscle-class-1.0.0',
  1,
  'v1.0-rc5 frozen Muscle Intelligence. Server write RPC / workout lock / K-2 resolution is the next server phase.'
)
on conflict (version) do nothing;

comment on table public.muscle_rule_sets is
  'Pinned Muscle Intelligence rule-set registry. Read projection only in PR #9; server write RPC is the next phase.';

alter table public.muscle_rule_sets enable row level security;

revoke all on table public.muscle_rule_sets from public, anon, authenticated;
grant select on table public.muscle_rule_sets to authenticated;

drop policy if exists "users read muscle rule sets" on public.muscle_rule_sets;
create policy "users read muscle rule sets"
  on public.muscle_rule_sets for select
  to authenticated
  using (true);
