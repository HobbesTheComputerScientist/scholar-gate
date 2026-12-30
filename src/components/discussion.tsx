"use client";

import { Check } from "lucide-react";
import { FormEvent, useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { api, messageOf } from "@/lib/client/api";
import { useDraft } from "@/lib/client/use-draft";
import type { DiscussionKind, Project } from "@/lib/db/types";
import { LENSES, critiqueAngle, findDiscussion } from "@/lib/discussions";
import { cn } from "@/lib/utils";
import { AiNote, ErrorNote, Working } from "@/src/components/ui-bits";
import { useWorkspace } from "@/src/components/workspace-context";

/** A guided back-and-forth with the coach about one idea or one paper. */
export function DiscussionThread({
  kind,
  targetId,
  finished,
}: {
  kind: DiscussionKind;
  targetId: string;
  /** Shown once every part is done. */
  finished: string;
}) {
  const { project, papers, setProject } = useWorkspace();
  const discussion = findDiscussion(project.state, kind, targetId);
  const lenses = LENSES[kind];
  const { next, turns } = discussion;
  const current = next ? lenses.findIndex((lens) => lens.id === next.lens) : lenses.length;
  const [answer, setAnswer] = useDraft(`discuss-${project.id}-${kind}-${targetId}`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const field = useId();

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!next || !answer.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const body = await api<{ project: Project }>(`/api/projects/${project.id}/discuss`, {
        body: { kind, targetId, question: next.question, answer },
      });
      setAnswer("");
      setProject(body.project);
    } catch (sendError) {
      setError(messageOf(sendError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5 rounded-xl bg-slate-950/60 p-4 sm:p-5">
      <ol className="flex flex-wrap gap-x-5 gap-y-1 text-sm" aria-label="Parts of this discussion">
        {lenses.map((lens, index) => (
          <li
            key={lens.id}
            aria-current={index === current ? "step" : undefined}
            className={cn(
              "flex items-center gap-1.5",
              index < current ? "text-sky-300" : index === current ? "font-medium" : "text-slate-400",
            )}
          >
            {index < current ? <Check className="size-3.5" aria-label="Done:" /> : <span>{index + 1}.</span>}
            <span>{lens.label}</span>
          </li>
        ))}
      </ol>

      {turns.map((turn, index) => (
        <div key={index} className="space-y-2 text-sm leading-relaxed">
          <p className="text-slate-400">{turn.question}</p>
          <p className="whitespace-pre-wrap break-words border-l-2 border-sky-400/50 pl-3">
            <span className="sr-only">You: </span>
            {turn.answer}
          </p>
          <p className="text-pretty text-slate-200">
            <span className="font-medium text-sky-300">Coach: </span>
            {turn.feedback}
          </p>
        </div>
      ))}

      {turns.length > 0 ? <AiNote /> : null}

      {next ? (
        <form className="space-y-3" onSubmit={(event) => void send(event)}>
          <label htmlFor={field} className="block text-pretty font-medium leading-snug">
            {next.question}
          </label>
          {kind === "paper" && next.lens === "trust" ? (
            <p className="text-sm text-slate-400">
              Practice for this paper: {critiqueAngle(project.state, papers, targetId).focus}. Any good
              reason to doubt or trust it counts.
            </p>
          ) : null}
          <Textarea
            id={field}
            rows={3}
            value={answer}
            maxLength={2000}
            disabled={busy}
            placeholder="A sentence or two is plenty. Rough is fine."
            onChange={(event) => setAnswer(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) void send(event);
            }}
          />
          {error ? <ErrorNote>{error}</ErrorNote> : null}
          <Button type="submit" size="sm" disabled={busy || !answer.trim()}>
            {busy ? <Working>Your coach is reading</Working> : "Answer"}
          </Button>
        </form>
      ) : (
        <p className="flex items-start gap-2 text-sm leading-relaxed text-emerald-200" role="status">
          <Check className="mt-0.5 size-4 shrink-0" aria-hidden />
          {finished}
        </p>
      )}
    </div>
  );
}
