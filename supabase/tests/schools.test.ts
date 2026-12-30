import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createDatabase, type TestDatabase } from "./database";

const DENIED = /row-level security|permission denied/;
const SCHOOL_TABLES = [
  "organizations",
  "organization_members",
  "classes",
  "class_members",
  "class_submissions",
  "consent_records",
  "audit_log",
];

/** Two schools with the same shape, so every test can try to cross over. */
async function addSchool(t: TestDatabase, name: string) {
  const [admin, teacher, otherTeacher, student, classmate] = await Promise.all(
    ["admin", "teacher", "other", "student", "classmate"].map((role) => t.addUser(`${name}-${role}`)),
  );
  const [{ id: org }] = await t.server<{ id: string }>(
    "insert into organizations (name, agreement_status, agreement_verified_at) values ($1, 'verified', now()) returning id",
    [name],
  );
  for (const [user, role] of [
    [admin, "admin"],
    [teacher, "teacher"],
    [otherTeacher, "teacher"],
    [student, "student"],
    [classmate, "student"],
  ]) {
    await t.server("insert into organization_members (organization_id, user_id, role) values ($1, $2, $3)", [org, user, role]);
  }
  const [{ id: room }] = await t.as<{ id: string }>(
    teacher,
    "insert into classes (organization_id, name, created_by) values ($1, 'Biology', $2) returning id",
    [org, teacher],
  );
  for (const user of [student, classmate]) {
    await t.as(teacher, "insert into class_members (class_id, organization_id, user_id, role) values ($1, $2, $3, 'student')", [room, org, user]);
  }
  const [{ id: project }] = await t.as<{ id: string }>(
    student,
    `insert into projects (user_id, name, state) values ($1, 'Sleep', '{"secret":"chat"}') returning id`,
    [student],
  );
  await t.as(student, HAND_IN, [room, org, project, student]);
  return { org, room, project, admin, teacher, otherTeacher, student, classmate };
}
const HAND_IN =
  "insert into class_submissions (class_id, organization_id, project_id, student_id, title, plan) values ($1, $2, $3, $4, 'Sleep', '# My plan')";

