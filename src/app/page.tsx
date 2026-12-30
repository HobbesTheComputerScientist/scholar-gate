"use client";

import { ArrowRight, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useCallback, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api, messageOf } from "@/lib/client/api";
import { clearDrafts } from "@/lib/client/use-draft";
import { EXPERIENCE_LEVEL_LABELS, type ExperienceLevel, type Project } from "@/lib/db/types";
import { currentStep, type Step } from "@/lib/phases/steps";
import { AuthModal, type AuthMode } from "@/src/components/auth-modal";
import { Logo } from "@/src/components/logo";
import { Chip, ErrorNote, Working } from "@/src/components/ui-bits";

type Me = {
  user: {
    id: string;
    email: string | null;
    displayName: string | null;
    guest?: boolean;
  } | null;
  persistence: "supabase" | "documents" | "local";
  guestsAllowed: boolean;
  /** Where beta testers send feedback, when the host set one up. */
  feedbackUrl?: string | null;
};

type Item = { project: Project; steps: Step[] };

const EXAMPLES = [
  "How phone use at night affects teens' sleep",
  "Microplastics in local rivers",
  "Why some songs get stuck in your head",
  "How bilingual kids switch languages",
];

const HOW_IT_WORKS = [
  {
    title: "Get to know your topic",
    body: "An interactive lesson at your level, with videos and articles, then a quiz to prove you've got it.",
  },
  {
    title: "Read real studies",
    body: "Search millions of papers with your coach, and talk through five of them together.",
  },
  {
    title: "Leave with a plan",
    body: "Your own research question, why it matters, and your sources, ready to show a teacher.",
  },
];

/** Only things the app really does; see docs/PRODUCT.md. */
const VERSUS_CHATBOT = [
  {
    them: "Will write a question for you to copy, if you ask.",
    us: "Asks until you find your own, and shows how your thinking changed.",
  },
  {
    them: "Can make up studies that sound real.",
    us: "Uses real papers from a public database, with links you can open and check.",
  },
  {
    them: "Lets you skip straight to an answer.",
    us: "Unlocks your question after you've questioned five papers and compared them.",
  },
];

