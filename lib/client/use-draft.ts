"use client";

import { useState } from "react";

function read(key: string): string {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

/** Text that survives leaving the step or refreshing, until it is sent. */
export function useDraft(key: string): [string, (value: string) => void] {
  const [draft, setDraft] = useState({ key, value: read(key) });
  if (draft.key !== key) setDraft({ key, value: read(key) });
  return [
    draft.key === key ? draft.value : "",
    (value) => {
      setDraft({ key, value });
      try {
        if (value) localStorage.setItem(key, value);
        else localStorage.removeItem(key);
      } catch {
        // Storage can be blocked; typing still works.
      }
    },
  ];
}
