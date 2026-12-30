"use client";

import { Loader2 } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Inline "working" label for buttons and panels. */
export function Working({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2" role="status">
      <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
      {children}
    </span>
  );
}

export function ErrorNote({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <p
      role="alert"
      className={cn(
        "rounded-lg border border-red-400/40 bg-red-500/10 px-3 py-2 text-sm text-red-100",
        className,
      )}
    >
      {children}
    </p>
  );
}

/** Heading and one-line help at the top of each step. */
export function StepIntro({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-2">
      <h2 className="text-balance text-2xl font-semibold tracking-tight">{title}</h2>
      <p className="max-w-prose text-pretty leading-relaxed text-slate-300">{children}</p>
    </div>
  );
}

export function FieldLabel({
  htmlFor,
  label,
  help,
}: {
  htmlFor?: string;
  label: string;
  help?: string;
}) {
  return (
    <div className="space-y-0.5">
      <label htmlFor={htmlFor} className="block font-medium">
        {label}
      </label>
      {help ? <p className="text-sm text-slate-400">{help}</p> : null}
    </div>
  );
}

/** Goes beside every grade or piece of feedback the AI writes. */
export function AiNote({ children }: { children?: ReactNode }) {
  return (
    <p className="text-xs leading-relaxed text-slate-400">
      {children ?? "This feedback is from an AI and can be wrong. Trust the paper, or ask a teacher."}
    </p>
  );
}

/** Asks before something the student can't undo. Focus starts on the safe choice. */
export function ConfirmBox({
  question,
  detail,
  confirm,
  cancel,
  onConfirm,
  onCancel,
}: {
  question: string;
  detail: string;
  confirm: string;
  cancel: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div role="alertdialog" aria-label={question} aria-describedby="confirm-detail" className="space-y-3 rounded-xl border border-amber-300/40 bg-amber-300/5 p-4">
      <div className="space-y-1">
        <p className="font-medium text-slate-100">{question}</p>
        <p id="confirm-detail" className="text-sm leading-relaxed text-slate-300">{detail}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" autoFocus onClick={onCancel}>
          {cancel}
        </Button>
        <Button size="sm" variant="destructive" onClick={onConfirm}>
          {confirm}
        </Button>
      </div>
    </div>
  );
}

/** Small tappable suggestion. */
export function Chip({
  children,
  onClick,
  disabled,
  selected,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  selected?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selected}
      className={cn(
        "min-h-9 pointer-coarse:min-h-11 rounded-full border px-3 py-1.5 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
        selected
          ? "border-sky-400 bg-sky-400/15 text-sky-100"
          : "border-slate-700 text-slate-200 hover:border-sky-400/60 hover:bg-sky-400/10",
      )}
    >
      {children}
    </button>
  );
}
