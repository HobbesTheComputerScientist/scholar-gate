"use client";

import { ArrowLeft, ArrowRight, Check, ExternalLink, FileText, MessageCircle, Play, Plus, Trash2, X } from "lucide-react";
import { FormEvent, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { LEVELS } from "@/lib/ai/levels";
import { api, messageOf } from "@/lib/client/api";
import { useDraft } from "@/lib/client/use-draft";
import {
  EXPERIENCE_LEVELS,
  type ExperienceLevel,
  type KeyConcept,
  type LearningLink,
  type Project,
} from "@/lib/db/types";
import { LENGTHS, LESSON_LENGTHS, MAX_IDEAS, MIN_IDEAS, type LessonLength } from "@/lib/lesson";
import { isInterestSpecific } from "@/lib/phases/gates";
import { cn } from "@/lib/utils";
import { AiNote, Chip, ConfirmBox, ErrorNote, StepIntro, Working } from "@/src/components/ui-bits";
import { useWorkspace } from "@/src/components/workspace-context";

type NewLesson = { level?: ExperienceLevel; length?: LessonLength };

export function LearnStep() {
  const { project, save, setProject, goTo } = useWorkspace();
  const { keyConcepts: concepts, interest, experienceLevel } = project.state;
  const [index, setIndex] = useState(() => {
    const next = concepts.findIndex((concept) => !concept.understood);
    return next === -1 ? 0 : next;
  });
  const [writing, setWriting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** A new lesson waiting for the student's OK, because it erases their answers. */
  const [asking, setAsking] = useState<NewLesson | null>(null);
  const requested = useRef(false);
  const top = useRef<HTMLOListElement>(null);
  const ready = isInterestSpecific(interest);

  const answered = concepts.filter((row) => row.response || row.guess).length;

  async function writeLesson(next: NewLesson = {}) {
    setAsking(null);
    setWriting(true);
    setError(null);
    try {
      const body = await api<{ project: Project }>(`/api/projects/${project.id}/lesson`, {
        body: next,
      });
      setIndex(0);
      setProject(body.project);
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

  if (concepts.length === 0 || writing) {
    return (
      <div className="space-y-6">
        <StepIntro title="Learn the basics">
          The key ideas behind your topic, with something to try in each one. Your coach picks how many
          you need, and you can add or remove some.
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
            <Working>
              Writing your lesson and finding videos and articles. This takes about 15 seconds.
            </Working>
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
  const last = index === concepts.length - 1;

  const request = (next: NewLesson) =>
    answered > 0 ? setAsking(next) : void writeLesson(next);

  function show(next: number) {
    setIndex(next);
    top.current?.scrollIntoView({ block: "start" });
  }

  return (
    <div className="space-y-6">
      <StepIntro title="Learn the basics">
        Guess first, then read, then try it yourself. Your quiz is based on {concepts.length === 1 ? "this idea" : `these ${concepts.length} ideas`}.
      </StepIntro>

      <ol ref={top} className="flex scroll-mt-6 gap-2" aria-label="Key ideas">
        {concepts.map((row, i) => (
          <li key={row.id} className="flex-1">
            <button
              type="button"
              aria-label={`Idea ${i + 1}: ${row.title}${row.understood ? " (done)" : ""}`}
              aria-current={i === index ? "step" : undefined}
              onClick={() => show(i)}
              className="group block w-full py-2 pointer-coarse:py-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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

      <ConceptCard key={concept.id} concept={concept} number={index + 1} total={concepts.length} />

      <div className="flex flex-wrap items-center gap-2">
        {index > 0 ? (
          <Button variant="ghost" onClick={() => show(index - 1)}>
            <ArrowLeft aria-hidden /> Back
          </Button>
        ) : null}
        {!concept.understood && !concept.task ? (
          // Lessons written before ideas had tasks.
          <Button onClick={() => save({ understoodConcepts: [...understood, concept.id] })}>
            <Check aria-hidden /> Got it
          </Button>
        ) : last ? (
          <Button
            variant={allDone ? "default" : "outline"}
            onClick={() =>
              allDone ? goTo("ideas") : show(concepts.findIndex((row) => !row.understood))
            }
          >
            {allDone ? "Next: write question ideas" : "Go to the ideas I skipped"}
          </Button>
        ) : (
          <Button variant={concept.understood ? "default" : "ghost"} onClick={() => show(index + 1)}>
            {concept.understood ? "Next idea" : "Skip for now"} <ArrowRight aria-hidden />
          </Button>
        )}
      </div>

      <AdjustLesson
        concept={concept}
        onAdded={(count) => show(count - 1)}
        onRemoved={() => show(Math.max(0, index - 1))}
      />

      <details className="border-t border-slate-800 pt-5 text-sm text-slate-300">
        <summary className="cursor-pointer hover:text-slate-100 pointer-coarse:py-3">
          Get a different lesson (level now: {LEVELS[experienceLevel].name})
        </summary>
        <div className="mt-4 space-y-5">
          <OptionList
            title="Too long or too short?"
            options={LESSON_LENGTHS.map((id) => ({ id, ...LENGTHS[id] }))}
            onPick={(length) => request({ length })}
          />
          <OptionList
            title="Too easy or too hard? Your quiz and coach change to match."
            options={EXPERIENCE_LEVELS.map((id) => ({ id, ...LEVELS[id] }))}
            current={experienceLevel}
            onPick={(level) => request({ level })}
          />
          {asking ? (
            <ConfirmBox
              question={`Get a new ${asking.level ? LEVELS[asking.level].name : LENGTHS[asking.length ?? "auto"].name} lesson?`}
              detail={`This erases this lesson and your answers to ${answered} of its ${concepts.length} ideas. You can't get them back. Your question ideas, papers, and chat stay.`}
              confirm="Erase and get a new lesson"
              cancel="Keep this lesson"
              onConfirm={() => void writeLesson(asking)}
              onCancel={() => setAsking(null)}
            />
          ) : null}
        </div>
      </details>
      {error ? <ErrorNote>{error}</ErrorNote> : null}
    </div>
  );
}

function OptionList<T extends string>({
  title,
  options,
  current,
  onPick,
}: {
  title: string;
  options: { id: T; name: string; about: string }[];
  current?: T;
  onPick: (id: T) => void;
}) {
  return (
    <div className="space-y-2">
      <p className="text-slate-400">{title}</p>
      <ul className="divide-y divide-slate-800 rounded-xl border border-slate-800">
        {options.map((option) => (
          <li key={option.id}>
            <button
              type="button"
              className="w-full px-4 py-3 text-left hover:bg-slate-800/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              onClick={() => onPick(option.id)}
            >
              <span className="font-medium text-slate-100">{option.name}</span>
              {option.id === current ? <span className="text-sky-300"> (yours now)</span> : null}
              <span className="block text-slate-400">{option.about}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Add an idea about anything, or drop this one. Other answers are kept. */
function AdjustLesson({
  concept,
  onAdded,
  onRemoved,
}: {
  concept: KeyConcept;
  onAdded: (count: number) => void;
  onRemoved: () => void;
}) {
  const { project, setProject } = useWorkspace();
  const count = project.state.keyConcepts.length;
  const [wants, setWants] = useState("");
  const [busy, setBusy] = useState<"add" | "remove" | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function change(kind: "add" | "remove") {
    setBusy(kind);
    setRemoving(null);
    setError(null);
    try {
      const body = await api<{ project: Project }>(`/api/projects/${project.id}/lesson/ideas`, {
        method: kind === "add" ? "POST" : "DELETE",
        body: kind === "add" ? { wants } : { conceptId: concept.id },
      });
      setProject(body.project);
      if (kind === "add") {
        setWants("");
        onAdded(body.project.state.keyConcepts.length);
      } else {
        onRemoved();
      }
    } catch (changeError) {
      setError(messageOf(changeError));
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="space-y-3 border-t border-slate-800 pt-5" aria-labelledby="adjust-heading">
      <h3 id="adjust-heading" className="font-medium">
        Make this lesson yours
      </h3>
      {count < MAX_IDEAS ? (
        <form
          className="space-y-2"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            if (!busy) void change("add");
          }}
        >
          <label htmlFor="wants" className="block text-sm text-slate-300">
            What else do you want to learn about? Leave it empty and your coach will pick.
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              id="wants"
              value={wants}
              maxLength={200}
              autoComplete="off"
              disabled={busy !== null}
              onChange={(event) => setWants(event.target.value)}
            />
            <Button type="submit" variant="outline" disabled={busy !== null}>
              {busy === "add" ? <Working>Writing it</Working> : <><Plus aria-hidden /> Add an idea</>}
            </Button>
          </div>
        </form>
      ) : (
        <p className="text-sm text-slate-400">Your lesson is full at {MAX_IDEAS} ideas. Remove one to make room.</p>
      )}
      {count > MIN_IDEAS ? (
        <Button
          size="sm"
          variant="ghost"
          disabled={busy !== null}
          onClick={() => (concept.response || concept.guess ? setRemoving(concept.id) : void change("remove"))}
        >
          <Trash2 aria-hidden /> Remove &ldquo;{concept.title}&rdquo;
        </Button>
      ) : null}
      {removing === concept.id ? (
        <ConfirmBox
          question={`Remove "${concept.title}"?`}
          detail="What you wrote for this idea goes too, and you can't get it back. Your other answers stay."
          confirm="Remove idea"
          cancel="Keep it"
          onConfirm={() => void change("remove")}
          onCancel={() => setRemoving(null)}
        />
      ) : null}
      {error ? <ErrorNote>{error}</ErrorNote> : null}
    </section>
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
  const [guess, setGuess] = useDraft(`guess-${concept.id}`);
  const [reading, setReading] = useState(!concept.predict || concept.understood || guess !== "");

  return (
    <article className="space-y-6 rounded-xl border border-slate-800 bg-slate-900 p-5 sm:p-7">
      <header className="space-y-1">
        <p className="text-sm text-slate-400">
          Idea {number} of {total}
        </p>
        <h3 className="text-balance text-xl font-semibold">{concept.title}</h3>
      </header>

      {reading ? (
        <>
          {guess || concept.guess ? (
            <p className="text-sm text-slate-400">Your guess: {concept.guess || guess}</p>
          ) : null}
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
          {concept.resources.length > 0 ? <Links links={concept.resources} /> : null}
          {concept.check ? <PracticeQuestion check={concept.check} id={concept.id} /> : null}
          {concept.task ? <WrittenTask concept={concept} guess={guess} /> : null}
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
        </>
      ) : (
        <GuessFirst
          question={concept.predict}
          onGuess={(text) => {
            setGuess(text);
            setReading(true);
          }}
        />
      )}
    </article>
  );
}

function GuessFirst({ question, onGuess }: { question: string; onGuess: (guess: string) => void }) {
  const [text, setText] = useState("");
  return (
    <form
      className="space-y-3"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        if (text.trim()) onGuess(text.trim());
      }}
    >
      <label htmlFor="guess" className="block max-w-prose text-pretty text-[17px] leading-relaxed">
        <span className="block text-sm font-medium text-sky-300">Guess before you read</span>
        {question}
      </label>
      <Input
        id="guess"
        value={text}
        maxLength={500}
        autoComplete="off"
        placeholder="A wrong guess still helps you remember"
        onChange={(event) => setText(event.target.value)}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={!text.trim()}>
          Lock in my guess
        </Button>
        <Chip onClick={() => onGuess("No idea yet")}>No idea yet</Chip>
      </div>
    </form>
  );
}

function Links({ links }: { links: LearningLink[] }) {
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium text-sky-300">Watch or read more</p>
      <ul className="divide-y divide-slate-800 rounded-lg border border-slate-800">
        {links.map((link) => (
          <li key={link.url}>
            <a
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-start gap-3 px-3 py-2.5 text-sm hover:bg-slate-800/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              {link.kind === "video" ? (
                <Play className="mt-0.5 size-4 shrink-0 text-sky-300" aria-label="Video" />
              ) : (
                <FileText className="mt-0.5 size-4 shrink-0 text-sky-300" aria-label="Article" />
              )}
              <span className="min-w-0 flex-1">
                <span className="block text-pretty leading-snug">{link.title}</span>
                <span className="block text-slate-400">{link.source}</span>
              </span>
              <ExternalLink className="mt-0.5 size-4 shrink-0 text-slate-400" aria-label="Opens in a new tab" />
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

function PracticeQuestion({ check, id }: { check: NonNullable<KeyConcept["check"]>; id: string }) {
  const [tried, setTried] = useState<string[]>([]);
  const solved = tried.includes(check.answer);
  return (
    <fieldset className="space-y-3 border-t border-slate-800 pt-5">
      <legend className="sr-only">Practice question</legend>
      <p className="max-w-prose text-pretty font-medium leading-snug" id={`check-${id}`}>
        <span className="block pb-1 text-sm text-sky-300">Try it</span>
        {check.question}
      </p>
      <ul className="space-y-2" aria-labelledby={`check-${id}`}>
        {check.options.map((option) => {
          const picked = tried.includes(option);
          const right = picked && option === check.answer;
          return (
            <li key={option}>
              <button
                type="button"
                disabled={picked || solved}
                onClick={() => setTried([...tried, option])}
                className={cn(
                  "flex w-full items-start gap-2 rounded-lg border px-3 py-2.5 text-left leading-relaxed transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  right
                    ? "border-emerald-400/60 bg-emerald-500/10"
                    : picked
                      ? "border-slate-800 text-slate-400"
                      : "border-slate-700 enabled:hover:border-slate-500 enabled:hover:bg-slate-800/50",
                )}
              >
                {right ? (
                  <Check className="mt-1 size-4 shrink-0 text-emerald-300" aria-label="Correct:" />
                ) : picked ? (
                  <X className="mt-1 size-4 shrink-0" aria-label="Not this one:" />
                ) : null}
                {option}
              </button>
            </li>
          );
        })}
      </ul>
      <p role="status" className="max-w-prose text-pretty text-sm leading-relaxed text-slate-300">
        {solved ? check.why : tried.length > 0 ? "Not that one. Look back at how it works, then pick again." : ""}
      </p>
    </fieldset>
  );
}

function WrittenTask({ concept, guess }: { concept: KeyConcept; guess: string }) {
  const { project, setProject } = useWorkspace();
  const [answer, setAnswer] = useDraft(`task-${concept.id}`);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const showForm = editing || !concept.understood;

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!answer.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const body = await api<{ project: Project }>(`/api/projects/${project.id}/lesson/respond`, {
        body: { conceptId: concept.id, guess: guess || concept.guess, answer },
      });
      setProject(body.project);
      setEditing(false);
    } catch (sendError) {
      setError(messageOf(sendError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-3 border-t border-slate-800 pt-5">
      <label htmlFor={`task-${concept.id}`} className="block max-w-prose text-pretty font-medium leading-snug">
        <span className="block pb-1 text-sm text-sky-300">Your turn</span>
        {concept.task}
      </label>
      {showForm ? (
        <form className="space-y-3" onSubmit={(event) => void send(event)}>
          <Textarea
            id={`task-${concept.id}`}
            rows={3}
            value={answer}
            maxLength={2000}
            disabled={busy}
            placeholder="A few sentences in your own words"
            onChange={(event) => setAnswer(event.target.value)}
          />
          <Button type="submit" disabled={busy || !answer.trim()}>
            {busy ? <Working>Your coach is reading</Working> : "Get feedback"}
          </Button>
        </form>
      ) : (
        <p className="whitespace-pre-wrap break-words border-l-2 border-sky-400/50 pl-3 text-sm leading-relaxed">
          {concept.response}
        </p>
      )}
      {error ? <ErrorNote>{error}</ErrorNote> : null}
      {concept.feedback ? (
        <p role="status" className="max-w-prose text-pretty text-sm leading-relaxed text-slate-200">
          <span className="font-medium text-sky-300">Coach: </span>
          {concept.feedback}
        </p>
      ) : null}
      {concept.feedback ? (
        <AiNote>This lesson and feedback are from an AI and can be wrong. Check with the links above or a teacher.</AiNote>
      ) : null}
      {showForm ? null : (
        <button
          type="button"
          className="text-sm text-sky-300 underline pointer-coarse:py-3 underline-offset-4 hover:text-sky-200"
          onClick={() => {
            setAnswer(concept.response);
            setEditing(true);
          }}
        >
          Improve my answer
        </button>
      )}
    </section>
  );
}
