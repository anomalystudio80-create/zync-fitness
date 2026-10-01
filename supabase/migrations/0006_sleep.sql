-- Same-day sleep check. The device still caches the tap; this row is what
-- another phone and the coach see after a reinstall.
-- Apply after 0001–0005.

create table if not exists public.sleep_checks (
  user_id uuid not null references public.users (id) on delete cascade,
  date date not null,
  night text not null check (night in ('well', 'ok', 'rough')),
  updated_at timestamptz not null default timezone('utc'::text, now()),
  primary key (user_id, date)
);

alter table public.sleep_checks enable row level security;

drop policy if exists "users manage own sleep checks" on public.sleep_checks;
create policy "users manage own sleep checks"
  on public.sleep_checks for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
