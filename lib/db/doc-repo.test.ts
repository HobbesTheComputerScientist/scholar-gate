import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createDocRepo, withOverflow } from "@/lib/db/doc-repo";
import {
  localBackend,
  localUsers,
  reloadLocalStore,
} from "@/lib/db/local-store";
import { moveLocalProjects } from "@/lib/db/move-projects";
import { createSupabaseDocBackend } from "@/lib/db/supabase-docs";
import { emptyProjectState } from "@/lib/db/types";

let dir: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "rc-store-"));
  vi.stubEnv("RESEARCH_COACH_DATA_DIR", dir);
  reloadLocalStore();
});
afterEach(() => {
  vi.unstubAllEnvs();
  reloadLocalStore();
  fs.rmSync(dir, { recursive: true, force: true });
});

const paper = (userId: string, projectId: string, externalId = "W1") => ({
  userId,
  projectId,
  source: "openalex" as const,
  externalId,
  title: "Sleep and memory",
  authors: ["A"],
  year: 2020,
  abstract: null,
  url: null,
  citationCount: 1,
  stance: "neutral" as const,
  doi: null,
  publicationYear: 2020,
  openAccessUrl: null,
});

const repo = () => createDocRepo(localBackend);
const create = (userId = "u1") =>
  repo().createProject({ userId, name: "Sleep", state: emptyProjectState() });

type Row = Record<string, unknown> & { id: string; updated_at: string };

/** Just enough of the Supabase query builder for the `projects` table. */
function fakeSupabase(rows: Row[], options: { refuseInsert?: boolean } = {}) {
  let conflicts = 0;
  const from = () => {
    const filters: [string, unknown][] = [];
    let action: "select" | "update" | "insert" | "delete" = "select";
    let values: Record<string, unknown> = {};
    const run = async () => {
      if (action === "insert") {
        if (options.refuseInsert) return { data: null, error: { message: "denied" } };
        rows.push(structuredClone(values) as Row);
        return { data: [{ id: values.id }], error: null };
      }
      if (action === "update" && conflicts > 0) {
        conflicts -= 1;
        rows[0].updated_at = `changed-by-someone-else-${conflicts}`;
      }
      const hits = rows.filter((row) => filters.every(([k, v]) => row[k] === v));
      if (action === "update") hits.forEach((row) => Object.assign(row, structuredClone(values)));
      if (action === "delete") hits.forEach((row) => rows.splice(rows.indexOf(row), 1));
      return { data: structuredClone(hits), error: null };
    };
    const query = {
      select: () => query,
      order: () => query,
      eq: (key: string, value: unknown) => (filters.push([key, value]), query),
      insert: (v: Record<string, unknown>) => ((action = "insert"), (values = v), query),
      update: (v: Record<string, unknown>) => ((action = "update"), (values = v), query),
      delete: () => ((action = "delete"), query),
      maybeSingle: async () => ({ data: (await run()).data?.[0] ?? null, error: null }),
      then: (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) => run().then(ok, bad),
    };
    return query;
  };
  return {
    client: { from } as unknown as SupabaseClient,
    conflictNext: (times: number) => (conflicts = times),
  };
}

