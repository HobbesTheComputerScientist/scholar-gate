"use client";

import { ArrowLeft, Check, Lock, MessageCircle, PencilLine } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { ApiError, api, messageOf } from "@/lib/client/api";
import { createSaveQueue, withEdit } from "@/lib/client/save-queue";
import { isAnswered, streamChat } from "@/lib/client/stream-chat";
import type {
  ChatMessage,
  Decision,
  Paper,
  Project,
  ProposedPatch,
} from "@/lib/db/types";
import { STEP_IDS, currentStep, getSteps, type Step, type StepId } from "@/lib/phases/steps";
import { cn } from "@/lib/utils";
import { CoachPanel } from "@/src/components/coach-panel";
import { IdeasStep } from "@/src/components/steps/ideas-step";
import { LearnStep } from "@/src/components/steps/learn-step";
import { PapersStep } from "@/src/components/steps/papers-step";
import { PlanStep } from "@/src/components/steps/plan-step";
import { QuestionStep } from "@/src/components/steps/question-step";
import { QuizStep } from "@/src/components/steps/quiz-step";
import { TopicStep } from "@/src/components/steps/topic-step";
import { ErrorNote, StepIntro, Working } from "@/src/components/ui-bits";
import {
  WorkspaceProvider,
  type StateEdit,
  type Workspace,
} from "@/src/components/workspace-context";

type Payload = {
  project: Project;
  papers: Paper[];
  decisions: Decision[];
  messages: ChatMessage[];
  patches: ProposedPatch[];
};

const STEP_VIEWS: Record<StepId, () => React.ReactNode> = {
  topic: TopicStep,
  learn: LearnStep,
  ideas: IdeasStep,
  quiz: QuizStep,
  papers: PapersStep,
  question: QuestionStep,
  plan: PlanStep,
};

const PROFILE_LABELS: Record<string, string> = {
  interest: "your topic",
  background: "what you know",
  experienceLevel: "your experience",
  constraints: "your limits",
};

/** Below this width the coach is a tab of its own (Tailwind's `lg`). */
const isWide = () => window.matchMedia("(min-width: 1024px)").matches;

/** Which step and tab the address points to, so Back, refresh, and links work. */
function readAddress(): { step: StepId | null; view: "step" | "coach" } {
  const query = new URL(window.location.href).searchParams;
  const step = query.get("step");
  return {
    step: isStep(step) ? step : null,
    view: query.get("view") === "coach" ? "coach" : "step",
  };
}

function address(step: StepId, view: "step" | "coach"): URL {
  const url = new URL(window.location.href);
  url.searchParams.set("step", step);
  if (view === "coach") url.searchParams.set("view", "coach");
  else url.searchParams.delete("view");
  return url;
}

const isStep = (value: string | null): value is StepId =>
  STEP_IDS.includes(value as StepId);

