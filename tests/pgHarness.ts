import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";

export const ROOT = path.resolve(import.meta.dirname, "..");

const PG_ENV = {
  ...process.env,
  PGHOST: process.env.PGHOST ?? "/var/run/postgresql",
  PGUSER: process.env.PGUSER ?? "ubuntu",
};

export function psql(db: string, sql: string): string {
  return execFileSync(
    "psql",
    ["-v", "ON_ERROR_STOP=1", "-X", "-q", "-A", "-t", "-d", db, "-c", sql],
    { encoding: "utf8", env: PG_ENV },
  ).trim();
}

export function psqlFile(db: string, file: string): string {
  return execFileSync(
    "psql",
    ["-v", "ON_ERROR_STOP=1", "-X", "-q", "-d", db, "-f", file],
    { encoding: "utf8", env: PG_ENV },
  );
}

export function psqlExpectError(db: string, sql: string): string {
  try {
    psql(db, sql);
    throw new Error(`expected SQL to fail: ${sql.slice(0, 180)}`);
  } catch (err) {
    const e = err as { stderr?: string; message?: string };
    return `${e.stderr ?? ""} ${e.message ?? ""}`;
  }
}

export function createTestDb(prefix: string): string {
  const name = `${prefix}_${randomUUID().replaceAll("-", "").slice(0, 12)}`;
  execFileSync("createdb", [name], { encoding: "utf8", env: PG_ENV });
  return name;
}

export function dropTestDb(name: string): void {
  try {
    execFileSync("dropdb", ["--if-exists", name], { encoding: "utf8", env: PG_ENV });
  } catch {
    // best-effort cleanup
  }
}

export function bootstrap(db: string): void {
  psql(
    db,
    `
    do $$
    begin
      if not exists (select 1 from pg_roles where rolname = 'zync_migrator') then
        create role zync_migrator login nosuperuser nocreatedb nocreaterole;
      end if;
    end $$;
    grant all on schema public to zync_migrator with grant option;
    grant create on schema public to zync_migrator;
    `,
  );
  psql(db, "grant all on database " + db + " to zync_migrator");
  psqlFile(db, path.join(ROOT, "supabase/tests/local_pg_bootstrap.sql"));
  psql(
    db,
    `
    grant zync_migrator to current_user;
    grant authenticated to current_user;
    grant anon to current_user;
    grant service_role to current_user;
    `,
  );
  psql(
    db,
    `
    do $$
    declare r record;
    begin
      for r in
        select c.oid
        from pg_class c
        join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind in ('r', 'p', 'S')
      loop
        execute format('alter table %s owner to zync_migrator', r.oid::regclass);
      end loop;
      for r in
        select p.oid as oid
        from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public'
      loop
        execute format('alter function %s owner to zync_migrator', r.oid::regprocedure);
      end loop;
    end $$;
    `,
  );
}

export function applyAsMigrator(db: string, file: string): string {
  return execFileSync(
    "psql",
    [
      "-v",
      "ON_ERROR_STOP=1",
      "-X",
      "-d",
      db,
      "-c",
      "set role zync_migrator",
      "-f",
      file,
    ],
    { encoding: "utf8", env: PG_ENV },
  );
}

export function asUser(uid: string, sql: string): string {
  return `
    set request.jwt.claim.sub = '${uid}';
    set role authenticated;
    ${sql}
  `;
}

export const USER_A = "11111111-1111-4111-8111-111111111111";
export const USER_B = "22222222-2222-4222-8222-222222222222";

export function seedUsers(db: string): void {
  psql(
    db,
    `
    insert into auth.users (id, email) values
      ('${USER_A}', 'a@example.test'),
      ('${USER_B}', 'b@example.test')
    on conflict do nothing;
    insert into public.users (id, objective, weight_kg, height_cm, age, biological_sex, experience, equipment, session_minutes)
    values
      ('${USER_A}', 'General Health', 80, 180, 30, 'male', 'intermediate', array['full_gym']::text[], 45),
      ('${USER_B}', 'Hypertrophy', 70, 170, 28, 'female', 'intermediate', array['dumbbells']::text[], 45)
    on conflict (id) do nothing;
    `,
  );
}
