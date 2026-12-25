import { createDocRepo, withOverflow } from "@/lib/db/doc-repo";
import { localBackend } from "@/lib/db/local-store";
import { isSupabaseConfigured, type DbRepo } from "@/lib/db/repo";
import { createSupabaseDocBackend } from "@/lib/db/supabase-docs";
import { createSupabaseRepo } from "@/lib/db/supabase-repo";
import { supabasePublicEnv } from "@/lib/supabase/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Where project data lives:
 * - "supabase": live Postgres, one table per kind of data (all migrations run)
 * - "documents": live Postgres with the original schema; each project is one
 *   jsonb document in `projects.state` (no migration needed)
 * - "local": a file on this computer (guests, no Supabase, or unreachable)
 */
export type Persistence = "supabase" | "documents" | "local";

/** Columns the table-per-kind mode needs. */
const REQUIRED_COLUMNS: Record<string, string> = {
  profiles: "id,email,display_name",
  projects: "id,user_id,name,state",
  papers: "id,stance,doi,publication_year,open_access_url,citation_count",
  decisions: "id,summary,rationale",
  messages: "id,role,content",
  summaries: "id,content,message_count_at",
  proposed_patches: "id,tool,payload,status",
  orient_checks: "id,topic,questions_json,student_answers_json,score,passed",
};

/** The original live schema, enough for document mode. */
const DOCUMENT_COLUMNS: Record<string, string> = {
  projects: "id,user_id,title,state,created_at,updated_at",
};

const RECHECK_MS = 60_000;

type Check = { mode: Persistence; checkedAt: number };

const globalForSchema = globalThis as typeof globalThis & {
  __researchCoachMode?: Promise<Check>;
  __researchCoachWriteFailedAt?: number;
};

async function hasColumns(tables: Record<string, string>): Promise<boolean> {
  const env = supabasePublicEnv();
  if (!env) return false;
  const headers = { apikey: env.anonKey, Authorization: `Bearer ${env.anonKey}` };
  const results = await Promise.all(
    Object.entries(tables).map(async ([table, columns]) => {
      try {
        const response = await fetch(
          `${env.url}/rest/v1/${table}?select=${columns}&limit=0`,
          { headers, cache: "no-store", signal: AbortSignal.timeout(6000) },
        );
        return response.ok;
      } catch {
        return false;
      }
    }),
  );
  return results.every(Boolean);
}

async function detectMode(): Promise<Check> {
  const mode: Persistence = (await hasColumns(REQUIRED_COLUMNS))
    ? "supabase"
    : (await hasColumns(DOCUMENT_COLUMNS))
      ? "documents"
      : "local";
  console.info(`[db] project storage: ${mode}`);
  return { mode, checkedAt: Date.now() };
}

export async function getPersistence(
  user?: { guest?: boolean } | null,
): Promise<Persistence> {
  if (user?.guest || !isSupabaseConfigured()) return "local";
  const cached = globalForSchema.__researchCoachMode;
  if (cached) {
    const result = await cached;
    // "supabase" is final; anything else may improve, so look again.
    if (result.mode === "supabase" || Date.now() - result.checkedAt < RECHECK_MS) {
      return result.mode;
    }
    if (result.mode === "documents") {
      // Good enough to use now; nobody waits for the re-check.
      globalForSchema.__researchCoachMode = Promise.resolve({
        ...result,
        checkedAt: Date.now(),
      });
      void detectMode().then((fresh) => {
        if (fresh.mode !== "local") {
          globalForSchema.__researchCoachMode = Promise.resolve(fresh);
        }
      });
      return result.mode;
    }
  }
  const next = detectMode();
  globalForSchema.__researchCoachMode = next;
  return (await next).mode;
}

/** True when the last attempt to create a project in Supabase was refused. */
export function databaseRefusedWrites(): boolean {
  const failedAt = globalForSchema.__researchCoachWriteFailedAt;
  return failedAt !== undefined && Date.now() - failedAt < 10 * RECHECK_MS;
}

export async function getRepo(
  user?: { guest?: boolean } | null,
): Promise<DbRepo> {
  const mode = await getPersistence(user);
  const client = mode === "local" ? null : await createSupabaseServerClient();
  if (!client) return createDocRepo(localBackend);
  if (mode === "supabase") return createSupabaseRepo(client);
  // Serverless disks don't last: better to show an error than lose a project.
  if (process.env.VERCEL) return createDocRepo(createSupabaseDocBackend(client));
  return createDocRepo(
    withOverflow(createSupabaseDocBackend(client), localBackend, (error) => {
      globalForSchema.__researchCoachWriteFailedAt = Date.now();
      console.error(
        "[db] Supabase refused a new project; keeping it on this server.",
        error instanceof Error ? error.message : error,
      );
    }),
  );
}
