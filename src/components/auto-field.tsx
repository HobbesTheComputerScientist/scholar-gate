"use client";

import { useEffect, useRef, useState } from "react";

import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

const SAVE_DELAY_MS = 700;

/** A text box that saves itself shortly after you stop typing. */
export function AutoField({
  id,
  value,
  onSave,
  rows,
  placeholder,
  label,
  maxLength = 2000,
}: {
  id?: string;
  value: string;
  onSave: (value: string) => void;
  /** Leave out for a single-line box. */
  rows?: number;
  placeholder?: string;
  /** Accessible name when there is no visible label. */
  label?: string;
  maxLength?: number;
}) {
  const [draft, setDraft] = useState(value);
  const [synced, setSynced] = useState(value);
  const latest = useRef({ draft, sent: value, onSave });

  // Take outside changes (e.g. from the coach) unless there is unsaved typing.
  if (value !== synced) {
    setSynced(value);
    if (draft === synced) setDraft(value);
  }

  useEffect(() => {
    latest.current.draft = draft;
    latest.current.onSave = onSave;
  });
  useEffect(() => {
    latest.current.sent = value;
  }, [value]);

  function flush() {
    const { draft: text, sent, onSave: save } = latest.current;
    if (text === sent) return;
    latest.current.sent = text;
    save(text);
  }

  useEffect(() => {
    const timer = setTimeout(flush, SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [draft]);
  // Save when leaving the step mid-sentence, or when a phone switches apps.
  useEffect(() => {
    const onHide = () => document.visibilityState === "hidden" && flush();
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      flush();
    };
  }, []);

  const shared = {
    id,
    value: draft,
    placeholder,
    maxLength,
    "aria-label": label,
    onBlur: flush,
  };
  return rows ? (
    <Textarea {...shared} rows={rows} onChange={(e) => setDraft(e.target.value)} />
  ) : (
    <Input {...shared} onChange={(e) => setDraft(e.target.value)} />
  );
}
