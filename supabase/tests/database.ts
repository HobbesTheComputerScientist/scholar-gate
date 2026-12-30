import fs from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

/** The parts of Supabase the migrations rely on, including its open default grants. */
const SUPABASE = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (
    id uuid primary key default gen_random_uuid(),
    email text,
    raw_user_meta_data jsonb not null default '{}'
  );
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth, public to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;

export function migration(prefix: string): string {
  const dir = path.join(process.cwd(), "supabase/migrations");
  const file = fs.readdirSync(dir).find((name) => name.startsWith(prefix));
  if (!file) throw new Error(`No migration ${prefix}`);
  return fs.readFileSync(path.join(dir, file), "utf8");
}

/** A real Postgres in memory, with the given migrations applied in order. */
export async function createDatabase(migrations: string[]) {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(SUPABASE);
  for (const prefix of migrations) await db.exec(migration(prefix));

  return {
    db,
    async addUser(name: string): Promise<string> {
      const { rows } = await db.query<{ id: string }>(
        "insert into auth.users (email) values ($1) returning id",
        [`${name}@test.invalid`],
      );
      return rows[0].id;
    },
    /** Runs one statement the way Supabase would for this person (null: signed out). */
    async as<T = Record<string, unknown>>(
      userId: string | null,
      sql: string,
      params: unknown[] = [],
    ): Promise<T[]> {
      return db.transaction(async (tx) => {
        await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [userId ?? ""]);
        await tx.exec(`set local role ${userId ? "authenticated" : "anon"}`);
        return (await tx.query<T>(sql, params)).rows;
      });
    },
    /** Runs one statement as the trusted server, skipping access rules. */
    async server<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
      return db.transaction(async (tx) => {
        await tx.exec("set local role service_role");
        return (await tx.query<T>(sql, params)).rows;
      });
    },
  };
}
export type TestDatabase = Awaited<ReturnType<typeof createDatabase>>;
