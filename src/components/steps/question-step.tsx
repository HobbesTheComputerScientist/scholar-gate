"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { QuestionReview } from "@/lib/ai/study-aids";
import { api, messageOf } from "@/lib/client/api";
import { dropDrafts, useDraft } from "@/lib/client/use-draft";
import { SYNTHESIS_TARGET, answerFor, findDiscussion } from "@/lib/discussions";
import { cn } from "@/lib/utils";
import { AiNote, Chip, ErrorNote, FieldLabel, StepIntro, Working } from "@/src/components/ui-bits";
import { useWorkspace } from "@/src/components/workspace-context";

const VERDICTS: Record<QuestionReview["tests"][number]["verdict"], string> = {
  good: "text-emerald-300",
  almost: "text-amber-200",
  "needs work": "text-orange-300",
};

const GAP_FRAME = "The papers I found show ___, but they don't tell us ___.";

export function QuestionStep() {
  const { project, decisions, reload, goTo, ask, coachBusy } = useWorkspace();
  const { state } = project;
  // Their own words from comparing papers: the natural start of a gap.
  const missing = answerFor(findDiscussion(state, "synthesis", SYNTHESIS_TARGET), "gap");
  const [question, setQuestion] = useDraft(`question-${project.id}`, state.chosenQuestion ?? "");
  const [gap, setGap] = useDraft(`gap-${project.id}`, state.noveltyClaim ?? "");
  const [why, setWhy] = useDraft(`why-${project.id}`, decisions.at(-1)?.rationale ?? "");
  const [review, setReview] = useState<{ of: string; review: QuestionReview } | null>(null);
  const [busy, setBusy] = useState<"review" | "save" | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Take suggestions the student accepted from the coach.
  const [seen, setSeen] = useState({ q: state.chosenQuestion, g: state.noveltyClaim });
  if (seen.q !== state.chosenQuestion || seen.g !== state.noveltyClaim) {
    setSeen({ q: state.chosenQuestion, g: state.noveltyClaim });
    if (seen.q !== state.chosenQuestion) setQuestion(state.chosenQuestion ?? "");
    if (seen.g !== state.noveltyClaim) setGap(state.noveltyClaim ?? "");
  }

  async function getReview() {
    setBusy("review");
    setError(null);
    try {
      const body = await api<{ review: QuestionReview }>(
        `/api/projects/${project.id}/question-review`,
        { body: { question } },
      );
      setReview({ of: question, review: body.review });
    } catch (reviewError) {
      setError(messageOf(reviewError));
    } finally {
      setBusy(null);
    }
  }

  async function lockIn() {
    setBusy("save");
    setError(null);
    try {
      await api(`/api/projects/${project.id}/question`, { body: { question, gap, why } });
      dropDrafts(`question-${project.id}`, `gap-${project.id}`, `why-${project.id}`);
      await reload();
      goTo("plan");
    } catch (saveError) {
      setError(messageOf(saveError));
      setBusy(null);
    }
  }

  const blanks = [question, gap, why].some((text) => text.includes("___"));
  const need = blanks
    ? "Replace each ___ with your own words."
    : question.trim().length < 20
      ? "Write your question as a full sentence."
      : gap.trim().length < 20
        ? "Say what's still unknown."
        : why.trim().length < 10
          ? "Say why you picked it."
          : null;

  return (
    <div className="space-y-9">
      <StepIntro title="Choose your question">
        Now that you&apos;ve seen what others found, pick the question you want to be yours and make it
        as clear as you can.
      </StepIntro>

      <section className="space-y-3">
        <FieldLabel
          htmlFor="question"
          label="Your research question"
          help="Start from one of your ideas, then reword it until it's exactly what you mean."
        />
        <div className="flex flex-wrap gap-2">
          {state.candidateQuestions.map((idea) => (
            <Chip key={idea.id} selected={question === idea.text} onClick={() => setQuestion(idea.text)}>
              {idea.text}
            </Chip>
          ))}
        </div>
        <Textarea
          id="question"
          rows={3}
          value={question}
          maxLength={600}
          onChange={(event) => setQuestion(event.target.value)}
        />
        <Button
          variant="outline"
          size="sm"
          disabled={busy !== null || question.trim().length < 10}
          onClick={() => void getReview()}
        >
          {busy === "review" ? <Working>Thinking it over</Working> : "Check my question"}
        </Button>
        {review ? (
          <div className="space-y-4 rounded-xl bg-slate-900 p-5">
            {review.of !== question ? (
              <p className="text-sm text-slate-400">
                You&apos;ve changed your question since this feedback. Check it again when you&apos;re ready.
              </p>
            ) : null}
            <dl className="space-y-3">
              {review.review.tests.map((test) => (
                <div key={test.name} className="space-y-0.5">
                  <dt className="font-medium">
                    {test.name}{" "}
                    <span className={cn("text-sm font-normal", VERDICTS[test.verdict])}>
                      {test.verdict}
                    </span>
                  </dt>
                  <dd className="text-pretty text-sm leading-relaxed text-slate-300">{test.comment}</dd>
                </div>
              ))}
            </dl>
            <p className="border-t border-slate-800 pt-3 text-sm leading-relaxed">
              <span className="font-medium text-sky-300">Think about: </span>
              {review.review.nextStep}
            </p>
            <AiNote>
              This feedback is from an AI that hasn&apos;t read every study, so it can be wrong. You decide.
            </AiNote>
          </div>
        ) : null}
      </section>

      <section className="space-y-3">
        <FieldLabel
          htmlFor="gap"
          label="What's still unknown?"
          help="Researchers call this the gap: something your papers don't fully answer."
        />
        {gap.trim() ? null : (
          <div className="flex flex-wrap gap-2">
            {missing ? (
              <Chip onClick={() => setGap(missing)}>Start from what I wrote when I compared papers</Chip>
            ) : null}
            <Chip onClick={() => setGap(GAP_FRAME)}>{GAP_FRAME}</Chip>
            <Chip
              disabled={coachBusy}
              onClick={() => ask("Can you help me spot what my saved papers leave unanswered? Ask me questions instead of telling me.")}
            >
              Help me find it
            </Chip>
          </div>
        )}
        <Textarea
          id="gap"
          rows={3}
          value={gap}
          maxLength={2000}
          onChange={(event) => setGap(event.target.value)}
        />
      </section>

      <section className="space-y-3">
        <FieldLabel
          htmlFor="why"
          label="Why did you pick this one?"
          help="Why it matters to you or to someone else, and why you can do it."
        />
        <Textarea
          id="why"
          rows={3}
          value={why}
          maxLength={2000}
          onChange={(event) => setWhy(event.target.value)}
        />
      </section>

      {error ? <ErrorNote>{error}</ErrorNote> : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button disabled={busy !== null || need !== null} onClick={() => void lockIn()}>
          {busy === "save" ? <Working>Saving</Working> : "This is my question"}
        </Button>
        {need ? <p className="text-sm text-slate-400">{need}</p> : null}
      </div>
    </div>
  );
}
