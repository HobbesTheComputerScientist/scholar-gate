"use client";

import { Check, ExternalLink, Trash2 } from "lucide-react";
import Link from "next/link";
import { FormEvent, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { PaperExplanation, SearchPlan } from "@/lib/ai/study-aids";
import { api, messageOf } from "@/lib/client/api";
import type { Paper, PaperStance } from "@/lib/db/types";
import {
  LENSES,
  SYNTHESIS_TARGET,
  answerFor,
  discussedPapers,
  findDiscussion,
  isDiscussed,
} from "@/lib/discussions";
import {
  DEFAULT_STANCE_FOR_MODE,
  type PaperHit,
  type PaperSearchMode,
} from "@/lib/papers/openalex";
import { PAPERS_NEEDED, canSynthesize } from "@/lib/phases/gates";
import { DiscussionThread } from "@/src/components/discussion";
import { Chip, ConfirmBox, ErrorNote, FieldLabel, StepIntro, Working } from "@/src/components/ui-bits";
import { useWorkspace } from "@/src/components/workspace-context";

const MODES: { id: PaperSearchMode; label: string }[] = [
  { id: "general", label: "Best match" },
  { id: "foundational", label: "Most cited" },
  { id: "conflicting", label: "Debates and doubts" },
];

const STANCES: Record<PaperStance, string> = {
  neutral: "Not sure yet",
  supporting: "Supports my idea",
  conflicting: "Disagrees with it",
  foundational: "Good background",
};

export function PapersStep() {
  const { project, papers, reload } = useWorkspace();
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<PaperSearchMode>("general");
  const [hits, setHits] = useState<PaperHit[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const saved = useRef<HTMLElement>(null);
  const results = useRef<HTMLElement>(null);
  const latest = useRef(0);

  async function search(words: string, nextMode: PaperSearchMode) {
    if (words.trim().length < 2) return;
    const ticket = ++latest.current;
    setSearching(true);
    setError(null);
    try {
      const { results } = await api<{ results: PaperHit[] }>(
        `/api/papers/search?${new URLSearchParams({ query: words, mode: nextMode })}`,
      );
      if (ticket === latest.current) setHits(results);
    } catch (searchError) {
      if (ticket === latest.current) setError(messageOf(searchError));
    } finally {
      if (ticket === latest.current) setSearching(false);
    }
  }

  function discuss(externalId: string) {
    setOpenId(externalId);
    // Wait for a paper that was just saved to appear in the list.
    requestAnimationFrame(() => saved.current?.scrollIntoView({ block: "start" }));
  }

  async function savePaper(hit: PaperHit) {
    setSavingId(hit.externalId);
    setError(null);
    try {
      await api("/api/papers", {
        body: { projectId: project.id, ...hit, stance: DEFAULT_STANCE_FOR_MODE[mode] },
      });
      await reload();
    } catch (saveError) {
      setError(messageOf(saveError));
    } finally {
      setSavingId(null);
    }
  }

  return (
    <div className="space-y-8">
      <StepIntro title="Find real studies">
        Find five papers that help with your questions, talk each one over with your coach, then
        compare them. You don&apos;t have to read every word: start with the summary, or tap
        &ldquo;Explain simply&rdquo;.
      </StepIntro>
      {discussedPapers(project.state, papers).length === 0 ? (
        <p className="text-sm text-slate-300">
          Never questioned a study before?{" "}
          <Link
            href={`/example?project=${project.id}`}
            className="text-sky-300 underline underline-offset-4 hover:text-sky-200 pointer-coarse:py-3"
          >
            See a 2-minute example
          </Link>
        </p>
      ) : null}

      <SavedPapers ref={saved} openId={openId} onOpen={setOpenId} />

      <SearchPlanner
        onSearch={(words) => {
          setQuery(words);
          setMode("general");
          void search(words, "general").then(() =>
            requestAnimationFrame(() => results.current?.scrollIntoView({ block: "start" })),
          );
        }}
      />

      <section ref={results} className="scroll-mt-6 space-y-4 border-t border-slate-800 pt-8">
        <form
          className="space-y-3"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            void search(query, mode);
          }}
        >
          <FieldLabel
            htmlFor="paper-search"
            label="Search for papers"
            help="Two to four key words work better than a full sentence."
          />
          <div className="flex gap-2">
            <Input
              id="paper-search"
              type="search"
              value={query}
              maxLength={300}
              onChange={(event) => setQuery(event.target.value)}
            />
            <Button type="submit" disabled={searching || query.trim().length < 2}>
              Search
            </Button>
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Kind of result">
            {MODES.map((row) => (
              <Chip
                key={row.id}
                selected={mode === row.id}
                onClick={() => {
                  setMode(row.id);
                  void search(query, row.id);
                }}
              >
                {row.label}
              </Chip>
            ))}
          </div>
        </form>

        {error ? <ErrorNote>{error}</ErrorNote> : null}
        {searching ? <Working>Searching</Working> : null}
        {!searching && hits?.length === 0 ? (
          <p className="text-slate-300">
            No papers matched. Try fewer words, or a more common word for the same thing.
          </p>
        ) : null}
        {hits && hits.length > 0 ? (
          <ul className={`divide-y divide-slate-800 ${searching ? "opacity-50" : ""}`}>
            {hits.map((hit) => (
              <PaperResult
                key={hit.externalId}
                hit={hit}
                saved={papers.some((paper) => paper.externalId === hit.externalId)}
                saving={savingId === hit.externalId}
                onSave={() => void savePaper(hit)}
                onDiscuss={() => discuss(hit.externalId)}
              />
            ))}
          </ul>
        ) : null}
      </section>
    </div>
  );
}