export function WorkspaceShell({ projectId }: { projectId: string }) {
  const [data, setData] = useState<Payload | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<"idle" | "saving" | "saved" | "unsaved">("idle");
  const [step, setStep] = useState<StepId | null>(null);
  const [view, setView] = useState<"step" | "coach">("step");
  const [sending, setSending] = useState(false);
  const [notices, setNotices] = useState<string[]>([]);
  /** A message the coach never answered, so it can be sent again. */
  const [failed, setFailed] = useState<string | null>(null);
  const [busyPatchId, setBusyPatchId] = useState<string | null>(null);
  const main = useRef<HTMLElement>(null);
  const [queue] = useState(() =>
    createSaveQueue({
      send: async (edit) => {
        const body = await api<{ project: Project }>(`/api/projects/${projectId}`, {
          method: "PATCH",
          body: edit,
          // Lets the save finish if a phone puts the page to sleep.
          keepalive: document.visibilityState === "hidden",
        });
        return body.project;
      },
      onStart: () => setSaving("saving"),
      onSaved: (next) => {
        setData((current) => (current ? { ...current, project: next } : current));
        setSaving("saved");
        setError(null);
      },
      onError: (saveError, kept) => {
        setSaving(kept ? "unsaved" : "idle");
        setError(
          kept
            ? `Your last change isn't saved yet. Keep this page open and we'll keep trying. ${messageOf(saveError)}`
            : `That change wasn't saved. ${messageOf(saveError)}`,
        );
      },
    }),
  );

  const load = useCallback(async () => {
    const next = await api<Payload>(`/api/projects/${projectId}`);
    setData({ ...next, project: withEdit(next.project, queue.unsaved()) });
    return next;
  }, [projectId, queue]);

  // Send anything a lost connection left behind.
  useEffect(() => {
    const retry = () => queue.retry();
    const onShow = () => document.visibilityState === "visible" && retry();
    const timer = setInterval(retry, 15_000);
    window.addEventListener("online", retry);
    document.addEventListener("visibilitychange", onShow);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", retry);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [queue]);

  useEffect(() => {
    void (async () => {
      try {
        const next = await load();
        const steps = getSteps(next.project.state, next.papers, next.decisions.length);
        const wanted = readAddress();
        const first = wanted.step ?? currentStep(steps);
        setStep(first);
        setView(wanted.view);
        window.history.replaceState(null, "", address(first, wanted.view));
      } catch (firstError) {
        setLoadError(messageOf(firstError));
      }
    })();
  }, [load]);

  // Names the browser tab, and the file when a plan is saved as a PDF.
  const name = data?.project.name;
  useEffect(() => {
    if (!name) return;
    document.title = `${name} | Research Coach`;
    return () => {
      document.title = "Research Coach";
    };
  }, [name]);

  // The Back button or gesture returns to the last step instead of leaving.
  useEffect(() => {
    const onBack = () => {
      const { step: earlier, view: tab } = readAddress();
      if (earlier) setStep(earlier);
      setView(tab);
      main.current?.scrollTo({ top: 0 });
    };
    window.addEventListener("popstate", onBack);
    return () => window.removeEventListener("popstate", onBack);
  }, []);

  if (loadError) {
    return (
      <div className="mx-auto max-w-md space-y-4 px-4 py-20">
        <h1 className="text-xl font-semibold">We couldn&apos;t open this project</h1>
        <ErrorNote>{loadError}</ErrorNote>
        <Button asChild>
          <Link href="/">Back to your projects</Link>
        </Button>
      </div>
    );
  }
  if (!data || !step) {
    return (
      <div className="flex min-h-dvh items-center justify-center text-slate-300">
        <Working>Opening your project</Working>
      </div>
    );
  }

  const { project, papers, decisions, messages, patches } = data;
  const steps = getSteps(project.state, papers, decisions.length);
  const active = steps.find((row) => row.id === step)!;

  function show(next: StepId, tab: "step" | "coach") {
    // On a wide screen both are visible, so the tab isn't a place to go back to.
    const to = isWide() ? "step" : tab;
    const url = address(next, to);
    if (url.href !== window.location.href) window.history.pushState(null, "", url);
    setStep(next);
    setView(tab);
  }

  function goTo(next: StepId) {
    show(next, "step");
    main.current?.scrollTo({ top: 0 });
    // Keyboard and screen reader users land in the new step, not the old button.
    requestAnimationFrame(() => main.current?.focus({ preventScroll: true }));
  }

  async function reload() {
    try {
      await load();
    } catch (reloadError) {
      setError(messageOf(reloadError));
    }
  }

  function save(edit: StateEdit) {
    // Show the change right away; the server's copy replaces it once saved.
    setData((current) =>
      current ? { ...current, project: withEdit(current.project, edit) } : current,
    );
    queue.push(edit);
  }

  async function savePaperById(openAlexId: string) {
    await api("/api/papers", { body: { projectId, openAlexId } });
    await reload();
  }

  async function findAnswer(message: string): Promise<boolean> {
    for (let attempt = 0; attempt < 6; attempt += 1) {
      try {
        const next = await api<Payload>(`/api/projects/${projectId}`);
        if (isAnswered(next.messages, message, messages)) {
          setData({ ...next, project: withEdit(next.project, queue.unsaved()) });
          return true;
        }
      } catch {
        // Still offline: keep trying for a moment.
      }
      await new Promise((resolve) => setTimeout(resolve, 2500));
    }
    return false;
  }

  async function send(message: string) {
    if (sending) return;
    const now = new Date().toISOString();
    const row = (id: string, role: "user" | "assistant", content: string): ChatMessage => ({
      id,
      userId: project.userId,
      projectId,
      role,
      content,
      createdAt: now,
    });
    const replyId = `reply-${now}`;
    setSending(true);
    setFailed(null);
    setNotices([]);
    setData((current) =>
      current
        ? {
            ...current,
            messages: [
              ...current.messages,
              row(`mine-${now}`, "user", message),
              row(replyId, "assistant", ""),
            ],
          }
        : current,
    );
    const addToReply = (text: string) =>
      setData((current) =>
        current
          ? {
              ...current,
              messages: current.messages.map((item) =>
                item.id === replyId ? { ...item, content: item.content + text } : item,
              ),
            }
          : current,
      );

    let gotText = false;
    try {
      await streamChat(projectId, message, (event) => {
        if (event.type === "text" && event.delta) {
          gotText = true;
          addToReply(event.delta);
        } else if (event.type === "notice" && event.message) {
          setNotices((current) => [...current, event.message!]);
        } else if (event.type === "profile" && event.fields?.length) {
          const what = event.fields.map((field) => PROFILE_LABELS[field] ?? field).join(" and ");
          setNotices((current) => [...current, `I updated ${what} for you.`]);
        } else if (event.type === "error") {
          console.error("[chat]", event.message);
          if (gotText) return;
          addToReply("Sorry, I couldn't answer that.");
          setFailed(message);
        }
      });
      // The server has the final reply, suggestions, and any profile changes.
      if (gotText) await reload();
    } catch (sendError) {
      // Phones cut the connection when the screen locks. The coach keeps
      // writing, so look for the finished answer before giving up.
      if (!(sendError instanceof ApiError) && (await findAnswer(message))) return;
      if (gotText) {
        setNotices(["The connection dropped, so this answer may be cut short."]);
        setFailed(message);
      } else {
        addToReply(`Sorry, that didn't go through. ${messageOf(sendError)}`);
        setFailed(message);
      }
    } finally {
      setSending(false);
    }
  }

  async function resolve(id: string, action: "accepted" | "rejected") {
    setBusyPatchId(id);
    setError(null);
    try {
      await api(`/api/patches/${id}`, { body: { action } });
      await reload();
    } catch (patchError) {
      setError(messageOf(patchError));
    } finally {
      setBusyPatchId(null);
    }
  }

  const workspace: Workspace = {
    project,
    papers,
    decisions,
    steps,
    save,
    reload,
    setProject: (next) =>
      setData((current) => (current ? { ...current, project: withEdit(next, queue.unsaved()) } : current)),
    goTo,
    ask: (message) => {
      show(active.id, "coach");
      void send(message);
    },
    coachBusy: sending,
    savePaperById,
  };
  const StepView = STEP_VIEWS[step];

  return (
    <WorkspaceProvider value={workspace}>
      <div className="workspace flex flex-col print:block">
        <header className="flex items-center gap-3 border-b border-slate-800 px-3 py-2 print:hidden">
          <Button asChild variant="ghost" size="icon" aria-label="Back to your projects">
            <Link href="/">
              <ArrowLeft aria-hidden />
            </Link>
          </Button>
          <h1 className="min-w-0 flex-1 truncate font-semibold">{project.name}</h1>
          <p className="shrink-0 text-sm text-slate-400" role="status">
            {saving === "saving" ? "Saving" : saving === "saved" ? "Saved" : saving === "unsaved" ? "Not saved yet" : ""}
          </p>
        </header>

        <StepPills steps={steps} active={step} onSelect={goTo} />

        <main className="grid min-h-0 flex-1 lg:grid-cols-[minmax(0,1fr)_380px] xl:grid-cols-[250px_minmax(0,1fr)_420px] print:block">
          <StepSidebar steps={steps} active={step} onSelect={goTo} />

          <section
            ref={main}
            tabIndex={-1}
            aria-label={active.title}
            className={cn(
              "relative outline-none min-h-0 overflow-y-auto lg:block print:block print:overflow-visible",
              view === "coach" && "hidden",
            )}
          >
            <div className="mx-auto max-w-2xl space-y-8 px-4 py-8 sm:px-8 sm:py-10 print:max-w-none print:p-0">
              {error ? <ErrorNote className="print:hidden">{error}</ErrorNote> : null}
              {active.locked ? (
                <LockedStep steps={steps} onSelect={goTo} />
              ) : (
                <>
                  <StepView key={step} />
                  <NextStep steps={steps} active={active} onSelect={goTo} />
                </>
              )}
            </div>
          </section>

          <section
            aria-label="Coach"
            className={cn(
              "min-h-0 border-slate-800 bg-slate-900/50 lg:block lg:border-l print:hidden",
              view === "step" && "hidden",
            )}
          >
            <CoachPanel
              projectId={projectId}
              topic={project.state.interest}
              step={step}
              messages={messages}
              patches={patches}
              busyPatchId={busyPatchId}
              notices={notices}
              failed={failed}
              sending={sending}
              visible={view === "coach"}
              onSend={(message) => void send(message)}
              onResolve={(id, action) => void resolve(id, action)}
            />
          </section>
        </main>

        <nav className="hide-while-typing grid grid-cols-2 border-t border-slate-800 lg:hidden print:hidden" aria-label="View">
          {(
            [
              ["step", "Your step", PencilLine],
              ["coach", "Coach", MessageCircle],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              aria-pressed={view === id}
              onClick={() => show(active.id, id)}
              className={cn(
                "flex min-h-14 items-center justify-center gap-2 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                view === id ? "text-sky-300" : "text-slate-400",
              )}
            >
              <Icon className="size-5" aria-hidden />
              {label}
              {id === "coach" && patches.length > 0 ? (
                <span className="rounded-full bg-indigo-500 px-1.5 text-xs text-white">
                  {patches.length}
                  <span className="sr-only"> suggestions</span>
                </span>
              ) : null}
            </button>
          ))}
        </nav>
      </div>
    </WorkspaceProvider>
  );
}

type NavProps = { steps: Step[]; active: StepId; onSelect: (step: StepId) => void };

function StepMark({ step, number, active }: { step: Step; number: number; active: boolean }) {
  return (
    <span
      className={cn(
        "flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
        step.done
          ? "bg-sky-400 text-slate-950"
          : active
            ? "border-2 border-sky-400 text-sky-200"
            : "border border-slate-600 text-slate-400",
      )}
    >
      {step.done ? (
        <Check className="size-3.5" strokeWidth={3} aria-label="Done" />
      ) : step.locked ? (
        <Lock className="size-3" aria-label="Locked" />
      ) : (
        number
      )}
    </span>
  );
}

function StepSidebar({ steps, active, onSelect }: NavProps) {
  return (
    <nav
      aria-label="Steps"
      className="hidden min-h-0 space-y-6 overflow-y-auto border-r border-slate-800 px-3 py-6 xl:block print:hidden"
    >
      {([1, 2] as const).map((part) => (
        <div key={part} className="space-y-1">
          <p className="px-3 pb-1 text-sm text-slate-400">
            {part === 1 ? "Part 1: Get to know it" : "Part 2: Find your question"}
          </p>
          {steps.map((step, index) =>
            step.part === part ? (
              <button
                key={step.id}
                type="button"
                aria-current={step.id === active ? "step" : undefined}
                onClick={() => onSelect(step.id)}
                className={cn(
                  "flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  step.id === active ? "bg-slate-800/70" : "hover:bg-slate-900",
                )}
              >
                <StepMark step={step} number={index + 1} active={step.id === active} />
                <span className="min-w-0">
                  <span className="block text-sm font-medium leading-6">{step.title}</span>
                  <span className="block text-[13px] text-slate-400">{step.goal}</span>
                </span>
              </button>
            ) : null,
          )}
        </div>
      ))}
    </nav>
  );
}

function StepPills({ steps, active, onSelect }: NavProps) {
  const current = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    current.current?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [active]);
  return (
    <nav
      aria-label="Steps"
      className="hide-while-typing flex gap-1 overflow-x-auto border-b border-slate-800 px-2 py-2 [scrollbar-width:none] xl:hidden print:hidden"
    >
      {steps.map((step, index) => (
        <button
          key={step.id}
          ref={step.id === active ? current : undefined}
          type="button"
          aria-current={step.id === active ? "step" : undefined}
          onClick={() => onSelect(step.id)}
          className={cn(
            "flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            step.id === active ? "bg-slate-800/70 font-medium" : "text-slate-300",
          )}
        >
          <StepMark step={step} number={index + 1} active={step.id === active} />
          {step.title}
        </button>
      ))}
    </nav>
  );
}

/** Steps that already end in their own "next" button. */
const OWN_NEXT: StepId[] = ["learn", "quiz", "papers", "question", "plan"];

function NextStep({
  steps,
  active,
  onSelect,
}: {
  steps: Step[];
  active: Step;
  onSelect: (step: StepId) => void;
}) {
  if (OWN_NEXT.includes(active.id)) return null;
  const next = steps[steps.indexOf(active) + 1];
  return (
    <footer className="space-y-3 border-t border-slate-800 pt-6">
      {active.done ? (
        <Button size="lg" onClick={() => onSelect(next.id)}>
          Next: {next.title.toLowerCase()}
        </Button>
      ) : (
        <div className="space-y-2 text-sm text-slate-300">
          <p>Before you move on:</p>
          <ul className="list-disc space-y-1 pl-5">
            {active.missing.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      )}
    </footer>
  );
}

function LockedStep({ steps, onSelect }: { steps: Step[]; onSelect: (step: StepId) => void }) {
  const papers = steps.find((step) => step.id === "papers")!;
  const todo = papers.locked
    ? steps.filter((step) => step.part === 1 && !step.done && step.id !== "learn")
    : [papers];
  return (
    <div className="space-y-6">
      {papers.locked ? (
        <StepIntro title="Finish Part 1 first">
          Knowing the basics makes real research papers much easier to read. You have{" "}
          {todo.length === 1 ? "one thing" : `${todo.length} things`} left:
        </StepIntro>
      ) : (
        <StepIntro title="Finish your reading first">
          A strong question grows out of what other people found, and what they missed. Still to do:{" "}
          {papers.missing.map((item) => item.charAt(0).toLowerCase() + item.slice(1)).join(", and ")}.
        </StepIntro>
      )}
      <ul className="space-y-2">
        {todo.map((step) => (
          <li key={step.id}>
            <Button variant="outline" onClick={() => onSelect(step.id)}>
              {step.title}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
