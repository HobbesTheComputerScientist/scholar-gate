"use client";

import { useState } from "react";

function read(key: string, saved: string): string {
  try {
    return localStorage.getItem(key) ?? saved;
  } catch {
    return saved;
  }
}

/**
 * Text that survives leaving the step, refreshing, or a phone closing the page,
 * until it is sent. `saved` is what the project already holds.
 */
export function useDraft(key: string, saved = ""): [string, (value: string) => void] {
  const [draft, setDraft] = useState(() => ({ key, value: read(key, saved) }));
  if (draft.key !== key) setDraft({ key, value: read(key, saved) });
  return [
    draft.key === key ? draft.value : "",
    (value) => {
      setDraft({ key, value });
      try {
        if (value !== saved) localStorage.setItem(key, value);
        else localStorage.removeItem(key);
      } catch {
        // Storage can be blocked; typing still works.
      }
    },
  ];
}

const DRAFT_KEY = /^(discuss|guess|task|quiz-draft|chat|question|gap|why)-/;

/** Forgets every draft in this browser, so the next person can't read them. */
export function clearDrafts(storage?: Storage): void {
  try {
    const store = storage ?? localStorage;
    const keys = Array.from({ length: store.length }, (_, index) => store.key(index));
    for (const key of keys) if (key && DRAFT_KEY.test(key)) store.removeItem(key);
  } catch {
    // Storage is blocked, so there are no drafts.
  }
}

/** Forgets some drafts once they are saved. */
export function dropDrafts(...keys: string[]): void {
  try {
    for (const key of keys) localStorage.removeItem(key);
  } catch {
    // Nothing was stored.
  }
}