function byline(paper: Pick<PaperHit, "authors" | "year">) {
  const authors =
    paper.authors.slice(0, 2).join(", ") + (paper.authors.length > 2 ? " and others" : "");
  return [authors, paper.year].filter(Boolean).join(", ");
}

function PaperResult({
  hit,
  saved,
  saving,
  onSave,
  onDiscuss,
}: {
  hit: PaperHit;
  saved: boolean;
  saving: boolean;
  onSave: () => void;
  onDiscuss: () => void;
}) {
  const [explanation, setExplanation] = useState<PaperExplanation | null>(null);
  const [explaining, setExplaining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const link = hit.openAccessUrl ?? hit.url;
  const canExplain = (hit.abstract?.length ?? 0) >= 40;

  async function explain() {
    setExplaining(true);
    setError(null);
    try {
      const body = await api<{ explanation: PaperExplanation }>("/api/papers/explain", {
        body: { title: hit.title, abstract: hit.abstract?.slice(0, 12000) },
      });
      setExplanation(body.explanation);
    } catch (explainError) {
      setError(messageOf(explainError));
    } finally {
      setExplaining(false);
    }
  }

  return (
    <li className="space-y-3 py-5 first:pt-2">
      <div className="space-y-1">
        <h3 className="text-pretty font-medium leading-snug">{hit.title}</h3>
        <p className="text-sm text-slate-400">
          {byline(hit)}
          {hit.citationCount ? ` · cited ${hit.citationCount.toLocaleString("en-US")} times` : ""}
          {hit.openAccessUrl ? <span className="text-emerald-300"> · free to read</span> : null}
        </p>
      </div>

      {explanation ? (
        <Explanation explanation={explanation} />
      ) : hit.abstract ? (
        <details className="group text-sm leading-relaxed text-slate-300">
          <summary className="cursor-pointer list-none pointer-coarse:pb-2">
            <span className="line-clamp-2 group-open:hidden">{hit.abstract}</span>
            <span className="text-sky-300 group-open:hidden">Read the full summary</span>
            <span className="hidden text-sky-300 group-open:inline">Hide</span>
          </summary>
          <p className="mt-1">{hit.abstract}</p>
        </details>
      ) : (
        <p className="text-sm text-slate-400">No summary available. Open the paper to see more.</p>
      )}
      {error ? <ErrorNote>{error}</ErrorNote> : null}

      <div className="flex flex-wrap gap-2">
        {saved ? (
          <Button size="sm" onClick={onDiscuss}>
            <Check aria-hidden /> Saved. Discuss it
          </Button>
        ) : (
          <Button size="sm" disabled={saving} onClick={onSave}>
            {saving ? <Working>Saving</Working> : "Save"}
          </Button>
        )}
        {canExplain && !explanation ? (
          <Button size="sm" variant="outline" disabled={explaining} onClick={() => void explain()}>
            {explaining ? <Working>Reading it</Working> : "Explain simply"}
          </Button>
        ) : null}
        {link ? (
          <Button size="sm" variant="ghost" asChild>
            <a href={link} target="_blank" rel="noopener noreferrer">
              Open paper <ExternalLink aria-hidden />
            </a>
          </Button>
        ) : null}
      </div>
    </li>
  );
}

function Explanation({ explanation }: { explanation: PaperExplanation }) {
  return (
    <div className="space-y-3 rounded-xl bg-slate-900 p-4 text-sm leading-relaxed">
      <p className="text-base">{explanation.inShort}</p>
      <p>
        <span className="font-medium text-sky-300">What they did: </span>
        {explanation.whatTheyDid}
      </p>
      <p>
        <span className="font-medium text-sky-300">What they found: </span>
        {explanation.whatTheyFound}
      </p>
      {explanation.words.length > 0 ? (
        <dl className="space-y-1 text-slate-300">
          {explanation.words.map((word) => (
            <div key={word.term}>
              <dt className="inline font-medium text-slate-100">{word.term}: </dt>
              <dd className="inline">{word.meaning}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {explanation.lookFor.includes("?") ? (
        <p>
          <span className="font-medium text-amber-200">Look for this in the paper: </span>
          {explanation.lookFor}
        </p>
      ) : null}
      <p className="text-xs text-slate-400">
        Written by AI from the paper&apos;s summary. Check the paper before you rely on it,
        and use your own words when you discuss it.
      </p>
    </div>
  );
}

/** The student proposes search words; the coach builds on them. */
function SearchPlanner({ onSearch }: { onSearch: (words: string) => void }) {
  const { project } = useWorkspace();
  const ideas = project.state.candidateQuestions.filter((idea) => idea.text.trim());
  const [question, setQuestion] = useState(ideas[0]?.text ?? project.state.interest);
  const [words, setWords] = useState("");
  const [plan, setPlan] = useState<SearchPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || words.trim().length < 2) return;
    setBusy(true);
    setError(null);
    try {
      const body = await api<{ plan: SearchPlan }>(`/api/projects/${project.id}/search-plan`, {
        body: { question: question.slice(0, 600), words },
      });
      setPlan(body.plan);
    } catch (planError) {
      setError(messageOf(planError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4" aria-labelledby="planner-heading">
      <h3 id="planner-heading" className="text-lg font-semibold">
        Plan your search with your coach
      </h3>
      {ideas.length > 1 ? (
        <div className="space-y-2">
          <p className="text-sm text-slate-300">Which question do you want evidence on?</p>
          <div className="flex flex-wrap gap-2">
            {ideas.map((idea) => (
              <Chip key={idea.id} selected={question === idea.text} onClick={() => setQuestion(idea.text)}>
                {idea.text}
              </Chip>
            ))}
          </div>
        </div>
      ) : null}
      <form className="space-y-3" onSubmit={(event) => void submit(event)}>
        <FieldLabel
          htmlFor="planner-words"
          label="What words would you search for?"
          help="Take a guess. Your coach will help you find the words researchers use."
        />
        <div className="flex gap-2">
          <Input
            id="planner-words"
            value={words}
            maxLength={200}
            autoComplete="off"
            onChange={(event) => setWords(event.target.value)}
          />
          <Button type="submit" disabled={busy || words.trim().length < 2}>
            {busy ? <Working>Thinking</Working> : "Plan it"}
          </Button>
        </div>
      </form>
      {error ? <ErrorNote>{error}</ErrorNote> : null}
      {plan ? (
        <div className="space-y-4 rounded-xl bg-slate-900 p-4 sm:p-5">
          <p className="text-pretty text-sm leading-relaxed">
            <span className="font-medium text-sky-300">Coach: </span>
            {plan.feedback}
          </p>
          <ol className="space-y-4">
            {plan.searches.map((row) => (
              <li key={row.words} className="space-y-1.5">
                <Chip onClick={() => onSearch(row.words)}>Search &ldquo;{row.words}&rdquo;</Chip>
                <p className="text-pretty text-sm leading-relaxed text-slate-300">{row.purpose}</p>
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </section>
  );
}

function SavedPapers({
  ref,
  openId,
  onOpen,
}: {
  ref: React.Ref<HTMLElement>;
  openId: string | null;
  onOpen: (externalId: string | null) => void;
}) {
  const { project, papers, steps, reload, goTo } = useWorkspace();
  const [error, setError] = useState<string | null>(null);
  const discussed = discussedPapers(project.state, papers).length;
  const done = steps.find((step) => step.id === "papers")?.done;

  async function run(action: () => Promise<unknown>) {
    setError(null);
    try {
      await action();
      await reload();
    } catch (runError) {
      setError(messageOf(runError));
    }
  }

  return (
    <section ref={ref} className="scroll-mt-6 space-y-3" aria-labelledby="saved-heading">
      <h3 id="saved-heading" className="font-medium">
        Your papers{" "}
        <span className="font-normal text-slate-400">
          {Math.min(papers.length, PAPERS_NEEDED)} of {PAPERS_NEEDED} saved,{" "}
          {Math.min(discussed, PAPERS_NEEDED)} of {PAPERS_NEEDED} discussed
        </span>
      </h3>
      {error ? <ErrorNote>{error}</ErrorNote> : null}
      {papers.length === 0 ? (
        <p className="text-sm text-slate-400">Papers you save will show up here.</p>
      ) : (
        <ul className="divide-y divide-slate-800 rounded-xl border border-slate-800 bg-slate-900">
          {papers.map((paper) => (
            <SavedPaper
              key={paper.id}
              paper={paper}
              open={openId === paper.externalId}
              onToggle={() => onOpen(openId === paper.externalId ? null : paper.externalId)}
              onStance={(stance) =>
                void run(() =>
                  api(`/api/papers/${paper.id}`, { method: "PATCH", body: { stance } }),
                )
              }
              onRemove={() => void run(() => api(`/api/papers/${paper.id}`, { method: "DELETE" }))}
            />
          ))}
        </ul>
      )}
      {canSynthesize(project.state, papers) ? <ComparePapers /> : null}
      {done ? <Button onClick={() => goTo("question")}>Next: choose your question</Button> : null}
    </section>
  );
}

/** Opens once enough papers are discussed: the student puts them side by side. */
function ComparePapers() {
  const { project, papers } = useWorkspace();
  const rows = discussedPapers(project.state, papers);
  return (
    <section className="space-y-3 border-t border-slate-800 pt-6" aria-labelledby="compare-heading">
      <div className="space-y-1">
        <h3 id="compare-heading" className="font-medium">
          Now put your papers side by side
        </h3>
        <p className="text-sm leading-relaxed text-slate-300">
          This is where new questions come from. Look for where your papers agree, where they differ,
          and what none of them answers. Your coach will ask, but the ideas have to be yours.
        </p>
      </div>
      <details className="text-sm" open={!isDiscussed(project.state, "synthesis", SYNTHESIS_TARGET)}>
        <summary className="cursor-pointer py-1 text-sky-300 pointer-coarse:py-3">Your notes on each paper</summary>
        <ul className="mt-2 max-h-80 space-y-3 overflow-y-auto pr-2">
          {rows.map((paper) => {
            const notes = findDiscussion(project.state, "paper", paper.externalId);
            return (
              <li key={paper.id} className="space-y-0.5 leading-relaxed">
                <p className="font-medium">{paper.title}</p>
                {LENSES.paper.slice(0, 2).map((lens) => {
                  const said = answerFor(notes, lens.id);
                  return said ? (
                    <p key={lens.id} className="break-words text-slate-300">
                      <span className="text-slate-400">{lens.label}: </span>
                      {said}
                    </p>
                  ) : null;
                })}
              </li>
            );
          })}
        </ul>
      </details>
      <DiscussionThread
        kind="synthesis"
        targetId={SYNTHESIS_TARGET}
        finished="You compared your papers yourself. Your notes will be in your plan."
      />
    </section>
  );
}

function SavedPaper({
  paper,
  open,
  onToggle,
  onStance,
  onRemove,
}: {
  paper: Paper;
  open: boolean;
  onToggle: () => void;
  onStance: (stance: string) => void;
  onRemove: () => void;
}) {
  const { project } = useWorkspace();
  const [removing, setRemoving] = useState(false);
  const link = paper.openAccessUrl ?? paper.url;
  const discussed = isDiscussed(project.state, "paper", paper.externalId);
  return (
    <li className="space-y-3 px-4 py-4">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          {link ? (
            <a
              href={link}
              target="_blank"
              rel="noopener noreferrer"
              className="text-pretty font-medium leading-snug hover:underline"
            >
              {paper.title}
            </a>
          ) : (
            <p className="font-medium leading-snug">{paper.title}</p>
          )}
          <p className="text-sm text-slate-400">{byline(paper)}</p>
        </div>
        <Button variant="ghost" size="icon" aria-label={`Remove ${paper.title}`} onClick={() => (discussed ? setRemoving(true) : onRemove())}>
          <Trash2 className="text-slate-400" aria-hidden />
        </Button>
      </div>
      {removing ? (
        <ConfirmBox
          question="Remove a paper you discussed?"
          detail="It will no longer count toward your five or show in your plan. If you save the same paper again, your discussion comes back."
          confirm="Remove paper"
          cancel="Keep it"
          onConfirm={() => {
            setRemoving(false);
            onRemove();
          }}
          onCancel={() => setRemoving(false)}
        />
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant={discussed || open ? "outline" : "default"} aria-expanded={open} onClick={onToggle}>
          {discussed ? <Check className="text-emerald-300" aria-hidden /> : null}
          {open ? "Hide discussion" : discussed ? "Discussed" : "Discuss with my coach"}
        </Button>
        <select
          aria-label={`How does ${paper.title} relate to your idea?`}
          value={paper.stance}
          className="h-9 max-w-full rounded-md border pointer-coarse:h-11 pointer-coarse:text-base border-input bg-background px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onChange={(event) => onStance(event.target.value)}
        >
          {Object.entries(STANCES).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>
      {open ? (
        <>
          <details className="text-sm leading-relaxed text-slate-300" open={!discussed}>
            <summary className="cursor-pointer py-1 text-sky-300 pointer-coarse:py-3">The paper&apos;s summary</summary>
            <p className="mt-2 max-h-56 overflow-y-auto pr-2">
              {paper.abstract ??
                "This paper has no summary here. Open the paper and read its first page before you answer."}
            </p>
          </details>
          <DiscussionThread
            kind="paper"
            targetId={paper.externalId}
            finished="Discussion done. Your notes on this paper will be in your plan."
          />
        </>
      ) : null}
    </li>
  );
}
