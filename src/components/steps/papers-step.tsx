"use client";

import { Check, ExternalLink, Trash2 } from "lucide-react";
import { FormEvent, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { PaperExplanation } from "@/lib/ai/study-aids";
import { api, messageOf } from "@/lib/client/api";
import type { Paper, PaperStance } from "@/lib/db/types";
import { toSearchWords } from "@/lib/papers/search-words";
import {
  DEFAULT_STANCE_FOR_MODE,
  type PaperHit,
  type PaperSearchMode,
} from "@/lib/papers/openalex";
import { PAPERS_NEEDED } from "@/lib/phases/gates";
import { Chip, ErrorNote, FieldLabel, StepIntro, Working } from "@/src/components/ui-bits";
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
  const [query, setQuery] = useState(() => toSearchWords(project.state.interest));
  const [mode, setMode] = useState<PaperSearchMode>("general");
  const [hits, setHits] = useState<PaperHit[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const started = useRef(false);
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

  // Start with results for their topic instead of an empty page.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      await search(query, mode);
    })();
  });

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

  const enough = papers.length >= PAPERS_NEEDED;

  return (
    <div className="space-y-8">
      <StepIntro title="Find real studies">
        Save at least three papers that help with your questions. You don&apos;t have to read every
        word: tap &ldquo;Explain simply&rdquo; to see what each one is about.
      </StepIntro>

      <SavedPapers papers={papers} enough={enough} />

      <section className="space-y-4">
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
                topic={project.state.interest}
                saved={papers.some((paper) => paper.externalId === hit.externalId)}
                saving={savingId === hit.externalId}
                onSave={() => void savePaper(hit)}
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
  topic,
  saved,
  saving,
  onSave,
}: {
  hit: PaperHit;
  topic: string;
  saved: boolean;
  saving: boolean;
  onSave: () => void;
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
        body: { title: hit.title, abstract: hit.abstract?.slice(0, 12000), topic },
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
          <summary className="cursor-pointer list-none">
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
        <Button size="sm" variant={saved ? "ghost" : "default"} disabled={saved || saving} onClick={onSave}>
          {saved ? (
            <>
              <Check aria-hidden /> Saved
            </>
          ) : saving ? (
            <Working>Saving</Working>
          ) : (
            "Save"
          )}
        </Button>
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
      <p className="text-xs text-slate-400">
        Written by AI from the paper&apos;s summary. Check the paper before you rely on it.
      </p>
    </div>
  );
}

function SavedPapers({ papers, enough }: { papers: Paper[]; enough: boolean }) {
  const { reload, goTo } = useWorkspace();
  const [error, setError] = useState<string | null>(null);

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
    <section className="space-y-3" aria-labelledby="saved-heading">
      <h3 id="saved-heading" className="font-medium">
        Your papers{" "}
        <span className="font-normal text-slate-400">
          {enough ? `${papers.length} saved` : `${papers.length} of ${PAPERS_NEEDED}`}
        </span>
      </h3>
      {error ? <ErrorNote>{error}</ErrorNote> : null}
      {papers.length === 0 ? (
        <p className="text-sm text-slate-400">Papers you save will show up here.</p>
      ) : (
        <ul className="divide-y divide-slate-800 rounded-xl border border-slate-800 bg-slate-900">
          {papers.map((paper) => {
            const link = paper.openAccessUrl ?? paper.url;
            return (
              <li key={paper.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
                <div className="min-w-48 flex-1">
                  {link ? (
                    <a
                      href={link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-pretty text-sm font-medium leading-snug hover:underline"
                    >
                      {paper.title}
                    </a>
                  ) : (
                    <p className="text-sm font-medium leading-snug">{paper.title}</p>
                  )}
                  <p className="text-sm text-slate-400">{byline(paper)}</p>
                </div>
                <div className="flex items-center gap-1">
                  <select
                    aria-label={`How does ${paper.title} relate to your idea?`}
                    value={paper.stance}
                    className="h-9 rounded-md border border-input bg-background px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    onChange={(event) =>
                      void run(() =>
                        api(`/api/papers/${paper.id}`, {
                          method: "PATCH",
                          body: { stance: event.target.value },
                        }),
                      )
                    }
                  >
                    {Object.entries(STANCES).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove ${paper.title}`}
                    onClick={() => void run(() => api(`/api/papers/${paper.id}`, { method: "DELETE" }))}
                  >
                    <Trash2 className="text-slate-400" aria-hidden />
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {enough ? <Button onClick={() => goTo("question")}>Next: choose your question</Button> : null}
    </section>
  );
}
