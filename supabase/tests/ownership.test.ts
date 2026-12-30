import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createDatabase, type TestDatabase } from "./database";

const CHILDREN: Record<string, { columns: string; values: string }> = {
  papers: { columns: "source, external_id, title", values: "'openalex', 'W1', 'A paper'" },
  decisions: { columns: "summary", values: "'Chose it'" },
  messages: { columns: "role, content", values: "'user', 'hi'" },
  summaries: { columns: "content, message_count_at", values: "'recap', 20" },
  proposed_patches: { columns: "tool, payload", values: "'update_state', '{}'" },
  orient_checks: { columns: "topic", values: "'sleep'" },
};

describe("each student's own data", () => {
  let t: TestDatabase;
  let ann: string;
  let bo: string;
  let annProject: string;

  beforeAll(async () => {
    // 0003 and 0004 are run twice: people re-run them in the SQL editor.
    t = await createDatabase(["0001", "0002", "0003", "0003", "0004", "0004"]);
    [ann, bo] = [await t.addUser("ann"), await t.addUser("bo")];
    [{ id: annProject }] = await t.as<{ id: string }>(
      ann,
      "insert into projects (user_id, name) values ($1, 'Sleep') returning id",
      [ann],
    );
    for (const [table, { columns, values }] of Object.entries(CHILDREN)) {
      await t.as(ann, `insert into ${table} (user_id, project_id, ${columns}) values ($1, $2, ${values})`, [ann, annProject]);
    }
  }, 60_000);
  afterAll(() => t?.db.close());

  it("is invisible to other students and to signed-out visitors", async () => {
    for (const table of ["projects", "profiles", ...Object.keys(CHILDREN)]) {
      const mine = table === "profiles" ? "id" : "user_id";
      expect(await t.as(ann, `select * from ${table} where ${mine} = $1`, [ann]), table).toHaveLength(1);
      expect(await t.as(bo, `select * from ${table} where ${mine} = $1`, [ann]), table).toHaveLength(0);
      expect(await t.as(null, `select * from ${table}`), table).toHaveLength(0);
    }
  });

  it("can't be changed, deleted, or taken over by someone else", async () => {
    expect(await t.as(bo, "update projects set name = 'Hacked' returning id")).toHaveLength(0);
    expect(await t.as(bo, "delete from projects returning id")).toHaveLength(0);
    await expect(
      t.as(ann, "update projects set user_id = $1 where id = $2", [bo, annProject]),
    ).rejects.toThrow(/row-level security/);
  });

  it("can't have another student's rows attached to it", async () => {
    for (const [table, { columns, values }] of Object.entries(CHILDREN)) {
      await expect(
        t.as(bo, `insert into ${table} (user_id, project_id, ${columns}) values ($1, $2, ${values.replace("W1", "W2")})`, [bo, annProject]),
        table,
      ).rejects.toThrow(/foreign key/);
    }
  });
});
