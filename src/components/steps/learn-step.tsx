"use client";

import { ArrowLeft, Check, MessageCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { api, messageOf } from "@/lib/client/api";
import type { KeyConcept } from "@/lib/db/types";
import { isInterestSpecific } from "@/lib/phases/gates";
import { cn } from "@/lib/utils";
import { ErrorNote, StepIntro, Working } from "@/src/components/ui-bits";
import { useWorkspace } from "@/src/components/workspace-context";

export function LearnStep() {
  const { project, save, reload, goTo } = useWorkspace();
  const { keyConcepts: concepts, interest } = project.state;
  const [index, setIndex] = useState(() => {
    const next = concepts.findIndex((concept) => !concept.understood);
    return next === -1 ? 0 : next;
  });
  const [writing, setWriting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requested = useRef(false);
  const top = useRef<HTMLOListElement>(null);
  const ready = isInterestSpecific(interest);

  async function writeLesson() {
    setWriting(true);
    setError(null);
    try {
      await api(`/api/projects/${project.id}/lesson`, { method: "POST" });
      setIndex(0);
      await reload();
    } catch (lessonError) {
      setError(messageOf(lessonError));
    } finally {
      setWriting(false);
    }
  }

  // Opening this step for the first time writes the lesson.
  useEffect(() => {
    if (requested.current || !ready || concepts.length > 0) return;
    requested.current = true;
    void (async () => {
      await writeLesson();
    })();
  });

  if (!ready) {
    return (
      <div className="space-y-5">
        <StepIntro title="Learn the basics">
          Your lesson is written for your exact topic, so pick a specific one first.
        </StepIntro>
        <Button onClick={() => goTo("topic")}>Go to your topic</Button>
      </div>
    );
  }

  if (concepts.length === 0) {
    return (
      <div className="space-y-6">
        <StepIntro title="Learn the basics">
          Five short ideas that will help you ask better questions about your topic.
        </StepIntro>
        {error ? (
          <div className="space-y-3">
            <ErrorNote>{error}</ErrorNote>
            <Button onClick={() => void writeLesson()} disabled={writing}>
              Try again
            </Button>
          </div>
        ) : (
          <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-900 p-6">
            <Working>Writing a lesson just for you. This takes a few seconds.</Working>
            <div className="space-y-2.5" aria-hidden>
              {["w-1/3", "w-full", "w-11/12", "w-2/3"].map((width) => (
                <div key={width} className={cn("h-3.5 animate-pulse rounded bg-slate-800 motion-reduce:animate-none", width)} />
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  const concept = concepts[Math.min(index, concepts.length - 1)];
  const understood = concepts.filter((row) => row.understood).map((row) => row.id);
  const allDone = understood.length === concepts.length;

  function show(next: number) {
    setIndex(next);
    top.current?.scrollIntoView({ block: "start" });
  }

  function gotIt() {
    if (!concept.understood) {
      void save({ understoodConcepts: [...understood, concept.id] });
    }
    const next = concepts.findIndex((row, i) => i > index && !row.understood);
    if (next !== -1) show(next);
    else if (index < concepts.length - 1) show(index + 1);
  }

  return (
    <div className="space-y-6">
      <StepIntro title="Learn the basics">
        Five short ideas about your topic. Read one, make sure it clicks, then move on. Your quiz
        only covers what&apos;s here.
      </StepIntro>

      <ol ref={top} className="flex scroll-mt-6 gap-2" aria-label="Key ideas">
        {concepts.map((row, i) => (
          <li key={row.id} className="flex-1">
            <button
              type="button"
              aria-label={`Idea ${i + 1}: ${row.title}${row.understood ? " (understood)" : ""}`}
              aria-current={i === index ? "step" : undefined}
              onClick={() => show(i)}
              className="group block w-full py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span
                className={cn(
                  "block h-1.5 rounded-full transition-colors",
                  row.understood ? "bg-sky-400" : "bg-slate-700 group-hover:bg-slate-600",
                  i === index && "ring-2 ring-sky-300/50 ring-offset-2 ring-offset-background",
                )}
              />
            </button>
          </li>
        ))}
      </ol>

      <ConceptCard concept={concept} number={index + 1} total={concepts.length} />

      <div className="flex flex-wrap items-center gap-2">
        {index > 0 ? (
          <Button variant="ghost" onClick={() => show(index - 1)}>
            <ArrowLeft aria-hidden /> Back
          </Button>
        ) : null}
        {allDone && index === concepts.length - 1 ? (
          <Button onClick={() => goTo("ideas")}>Next: write question ideas</Button>
        ) : (
          <Button onClick={gotIt}>
            <Check aria-hidden /> {concept.understood ? "Next idea" : "Got it"}
          </Button>
        )}
      </div>

      <details className="text-sm text-slate-400">
        <summary className="cursor-pointer hover:text-slate-200">Changed your topic?</summary>
        <div className="mt-3 space-y-3">
          <p>You can get a new lesson. It replaces this one.</p>
          <Button size="sm" variant="outline" disabled={writing} onClick={() => void writeLesson()}>
            {writing ? <Working>Writing</Working> : "Write a new lesson"}
          </Button>
          {error ? <ErrorNote>{error}</ErrorNote> : null}
        </div>
      </details>
    </div>
  );
}

function ConceptCard({
  concept,
  number,
  total,
}: {
  concept: KeyConcept;
  number: number;
  total: number;
}) {
  const { ask, coachBusy } = useWorkspace();
  return (
    <article className="space-y-5 rounded-xl border border-slate-800 bg-slate-900 p-5 sm:p-7">
      <header className="space-y-1">
        <p className="text-sm text-slate-400">
          Idea {number} of {total}
        </p>
        <h3 className="text-balance text-xl font-semibold">{concept.title}</h3>
      </header>
      <p className="max-w-prose text-pretty text-[17px] leading-relaxed">{concept.summary}</p>
      {concept.example ? (
        <div className="max-w-prose space-y-1">
          <p className="text-sm font-medium text-sky-300">For example</p>
          <p className="text-pretty leading-relaxed text-slate-300">{concept.example}</p>
        </div>
      ) : null}
      {concept.misconception ? (
        <div className="max-w-prose space-y-1">
          <p className="text-sm font-medium text-amber-200">Watch out</p>
          <p className="text-pretty leading-relaxed text-slate-300">{concept.misconception}</p>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2 border-t border-slate-800 pt-4">
        <Button
          size="sm"
          variant="outline"
          disabled={coachBusy}
          onClick={() => ask(`Can you teach me more about "${concept.title}"? Go deeper and use an example.`)}
        >
          <MessageCircle aria-hidden /> Go deeper
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={coachBusy}
          onClick={() => ask(`I don't get "${concept.title}" yet. Can you explain it more simply?`)}
        >
          I&apos;m confused
        </Button>
      </div>
    </article>
  );
}
