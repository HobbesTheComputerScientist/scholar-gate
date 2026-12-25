import type { SupabaseClient } from "@supabase/supabase-js";

import type { DocBackend, ProjectDoc } from "@/lib/db/doc-repo";
import { parseProjectState } from "@/lib/db/schema";

/**
 * Stores each project as one document in `projects.state` (jsonb), using only
 * columns that exist in the original live schema: `projects(id, user_id,
 * title, state, created_at, updated_at)` and `profiles(id, email, full_name,
 * created_at)`. This lets the app save permanently without a migration.
 *
 * Papers, chat, and the rest sit under `state._doc`. Running
 * 0003_reconcile_live_schema.sql later moves them into their own tables.
 */

type Row = {
  id: string;
  user_id: string;
  title: string | null;
  state: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
};

const COLUMNS = "id,user_id,title,state,created_at,updated_at";
const MAX_ATTEMPTS = 6;

type Extras = Omit<ProjectDoc, "project">;

export function rowToDoc(row: Row): ProjectDoc {
  const extras = (row.state?._doc ?? {}) as Partial<Extras>;
  return {
    project: {
      id: row.id,
      userId: row.user_id,
      name: row.title ?? "Untitled project",
      state: parseProjectState(row.state),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    },
    papers: extras.papers ?? [],
    decisions: extras.decisions ?? [],
    messages: extras.messages ?? [],
    summaries: extras.summaries ?? [],
    patches: extras.patches ?? [],
    orientChecks: extras.orientChecks ?? [],
  };
}

export function docToColumns(doc: ProjectDoc) {
  const { project, ...extras } = doc;
  return { title: project.name, state: { ...project.state, _doc: extras } };
}

export function createSupabaseDocBackend(client: SupabaseClient): DocBackend {
  async function loadRow(userId: string, projectId: string) {
    const { data, error } = await client
      .from("projects")
      .select(COLUMNS)
      .eq("user_id", userId)
      .eq("id", projectId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data as Row | null;
  }

  return {
    async list(userId) {
      const { data, error } = await client
        .from("projects")
        .select(COLUMNS)
        .eq("user_id", userId)
        .order("updated_at", { ascending: false });
      if (error) throw new Error(error.message);
      return ((data ?? []) as Row[]).map(rowToDoc);
    },
    async load(userId, projectId) {
      const row = await loadRow(userId, projectId);
      return row ? rowToDoc(row) : null;
    },
    async insert(doc) {
      const { data, error } = await client
        .from("projects")
        .insert({
          id: doc.project.id,
          user_id: doc.project.userId,
          created_at: doc.project.createdAt,
          updated_at: doc.project.updatedAt,
          ...docToColumns(doc),
        })
        .select("id");
      if (error) throw new Error(error.message);
      if (!data?.length) throw new Error("The database did not keep the project.");
    },
    async mutate(userId, projectId, change) {
      for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
        const row = await loadRow(userId, projectId);
        if (!row) return null;
        const doc = rowToDoc(row);
        const result = change(doc);
        // Only save if the row is unchanged since we read it; else try again.
        const { data, error } = await client
          .from("projects")
          .update({ ...docToColumns(doc), updated_at: new Date().toISOString() })
          .eq("user_id", userId)
          .eq("id", projectId)
          .eq("updated_at", row.updated_at)
          .select("id");
        if (error) throw new Error(error.message);
        if (data?.length) return { result };
        await new Promise((resolve) =>
          setTimeout(resolve, 40 * (attempt + 1) + Math.random() * 40),
        );
      }
      throw new Error("Could not save your change. Please try again.");
    },
    async remove(userId, projectId) {
      const { error } = await client
        .from("projects")
        .delete()
        .eq("user_id", userId)
        .eq("id", projectId);
      if (error) throw new Error(error.message);
    },
    async getProfile(userId) {
      const { data, error } = await client
        .from("profiles")
        .select("id,email,full_name,created_at")
        .eq("id", userId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data
        ? {
            id: data.id as string,
            email: (data.email as string | null) ?? null,
            displayName: (data.full_name as string | null) ?? null,
            createdAt: data.created_at as string,
          }
        : null;
    },
    async saveProfile(profile) {
      const { error } = await client.from("profiles").upsert({
        id: profile.id,
        email: profile.email,
        full_name: profile.displayName,
      });
      if (error) throw new Error(error.message);
    },
  };
}
