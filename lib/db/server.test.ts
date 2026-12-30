import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DatabaseUnavailableError } from "@/lib/db/repo";
import { getPersistence } from "@/lib/db/server";

const student = { guest: false };
const forget = () => delete (globalThis as Record<string, unknown>).__researchCoachMode;

/** Answers each schema check with a status, by table and wanted columns. */
function database(answer: (url: string) => number | "down") {
  const calls = vi.fn(async (url: string) => {
    const status = answer(url);
    if (status === "down") throw new Error("fetch failed");
    return new Response("[]", { status });
  });
  vi.stubGlobal("fetch", calls);
  return calls;
}
const original = (url: string) => (url.includes("select=id,user_id,title") ? 200 : 400);

describe("where projects are saved", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://db.test");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
    vi.stubEnv("VERCEL", "1");
    vi.spyOn(console, "info").mockImplementation(() => {});
    forget();
  });
  afterEach(() => {
    forget();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("picks the mode that matches the live schema", async () => {
    database(original);
    expect(await getPersistence(student)).toBe("documents");
    forget();
    database(() => 200);
    expect(await getPersistence(student)).toBe("supabase");
  });

  it("never saves a hosted student's work on the server's own disk", async () => {
    for (const outage of ["down", 503, 540, 400] as const) {
      forget();
      database(() => outage);
      await expect(getPersistence(student)).rejects.toBeInstanceOf(DatabaseUnavailableError);
    }
  });

  it("recovers on the next request once the database is back", async () => {
    database(() => "down");
    await expect(getPersistence(student)).rejects.toThrow(/Nothing is lost/);
    database(original);
    expect(await getPersistence(student)).toBe("documents");
  });

  it("does not switch to document mode because one table was slow", async () => {
    database((url) => (url.includes("/papers?") ? 503 : 200));
    await expect(getPersistence(student)).rejects.toBeInstanceOf(DatabaseUnavailableError);
  });

  it("still works offline on your own computer", async () => {
    vi.stubEnv("VERCEL", "");
    database(() => "down");
    expect(await getPersistence(student)).toBe("local");
    expect(await getPersistence({ guest: true })).toBe("local");
  });
});