describe("local store", () => {
  it("keeps projects, papers, and chat after a restart", async () => {
    const project = await create();
    await repo().insertPaper(paper("u1", project.id));
    await repo().insertMessage({
      userId: "u1",
      projectId: project.id,
      role: "user",
      content: "hello",
    });

    reloadLocalStore();

    expect((await repo().listProjects("u1")).map((p) => p.id)).toEqual([project.id]);
    expect(await repo().listPapers("u1", project.id)).toHaveLength(1);
    expect((await repo().listRecentMessages("u1", project.id, 5))[0].content).toBe("hello");
  });

  it("never shows one student another student's work", async () => {
    const project = await create("u1");
    const saved = await repo().insertPaper(paper("u1", project.id));
    expect(await repo().getProject("u2", project.id)).toBeNull();
    expect(await repo().listPapers("u2", project.id)).toEqual([]);
    await expect(repo().deletePaper("u2", saved.id)).rejects.toThrow();
    await repo().deleteProject("u2", project.id);
    expect(await repo().getProject("u1", project.id)).not.toBeNull();
  });

  it("keeps both of two edits made at the same time", async () => {
    const project = await create();
    await Promise.all([
      repo().mutateProjectState("u1", project.id, (s) => ({ ...s, interest: "naps" })),
      repo().mutateProjectState("u1", project.id, (s) => ({ ...s, background: "bio" })),
    ]);
    const state = (await repo().getProject("u1", project.id))!.state;
    expect([state.interest, state.background]).toEqual(["naps", "bio"]);
  });

  it("renames a project with its topic until the student names it", async () => {
    const project = await repo().createProject({
      userId: "u1",
      name: "Sleep",
      state: { ...emptyProjectState(), interest: "sleep" },
    });
    const renamed = await repo().mutateProjectState("u1", project.id, (s) => ({
      ...s,
      interest: "naps in teens",
    }));
    expect(renamed.name).toBe("Naps in teens");
  });

  it("saves the same paper once", async () => {
    const project = await create();
    await repo().insertPaper(paper("u1", project.id));
    await repo().insertPaper(paper("u1", project.id));
    expect(await repo().listPapers("u1", project.id)).toHaveLength(1);
  });

  it("sets an unreadable file aside instead of overwriting it", async () => {
    fs.writeFileSync(path.join(dir, "store.json"), "{broken");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await create();
    expect(fs.readdirSync(dir).some((f) => f.includes("unreadable"))).toBe(true);
  });
});

describe("Supabase document storage (original live schema)", () => {
  it("round-trips a whole project through title + state", async () => {
    const rows: Row[] = [];
    const cloud = createDocRepo(createSupabaseDocBackend(fakeSupabase(rows).client));
    const project = await cloud.createProject({
      userId: "u1",
      name: "Sleep",
      state: { ...emptyProjectState(), interest: "naps" },
    });
    await cloud.insertPaper(paper("u1", project.id));
    expect(Object.keys(rows[0]).sort()).toEqual([
      "created_at", "id", "state", "title", "updated_at", "user_id",
    ]);
    expect((await cloud.getProject("u1", project.id))?.state.interest).toBe("naps");
    expect(await cloud.listPapers("u1", project.id)).toHaveLength(1);
  });

  it("retries when someone else saved first", async () => {
    const rows: Row[] = [];
    const fake = fakeSupabase(rows);
    const cloud = createDocRepo(createSupabaseDocBackend(fake.client));
    const project = await cloud.createProject({
      userId: "u1", name: "Sleep", state: emptyProjectState(),
    });
    fake.conflictNext(2);
    await cloud.insertPaper(paper("u1", project.id));
    expect(await cloud.listPapers("u1", project.id)).toHaveLength(1);
  });

  it("keeps the project on this server if the database refuses it", async () => {
    const onFail = vi.fn();
    const cloud = createDocRepo(
      withOverflow(
        createSupabaseDocBackend(fakeSupabase([], { refuseInsert: true }).client),
        localBackend,
        onFail,
      ),
    );
    const project = await cloud.createProject({
      userId: "u1", name: "Sleep", state: emptyProjectState(),
    });
    await cloud.insertPaper(paper("u1", project.id));
    expect(onFail).toHaveBeenCalledOnce();
    expect(await cloud.listPapers("u1", project.id)).toHaveLength(1);
    expect(await cloud.listProjects("u1")).toHaveLength(1);
  });
});

describe("moving guest work into an account", () => {
  it("moves everything once, in order", async () => {
    localUsers.add({ id: "g1", email: "", passwordHash: "", displayName: "Guest", guest: true });
    const project = await create("g1");
    await repo().insertPaper(paper("g1", project.id));
    for (const content of ["one", "two", "three"]) {
      await repo().insertMessage({ userId: "g1", projectId: project.id, role: "user", content });
    }
    const counts = await Promise.all([
      moveLocalProjects("g1", "u1", repo()),
      moveLocalProjects("g1", "u1", repo()),
    ]);
    expect(counts).toEqual([1, 0]);
    expect(await repo().listProjects("g1")).toEqual([]);
    const [moved] = await repo().listProjects("u1");
    const messages = await repo().listRecentMessages("u1", moved.id, 10);
    expect(messages.map((m) => m.content)).toEqual(["one", "two", "three"]);
    expect(await repo().listPapers("u1", moved.id)).toHaveLength(1);
  });
});