describe("schools", () => {
  let t: TestDatabase;
  let north: Awaited<ReturnType<typeof addSchool>>;
  let south: Awaited<ReturnType<typeof addSchool>>;

  beforeAll(async () => {
    t = await createDatabase(["0001", "0002", "0003", "0004", "0004"]);
    north = await addSchool(t, "north");
    south = await addSchool(t, "south");
  }, 60_000);
  afterAll(() => t?.db.close());

  const count = async (user: string | null, table: string, where = "true") =>
    (await t.as(user, `select 1 from ${table} where ${where}`)).length;

  const plans = (user: string | null, room: string) =>
    t.as<{ id: string }>(user, "select * from class_plans($1)", [room]);
  const open = (user: string | null, id: string) => t.as(user, "select * from open_plan($1)", [id]);

  it("keeps every school table closed to other schools and to visitors", async () => {
    for (const table of SCHOOL_TABLES) {
      const key = table === "organizations" ? "id" : "organization_id";
      for (const person of [south.admin, south.teacher, south.student]) {
        expect(await count(person, table, `${key} = '${north.org}'`), table).toBe(0);
      }
      await expect(count(null, table), table).rejects.toThrow(DENIED);
    }
  });

  it("has row-level security on for every public table", async () => {
    const open = await t.server(
      `select relname from pg_class where relnamespace = 'public'::regnamespace
       and relkind in ('r', 'p') and not relrowsecurity`,
    );
    expect(open).toEqual([]);
  });

  it("shows a teacher the handed-in plan, but never the project behind it", async () => {
    const list = await plans(north.teacher, north.room);
    expect(list).toHaveLength(1);
    expect(JSON.stringify(list)).not.toContain("My plan");
    expect(await open(north.teacher, list[0].id)).toMatchObject([{ plan: "# My plan" }]);
    for (const table of ["projects", "messages", "orient_checks", "papers"]) {
      expect(await count(north.teacher, table), table).toBe(0);
      expect(await count(north.admin, table), table).toBe(0);
    }
    // Not this class's teacher, not the admin, not a classmate.
    for (const person of [north.otherTeacher, north.admin, north.classmate]) {
      expect(await count(person, "class_submissions")).toBe(0);
      expect(await plans(person, north.room)).toEqual([]);
      await expect(open(person, list[0].id)).rejects.toThrow("Plan not found.");
    }
    await expect(open(null, list[0].id)).rejects.toThrow(DENIED);
  });

  it("logs every plan a teacher opens, and leaves no way around the log", async () => {
    const [{ id }] = await plans(south.teacher, south.room);
    const views = () =>
      t.as(south.admin, "select actor_id, subject_id, target_id from audit_log where action = 'view'");
    expect(await views()).toEqual([]);
    await open(south.teacher, id);
    expect(await views()).toEqual([{ actor_id: south.teacher, subject_id: south.student, target_id: id }]);
    // Reading the table directly shows a teacher nothing.
    expect(await count(south.teacher, "class_submissions")).toBe(0);
  });

  it("does not show students their classmates", async () => {
    expect(await count(north.student, "class_members")).toBe(1);
    expect(await count(north.student, "organization_members")).toBe(1);
    expect(await count(north.teacher, "class_members")).toBe(3);
  });

  it("lets only the student hand in, change, or take back their plan", async () => {
    const [{ id: second }] = await t.as<{ id: string }>(
      north.student,
      "insert into projects (user_id, name) values ($1, 'Second') returning id",
      [north.student],
    );
    const mine = [north.room, north.org, second];
    await expect(t.as(north.classmate, HAND_IN, [...mine, north.classmate])).rejects.toThrow(/foreign key/);
    await expect(t.as(north.teacher, HAND_IN, [...mine, north.student])).rejects.toThrow(DENIED);
    await expect(
      t.as(north.student, HAND_IN, [south.room, south.org, north.project, north.student]),
    ).rejects.toThrow(DENIED);
    expect(await t.as(north.teacher, "update class_submissions set plan = 'x' returning id")).toEqual([]);
    expect(await t.as(north.teacher, "delete from class_submissions returning id")).toEqual([]);
    expect(await t.as(north.student, "update class_submissions set plan = '# Better' returning id")).toHaveLength(1);
  });

  it("takes student work only with a verified agreement, in a class that is running", async () => {
    const again = () => t.as(south.student, "update class_submissions set plan = '# New' returning id");
    const agreement = (status: string) =>
      t.server(
        "update organizations set agreement_status = $1, agreement_verified_at = case when $1 = 'verified' then now() end where id = $2",
        [status, south.org],
      );
    const [{ id: extra }] = await t.as<{ id: string }>(
      south.student,
      "insert into projects (user_id, name) values ($1, 'Extra') returning id",
      [south.student],
    );
    const handIn = () => t.as(south.student, HAND_IN, [south.room, south.org, extra, south.student]);

    await agreement("pending");
    await expect(handIn()).rejects.toThrow(DENIED);
    await expect(again()).rejects.toThrow(DENIED);
    await agreement("verified");
    await t.as(south.teacher, "update classes set archived_at = now()");
    await expect(handIn()).rejects.toThrow(DENIED);
    await t.as(south.teacher, "update classes set archived_at = null");
    expect(await again()).toHaveLength(1);
    await t.as(south.student, "delete from projects where id = $1", [extra]);
  });

  it("dates a hand-in itself, so students can't dodge a deadline or deletion", async () => {
    await expect(
      t.as(north.student, "update class_submissions set submitted_at = now() + interval '9 years'"),
    ).rejects.toThrow(DENIED);
    await t.server("update class_submissions set submitted_at = now() - interval '9 days' where student_id = $1", [north.student]);
    await t.as(north.student, "update class_submissions set plan = '# Later' returning id");
    const [{ fresh }] = await t.server<{ fresh: boolean }>(
      "select submitted_at > now() - interval '1 minute' as fresh from class_submissions where student_id = $1",
      [north.student],
    );
    expect(fresh).toBe(true);
  });

  it("stops people from raising their own role or crossing schools", async () => {
    const promote = "update organization_members set role = 'admin' where user_id = $1 returning user_id";
    expect(await t.as(north.student, promote, [north.student])).toEqual([]);
    expect(await t.as(north.teacher, promote, [north.teacher])).toEqual([]);
    expect(await t.as(south.admin, promote, [north.student])).toEqual([]);
    await expect(
      t.as(north.student, "insert into organization_members (organization_id, user_id, role) values ($1, $2, 'admin')", [south.org, north.student]),
    ).rejects.toThrow(DENIED);
    await expect(
      t.as(north.student, "insert into classes (organization_id, name, created_by) values ($1, 'Mine', $2)", [north.org, north.student]),
    ).rejects.toThrow(DENIED);
    // Someone from another school can't be put in a class, even by an admin.
    await expect(
      t.as(north.admin, "insert into class_members (class_id, organization_id, user_id, role) values ($1, $2, $3, 'student')", [north.room, north.org, south.student]),
    ).rejects.toThrow(/foreign key/);
    // Teachers can't make other people teachers of a class.
    await expect(
      t.as(north.teacher, "insert into class_members (class_id, organization_id, user_id, role) values ($1, $2, $3, 'teacher')", [north.room, north.org, north.otherTeacher]),
    ).rejects.toThrow(DENIED);
  });

  it("never lets a checkbox or an admin mark an agreement as verified", async () => {
    await expect(
      t.as(north.admin, "update organizations set agreement_status = 'verified', agreement_verified_at = now()"),
    ).rejects.toThrow(DENIED);
    const record = "insert into consent_records (user_id, kind, method) values ($1, $2, $3)";
    await t.as(north.student, record, [north.student, "guardian_permission", "self_attested"]);
    await expect(t.as(north.student, record, [north.student, "guardian_permission", "school_verified"])).rejects.toThrow();
    await expect(t.as(north.student, record, [north.classmate, "age_13_plus", "self_attested"])).rejects.toThrow(DENIED);
    await expect(t.as(north.student, "update consent_records set kind = 'age_13_plus'")).rejects.toThrow(DENIED);
  });

  it("logs access changes without student writing, and nobody can edit the log", async () => {
    await t.as(south.admin, "update organization_members set role = 'teacher' where user_id = $1", [south.classmate]);
    const [entry] = await t.as<{ actor_id: string; subject_id: string; detail: unknown }>(
      south.admin,
      "select * from audit_log order by id desc limit 1",
    );
    expect(entry).toMatchObject({
      actor_id: south.admin,
      subject_id: south.classmate,
      detail: { role: { from: "student", to: "teacher" } },
    });
    const everything = JSON.stringify(await t.server("select * from audit_log"));
    expect(everything).not.toMatch(/My plan|Better|test\.invalid/);
    expect(await count(south.teacher, "audit_log")).toBe(0);
    for (const change of ["delete from audit_log", "update audit_log set action = 'insert'"]) {
      await expect(t.as(south.admin, change)).rejects.toThrow(DENIED);
    }
  });

  it("ends a teacher's access as soon as they stop being staff", async () => {
    await t.as(south.admin, "update organization_members set role = 'student' where user_id = $1", [south.teacher]);
    expect(await plans(south.teacher, south.room)).toEqual([]);
    await t.as(south.admin, "delete from organization_members where user_id = $1", [south.teacher]);
    expect(await count(south.teacher, "classes")).toBe(0);
  });

  it("closes plans to teachers as soon as the school's agreement ends", async () => {
    const [{ id }] = await plans(north.teacher, north.room);
    const agreement = (status: string, when: string) =>
      t.server(`update organizations set agreement_status = $2, agreement_verified_at = ${when} where id = $1`, [north.org, status]);
    await agreement("none", "null");
    expect(await plans(north.teacher, north.room)).toEqual([]);
    await expect(open(north.teacher, id)).rejects.toThrow("Plan not found.");
    // The student keeps their own copy and can still take it back.
    expect(await count(north.student, "class_submissions")).toBe(1);
    await agreement("verified", "now()");
    expect(await open(north.teacher, id)).toHaveLength(1);
  });

  it("deletes handed-in plans only after the school's limit", async () => {
    await expect(t.as(north.admin, "select app.delete_expired_submissions()")).rejects.toThrow(DENIED);
    await t.server("update class_submissions set submitted_at = now() - interval '100 days'");
    await t.as(north.admin, "update organizations set retention_days = 365");
    const run = () => t.server<{ n: number }>("select app.delete_expired_submissions() as n");
    expect((await run())[0].n).toBe(0);
    await t.as(north.admin, "update organizations set retention_days = 90");
    // South has no limit, so its plan stays.
    expect((await run())[0].n).toBe(1);
    expect(await count(south.student, "class_submissions")).toBe(1);
    // The student's own projects are untouched.
    expect(await count(north.student, "projects")).toBe(2);
  });

  it("clears only old audit entries, and only for the server", async () => {
    await expect(t.as(south.admin, "select app.delete_old_audit()")).rejects.toThrow(DENIED);
    await expect(t.server("select app.delete_old_audit(1)")).rejects.toThrow(/at least a year/);
    const total = async () => (await t.server<{ n: number }>("select count(*)::int as n from audit_log"))[0].n;
    const before = await total();
    await t.db.query(
      "update audit_log set created_at = now() - interval '4 years' where id = (select min(id) from audit_log)",
    );
    expect((await t.server<{ n: number }>("select app.delete_old_audit() as n"))[0].n).toBe(1);
    expect(await total()).toBe(before - 1);
  });

  it("deletes an account with everything it owns, and nothing else", async () => {
    await expect(t.as(north.admin, "select delete_own_account()")).rejects.toThrow(/someone else an admin/);
    await expect(t.as(null, "select delete_own_account()")).rejects.toThrow(DENIED);
    await t.as(north.student, "select delete_own_account()");
    for (const [table, column] of [
      ["projects", "user_id"],
      ["profiles", "id"],
      ["class_members", "user_id"],
      ["consent_records", "user_id"],
    ]) {
      expect(await t.server(`select 1 from ${table} where ${column} = $1`, [north.student]), table).toEqual([]);
    }
    expect(await count(south.student, "projects")).toBe(1);
    expect(await count(north.teacher, "class_members")).toBe(2);
  });
});
