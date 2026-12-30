import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { clearDrafts } from "@/lib/client/use-draft";

function fakeStorage(keys: string[]): Storage {
  const map = new Map(keys.map((key) => [key, "text"]));
  return {
    get length() {
      return map.size;
    },
    key: (index: number) => [...map.keys()][index] ?? null,
    removeItem: (key: string) => void map.delete(key),
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    clear: () => map.clear(),
  };
}

describe("clearing drafts", () => {
  it("removes every draft and nothing else", () => {
    const store = fakeStorage(["chat-1", "gap-1", "quiz-draft-2", "discuss-1-paper-W1", "theme", "task-c1"]);
    clearDrafts(store);
    expect(store.length).toBe(1);
    expect(store.getItem("theme")).toBe("text");
  });

  it("knows every key the app uses for drafts", () => {
    const files = ["discussion", "coach-panel", "steps/learn-step", "steps/quiz-step", "steps/question-step"];
    const keys = files.flatMap((file) =>
      [...readFileSync(`src/components/${file}.tsx`, "utf8").matchAll(/(?:useDraft\(|=> )`([a-z-]+-)\$\{/g)].map((m) => m[1]),
    );
    expect(keys.length).toBeGreaterThanOrEqual(8);
    const store = fakeStorage(keys.map((key) => `${key}x`));
    clearDrafts(store);
    expect(store.length).toBe(0);
  });
});
