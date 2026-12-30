import { describe, expect, it, vi } from "vitest";

import { createSaveQueue, withEdit } from "@/lib/client/save-queue";
import type { Project } from "@/lib/db/types";

const project = { id: "p", state: { interest: "", background: "", keyConcepts: [] } } as unknown as Project;
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup(send: (edit: object) => Promise<Project>) {
  const calls = { onStart: vi.fn(), onSaved: vi.fn(), onError: vi.fn() };
  const sent = vi.fn(send);
  return { queue: createSaveQueue({ send: sent, ...calls }), sent, ...calls };
}

describe("save queue", () => {
  it("keeps edits that failed and sends them with the next one", async () => {
    let online = false;
    const t = setup(async () => {
      if (!online) throw new Error("offline");
      return project;
    });
    t.queue.push({ interest: "sleep in teens" });
    await tick();
    expect(t.onError).toHaveBeenCalledWith(expect.any(Error), true);
    expect(t.queue.unsaved()).toEqual({ interest: "sleep in teens" });
    online = true;
    t.queue.push({ background: "biology" });
    await tick();
    expect(t.sent).toHaveBeenLastCalledWith({ interest: "sleep in teens", background: "biology" });
    expect(t.queue.unsaved()).toBeNull();
    expect(t.onSaved).toHaveBeenCalledOnce();
  });

  it("sends one at a time, newest text last", async () => {
    const finish: (() => void)[] = [];
    const t = setup(() => new Promise((resolve) => finish.push(() => resolve(project))));
    t.queue.push({ interest: "a" });
    t.queue.push({ interest: "ab" });
    t.queue.push({ interest: "abc" });
    expect(t.sent).toHaveBeenCalledTimes(1);
    finish[0]();
    await tick();
    expect(t.sent.mock.calls.map(([edit]) => edit)).toEqual([{ interest: "a" }, { interest: "abc" }]);
    expect(t.onSaved).not.toHaveBeenCalled();
    finish[1]();
    await tick();
    expect(t.onSaved).toHaveBeenCalledOnce();
  });

  it("does not repeat an edit the server refused", async () => {
    const t = setup(async () => {
      throw Object.assign(new Error("too long"), { status: 400 });
    });
    t.queue.push({ interest: "x" });
    await tick();
    expect(t.onError).toHaveBeenCalledWith(expect.any(Error), false);
    expect(t.queue.unsaved()).toBeNull();
  });

  it("shows unsaved edits on top of the server's copy", () => {
    expect(withEdit(project, { interest: "sharks" }).state.interest).toBe("sharks");
    expect(withEdit(project, null)).toBe(project);
  });
});
