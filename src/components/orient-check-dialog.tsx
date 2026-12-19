"use client";

import { FormEvent, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import type { OrientCheck } from "@/lib/db/types";
import {
  ANSWER_LENGTH_GUIDE,
  MAX_ANSWER_CHARS,
  ORIENT_CHECK_PASS_SCORE,
  isBlankAnswer,
} from "@/lib/orient/check";
import { cn } from "@/lib/utils";

type QuestionResult = {
  questionId: string;
  passed: boolean;
  reason: string;
  score?: number;
};

type Stage =
  | { kind: "intro" }
  | {
      kind: "answering";
      check: OrientCheck;
      /** Feedback from the last attempt, when revising. */
      results?: QuestionResult[];
    }
  | { kind: "result"; check: OrientCheck; results: QuestionResult[] };

export type OrientCheckDialogProps = {
  projectId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called after a passing submission so the workspace reloads the Brain. */
  onPassed: () => void;
};

export function OrientCheckDialog({
  projectId,
  open,
  onOpenChange,
  onPassed,
}: OrientCheckDialogProps) {
  const [stage, setStage] = useState<Stage>({ kind: "intro" });
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handleOpenChange(next: boolean) {
    if (busy) return;
    if (!next) {
      setStage({ kind: "intro" });
      setAnswers({});
      setError(null);
    }
    onOpenChange(next);
  }

  async function post(body: Record<string, unknown>) {
    const response = await fetch(`/api/projects/${projectId}/orient-check`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = (await response.json()) as {
      check?: OrientCheck;
      perQuestion?: QuestionResult[];
      error?: string;
    };
    if (!response.ok || !json.check) {
      throw new Error(json.error ?? "Comprehension check failed.");
    }
    return json as { check: OrientCheck; perQuestion?: QuestionResult[] };
  }

  async function start() {
    setBusy(true);
    setError(null);
    try {
      const { check } = await post({ action: "start" });
      // Each attempt gets fresh questions, so start with empty answers.
      setAnswers({});
      setStage({ kind: "answering", check });
    } catch (startError) {
      setError(
        startError instanceof Error ? startError.message : "Could not start.",
      );
    } finally {
      setBusy(false);
    }
  }

  const unanswered =
    stage.kind === "answering"
      ? stage.check.questions.filter((q) => isBlankAnswer(answers[q.id] ?? ""))
          .length
      : 0;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (stage.kind !== "answering") return;
    setBusy(true);
    setError(null);
    try {
      const { check, perQuestion } = await post({
        action: "submit",
        checkId: stage.check.id,
        answers: stage.check.questions.map((question) => ({
          questionId: question.id,
          answer: answers[question.id] ?? "",
        })),
      });
      setStage({ kind: "result", check, results: perQuestion ?? [] });
      if (check.passed) {
        onPassed();
      }
    } catch (submitError) {
      setError(
        submitError instanceof Error ? submitError.message : "Could not submit.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Orient comprehension check</DialogTitle>
          <DialogDescription>
            Show you understand the subject behind your topic. You need{" "}
            {ORIENT_CHECK_PASS_SCORE}% to enter Phase 2.
          </DialogDescription>
        </DialogHeader>

        {stage.kind === "intro" ? (
          <div className="space-y-3 text-sm">
            <p>
              You&apos;ll get four questions: three about the subject matter of
              your topic (core concepts, how they work, and how they compare),
              written for your experience level and what the coach has taught
              you, plus one about how you would study your own question.
            </p>
            <p>
              Aim for {ANSWER_LENGTH_GUIDE} per question, in your own words.
              There is no minimum length: you&apos;re graded on understanding,
              and you&apos;ll get feedback on what to review.
            </p>
            <p className="text-muted-foreground">
              If you don&apos;t pass, you can revise your answers or get new
              questions, as many times as you need.
            </p>
          </div>
        ) : null}

        {stage.kind === "answering" ? (
          <form id="orient-check-form" className="space-y-5" onSubmit={submit}>
            {stage.check.questions.map((question, index) => {
              const value = answers[question.id] ?? "";
              const last = stage.results?.find(
                (row) => row.questionId === question.id,
              );
              return (
                <div key={question.id} className="space-y-1.5">
                  <label
                    htmlFor={`oc-${question.id}`}
                    className="block text-sm font-medium"
                  >
                    {index + 1}. {question.prompt}
                  </label>
                  {question.hint ? (
                    <p className="text-xs text-muted-foreground">
                      Hint: {question.hint}
                    </p>
                  ) : null}
                  {last ? (
                    <p
                      id={`oc-${question.id}-feedback`}
                      className={cn(
                        "rounded-md border px-2.5 py-1.5 text-xs leading-relaxed",
                        last.passed
                          ? "border-primary/30 bg-primary/5"
                          : "border-destructive/40 bg-destructive/10",
                      )}
                    >
                      <span className="font-medium">
                        Last attempt
                        {typeof last.score === "number" ? ` · ${last.score}%` : ""}:
                      </span>{" "}
                      {last.reason}
                    </p>
                  ) : null}
                  <Textarea
                    id={`oc-${question.id}`}
                    rows={4}
                    maxLength={MAX_ANSWER_CHARS}
                    placeholder={`Aim for ${ANSWER_LENGTH_GUIDE}, in your own words.`}
                    aria-describedby={
                      last ? `oc-${question.id}-feedback` : undefined
                    }
                    value={value}
                    disabled={busy}
                    onChange={(event) =>
                      setAnswers((current) => ({
                        ...current,
                        [question.id]: event.target.value,
                      }))
                    }
                  />
                </div>
              );
            })}
          </form>
        ) : null}

        {stage.kind === "result" ? (
          <div className="space-y-4 text-sm">
            <div
              className={cn(
                "rounded-md border px-3 py-2",
                stage.check.passed
                  ? "border-primary/30 bg-primary/5"
                  : "border-destructive/30 bg-destructive/5",
              )}
            >
              <p className="font-medium">
                {stage.check.passed ? "Passed" : "Not yet"} · score{" "}
                {stage.check.score}%
              </p>
              <p className="text-xs text-muted-foreground">
                {stage.check.passed
                  ? "Phase 2 is unlocked once your other exit criteria are met."
                  : `You need ${ORIENT_CHECK_PASS_SCORE}%. Revise the answers marked below, or get new questions.`}
              </p>
            </div>
            <ul className="space-y-2">
              {stage.check.questions.map((question, index) => {
                const result = stage.results.find(
                  (row) => row.questionId === question.id,
                );
                return (
                  <li key={question.id} className="flex gap-2 text-xs leading-relaxed">
                    <span
                      className={cn(
                        "mt-0.5 size-3.5 shrink-0 rounded-sm border",
                        result?.passed
                          ? "border-primary bg-primary"
                          : "border-destructive",
                      )}
                      aria-hidden
                    />
                    <span>
                      <span className="font-medium">
                        Q{index + 1}
                        {typeof result?.score === "number"
                          ? ` · ${result.score}%`
                          : ""}
                        .
                      </span>{" "}
                      {result?.reason ?? "Not graded."}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}

        {error ? <p className="text-sm text-destructive">{error}</p> : null}

        <DialogFooter>
          {stage.kind === "intro" ? (
            <Button type="button" disabled={busy} onClick={() => void start()}>
              {busy ? "Writing your questions…" : "Start check"}
            </Button>
          ) : null}
          {stage.kind === "answering" ? (
            <>
              {unanswered > 0 ? (
                <p className="self-center text-xs text-muted-foreground">
                  {unanswered === 1
                    ? "1 question left to answer"
                    : `${unanswered} questions left to answer`}
                </p>
              ) : null}
              <Button
                type="submit"
                form="orient-check-form"
                disabled={busy || unanswered > 0}
              >
                {busy ? "Grading your answers…" : "Submit answers"}
              </Button>
            </>
          ) : null}
          {stage.kind === "result" ? (
            stage.check.passed ? (
              <Button type="button" onClick={() => handleOpenChange(false)}>
                Done
              </Button>
            ) : (
              <>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void start()}
                >
                  {busy ? "Preparing…" : "New questions"}
                </Button>
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    setStage({
                      kind: "answering",
                      check: stage.check,
                      results: stage.results,
                    })
                  }
                >
                  Revise answers
                </Button>
              </>
            )
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