export default function HomePage() {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [topic, setTopic] = useState("");
  const [level, setLevel] = useState<ExperienceLevel>("brand_new");
  const [starting, setStarting] = useState(false);
  const [auth, setAuth] = useState<{ open: boolean; mode: AuthMode; thenStart: boolean }>({
    open: false,
    mode: "signIn",
    thenStart: false,
  });
  const [deleting, setDeleting] = useState<Item | null>(null);

  const load = useCallback(async () => {
    try {
      const next = await api<Me>("/api/me");
      setMe(next);
      setItems(next.user ? (await api<{ items: Item[] }>("/api/projects")).items : []);
      return next;
    } catch (loadError) {
      setMe((current) => current ?? { user: null, persistence: "local", guestsAllowed: true });
      setItems((current) => current ?? []);
      setError(messageOf(loadError));
      return null;
    }
  }, []);

  useEffect(() => {
    void (async () => {
      // Error from an email-confirmation redirect (see src/proxy.ts).
      const url = new URL(window.location.href);
      const redirectError = url.searchParams.get("auth_error");
      if (redirectError) {
        url.searchParams.delete("auth_error");
        window.history.replaceState(null, "", url);
      }
      await load();
      if (redirectError) {
        setError(`That confirmation link didn't work: ${redirectError}. Try signing in.`);
      }
    })();
  }, [load]);

  const createProject = async () => {
    setStarting(true);
    setError(null);
    try {
      const { project } = await api<{ project: Project }>("/api/projects", {
        body: { interest: topic, experienceLevel: level },
      });
      router.push(`/projects/${project.id}`);
    } catch (startError) {
      setError(messageOf(startError));
      setStarting(false);
    }
  };

  async function handleStart(event: FormEvent) {
    event.preventDefault();
    if (topic.trim().length < 2) {
      document.getElementById("topic")?.focus();
      return;
    }
    if (!me?.user) {
      if (!me?.guestsAllowed) {
        setAuth({ open: true, mode: "signUp", thenStart: true });
        return;
      }
      setStarting(true);
      try {
        await api("/api/auth", { body: { mode: "guest" } });
      } catch (guestError) {
        setError(messageOf(guestError));
        setStarting(false);
        return;
      }
    }
    await createProject();
  }

  async function handleAuthed() {
    const next = await load();
    if (!next?.user || next.user.guest) {
      setError(
        "You're signed in, but this browser didn't keep the session. Allow cookies for this site and try again.",
      );
      return;
    }
    if (auth.thenStart) await createProject();
  }

  async function handleSignOut() {
    await api("/api/auth", { body: { mode: "signOut" } }).catch(() => undefined);
    clearDrafts();
    setItems([]);
    await load();
  }

  async function handleDelete(item: Item) {
    setDeleting(null);
    try {
      await api(`/api/projects/${item.project.id}`, { method: "DELETE" });
      setItems((current) => (current ?? []).filter((row) => row.project.id !== item.project.id));
    } catch (deleteError) {
      setError(messageOf(deleteError));
    }
  }

  const user = me?.user;
  const hasProjects = (items?.length ?? 0) > 0;

  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-4 sm:px-6">
        <Logo />
        {me === null ? null : user && !user.guest ? (
          <div className="flex min-w-0 items-center gap-3">
            <span className="hidden truncate text-sm text-slate-400 sm:inline">{user.email}</span>
            <Button size="sm" variant="ghost" onClick={() => void handleSignOut()}>
              Sign out
            </Button>
          </div>
        ) : (
          <Button
            size="sm"
            variant="outline"
            onClick={() => setAuth({ open: true, mode: "signIn", thenStart: false })}
          >
            Sign in
          </Button>
        )}
      </header>

      <main className="mx-auto max-w-5xl space-y-16 px-4 pb-20 pt-8 sm:px-6 sm:pt-14">
        {hasProjects ? (
          <section className="space-y-4" aria-labelledby="projects-heading">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h1 id="projects-heading" className="text-2xl font-semibold tracking-tight">
                Pick up where you left off
              </h1>
              {user?.guest ? (
                <button
                  type="button"
                  className="text-left text-sm text-sky-300 underline underline-offset-4 hover:text-sky-200 pointer-coarse:py-3"
                  onClick={() => setAuth({ open: true, mode: "signUp", thenStart: false })}
                >
                  Create a free account to keep these for good
                </button>
              ) : me?.persistence === "local" && user ? (
                <p className="text-sm text-slate-400">Saved on this computer</p>
              ) : null}
            </div>
            <ul className="divide-y divide-slate-800 overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
              {(items ?? []).map((item) => (
                <ProjectRow key={item.project.id} item={item} onDelete={() => setDeleting(item)} />
              ))}
            </ul>
          </section>
        ) : null}

        <section className="max-w-3xl space-y-7">
          {hasProjects ? (
            <h2 className="text-xl font-semibold">Start something new</h2>
          ) : (
            <div className="space-y-4">
              <h1 className="text-balance text-4xl font-semibold tracking-tight sm:text-5xl">
                Turn something you&apos;re curious about into real research.
              </h1>
              <p className="max-w-2xl text-pretty text-lg leading-relaxed text-slate-300">
                A friendly coach walks you from &ldquo;I wonder&rdquo; to a research question of
                your own, backed by real studies. No experience needed.
              </p>
            </div>
          )}

          <form className="space-y-5" onSubmit={(event) => void handleStart(event)}>
            <div className="space-y-2">
              <label htmlFor="topic" className="block font-medium">
                What are you curious about?
              </label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  id="topic"
                  value={topic}
                  onChange={(event) => setTopic(event.target.value)}
                  placeholder="Anything at all, like sleep, sharks, or music"
                  className="h-12 text-base md:text-base"
                  maxLength={300}
                  autoComplete="off"
                />
                <Button type="submit" size="lg" className="h-12" disabled={starting || me === null}>
                  {starting ? (
                    <Working>Starting</Working>
                  ) : (
                    <>
                      Start exploring <ArrowRight aria-hidden />
                    </>
                  )}
                </Button>
              </div>
            </div>
            <div className="space-y-2">
              <p className="text-sm text-slate-400">Need an idea? Try one of these:</p>
              <div className="flex flex-wrap gap-2">
                {EXAMPLES.map((example) => (
                  <Chip
                    key={example}
                    selected={topic === example}
                    onClick={() => setTopic(example)}
                  >
                    {example}
                  </Chip>
                ))}
              </div>
            </div>
            <fieldset className="space-y-2">
              <legend className="text-sm text-slate-400">
                How much do you know about it already?
              </legend>
              <div className="flex flex-wrap gap-2 pt-2">
                {(Object.entries(EXPERIENCE_LEVEL_LABELS) as [ExperienceLevel, string][]).map(
                  ([value, label]) => (
                    <Chip key={value} selected={level === value} onClick={() => setLevel(value)}>
                      {label}
                    </Chip>
                  ),
                )}
              </div>
            </fieldset>
            {error ? <ErrorNote>{error}</ErrorNote> : null}
            {me && !user && me.guestsAllowed ? (
              <p className="text-sm text-slate-400">
                Free, and you don&apos;t need an account to start.
              </p>
            ) : null}
          </form>
        </section>

        <section
          aria-labelledby="how-heading"
          className="space-y-5 border-t border-slate-800 pt-10"
        >
          <h2 id="how-heading" className="text-xl font-semibold">
            How it works
          </h2>
          <ol className="grid gap-6 sm:grid-cols-3">
            {HOW_IT_WORKS.map((part, index) => (
              <li key={part.title} className="space-y-1.5">
                <p className="font-medium">
                  <span className="mr-2 text-sky-300">{index + 1}.</span>
                  {part.title}
                </p>
                <p className="text-pretty text-sm leading-relaxed text-slate-400">{part.body}</p>
              </li>
            ))}
          </ol>
          <p className="max-w-prose text-sm text-slate-400">
            The coach teaches and gives feedback, but the ideas and the words stay yours. It
            won&apos;t write your paper.
          </p>
          <Button asChild variant="outline">
            <Link href="/example">See a 2-minute example</Link>
          </Button>
        </section>

        <section aria-labelledby="why-heading" className="space-y-5 border-t border-slate-800 pt-10">
          <h2 id="why-heading" className="text-xl font-semibold">
            Why not just ask a chatbot?
          </h2>
          <ul className="divide-y divide-slate-800 rounded-xl border border-slate-800">
            {VERSUS_CHATBOT.map((row) => (
              <li key={row.us} className="grid gap-x-6 gap-y-2 p-4 sm:grid-cols-2">
                <p className="text-pretty text-sm leading-relaxed text-slate-400">
                  <span className="block font-medium">A chatbot</span>
                  {row.them}
                </p>
                <p className="text-pretty text-sm leading-relaxed">
                  <span className="block font-medium text-sky-300">Research Coach</span>
                  {row.us}
                </p>
              </li>
            ))}
          </ul>
          <p className="max-w-prose text-pretty text-sm leading-relaxed text-slate-400">
            Teachers: the finished plan lists every paper, what the student doubted about it, and a note
            that AI was used, so you can ask about any line. It isn&apos;t proof that no other AI
            helped. There are no class accounts yet.
          </p>
        </section>
      </main>

      <footer className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 border-t border-slate-800 px-4 py-6 text-sm text-slate-400 sm:px-6">
        <span>Beta. The AI can make mistakes, so check what matters.</span>
        <Link href="/privacy" className="underline underline-offset-4 hover:text-slate-200 pointer-coarse:py-3">
          Privacy and AI
        </Link>
        {me?.feedbackUrl ? (
          <a
            href={me.feedbackUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sky-300 underline underline-offset-4 hover:text-sky-200"
          >
            Give feedback
          </a>
        ) : null}
      </footer>

      <AuthModal
        open={auth.open}
        defaultMode={auth.mode}
        onOpenChange={(open) => setAuth((current) => ({ ...current, open }))}
        onAuthed={handleAuthed}
      />
      <Dialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete this project?</DialogTitle>
            <DialogDescription>
              &ldquo;{deleting?.project.name}&rdquo;, its chat, and its saved papers will be gone
              for good.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:space-x-0">
            <Button variant="outline" onClick={() => setDeleting(null)}>
              Keep it
            </Button>
            <Button variant="destructive" onClick={() => deleting && void handleDelete(deleting)}>
              Delete project
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ProjectRow({ item, onDelete }: { item: Item; onDelete: () => void }) {
  const { project, steps } = item;
  const done = steps.filter((step) => step.done).length;
  const next = steps.find((step) => step.id === currentStep(steps));
  return (
    <li className="flex items-center gap-2 pr-2 transition-colors hover:bg-slate-800/40">
      <Link
        href={`/projects/${project.id}`}
        className="min-w-0 flex-1 space-y-2 px-4 py-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <span className="block truncate font-medium">{project.name}</span>
        <span className="flex items-center gap-3 text-sm text-slate-400">
          <span
            className="h-1.5 w-24 shrink-0 overflow-hidden rounded-full bg-slate-800"
            aria-hidden
          >
            <span
              className="block h-full rounded-full bg-sky-400"
              style={{ width: `${(done / steps.length) * 100}%` }}
            />
          </span>
          <span className="truncate">
            {done === steps.length ? "All done" : `Next: ${next?.title ?? ""}`}
          </span>
        </span>
      </Link>
      <Button variant="ghost" size="icon" aria-label={`Delete ${project.name}`} onClick={onDelete}>
        <Trash2 className="text-slate-400" aria-hidden />
      </Button>
    </li>
  );
}
