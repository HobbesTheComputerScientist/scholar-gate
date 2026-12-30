"use client";

import { ArrowLeft, ArrowRight, Check, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { api, messageOf } from "@/lib/client/api";
import type { OrientCheckQuestion } from "@/lib/db/types";
import {
  CHOICE_QUESTIONS,
  MAX_ANSWER_CHARS,
  ORIENT_CHECK_PASS_SCORE,
  QUIZ_LENGTH,
  isBlankAnswer,
} from "@/lib/orient/check";
import { isInterestSpecific } from "@/lib/phases/gates";
import { cn } from "@/lib/utils";
import { AiNote, ErrorNote, StepIntro, Working } from "@/src/components/ui-bits";
import { useWorkspace } from "@/src/components/workspace-context";

type Question = Omit<OrientCheckQuestion, "rubric" | "correctOption" | "explanation" | "hint">;
type Quiz = {
  id: string;
  topic: string;
  questions: Question[];
  studentAnswers: { questionId: string; answer: string }[];
  score: number;
  passed: boolean;
};
type Result = {
  questionId: string;
  passed: boolean;
  reason: string;
  score: number;
  correctOption?: string;
};
type Answers = Record<string, string>;

const draftKey = (quizId: string) => `quiz-draft-${quizId}`;

function readDraft(quiz: Quiz): Answers {
  try {
    return JSON.parse(localStorage.getItem(draftKey(quiz.id)) ?? "{}") as Answers;
  } catch {
    return {};
  }
}

function writeDraft(quizId: string, answers: Answers | null) {
  try {
    if (answers) localStorage.setItem(draftKey(quizId), JSON.stringify(answers));
    else localStorage.removeItem(draftKey(quizId));
  } catch {
    // Storage can be blocked; the quiz still works without drafts.
  }
}

export function QuizStep() {
  const { project, reload, goTo } = useWorkspace();
  const { state } = project;
  const url = `/api/projects/${project.id}/orient-check`;
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [answers, setAnswers] = useState<Answers>({});
  const [results, setResults] = useState<Result[] | null>(null);
  const [index, setIndex] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState<"start" | "submit" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const topic = state.interest.trim();
  const alreadyPassed = state.milestones.orient_check === "complete";

  const resume = useCallback(async () => {
    try {
      const { checks } = await api<{ checks: Quiz[] }>(url);
      // Continue an unfinished quiz after a refresh, unless the topic changed.
      // Graded quizzes stay graded: trying again means new questions.
      const open = checks[0];
      if (
        open &&
        open.studentAnswers.length === 0 &&
        open.questions.length >= QUIZ_LENGTH &&
        open.topic === topic
      ) {
        setQuiz(open);
        const draft = readDraft(open);
        setAnswers(draft);
        const next = open.questions.findIndex((q) => isBlankAnswer(draft[q.id] ?? ""));
        setIndex(next === -1 ? 0 : next);
      }
    } catch {
      // Nothing to resume; the start screen still works.
    } finally {
      setLoaded(true);
    }
    // Only when the step opens; later topic edits start a fresh quiz.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);

  useEffect(() => {
    void (async () => {
      await resume();
    })();
  }, [resume]);

  function setAnswer(id: string, value: string) {
    if (!quiz) return;
    const next = { ...answers, [id]: value };
    setAnswers(next);
    writeDraft(quiz.id, next);
  }

  async function start() {
    setBusy("start");
    setError(null);
    try {
      const { check } = await api<{ check: Quiz }>(url, { body: { action: "start" } });
      if (quiz) writeDraft(quiz.id, null);
      setQuiz(check);
      setAnswers({});
      setResults(null);
      setIndex(0);
    } catch (startError) {
      setError(messageOf(startError));
    } finally {
      setBusy(null);
    }
  }

  async function submit() {
    if (!quiz) return;
    setBusy("submit");
    setError(null);
    try {
      const body = await api<{ check: Quiz; perQuestion: Result[] }>(url, {
        body: {
          action: "submit",
          checkId: quiz.id,
          answers: quiz.questions.map((q) => ({ questionId: q.id, answer: answers[q.id] ?? "" })),
        },
      });
      setQuiz(body.check);
      setResults(body.perQuestion);
      writeDraft(quiz.id, null);
      if (body.check.passed) await reload();
    } catch (submitError) {
      setError(messageOf(submitError));
    } finally {
      setBusy(null);
    }
  }

  if (!isInterestSpecific(topic)) {
    return (
      <div className="space-y-5">
        <StepIntro title="Quiz">The quiz is about your topic, so pick a specific one first.</StepIntro>
        <Button onClick={() => goTo("topic")}>Go to your topic</Button>
      </div>
    );
  }

  if (!loaded) return <Working>Getting your quiz</Working>;

  if (quiz && results) {
    return (
      <QuizResults
        quiz={quiz}
        answers={answers}
        results={results}
        busy={busy === "start"}
        error={error}
        onNew={() => void start()}
      />
    );
  }

  if (!quiz) {
    const unread = state.keyConcepts.filter((concept) => !concept.understood).length;
    const noLesson = state.keyConcepts.length === 0;
    return (
      <div className="space-y-6">
        <StepIntro title={alreadyPassed ? "You passed the quiz" : "Quiz"}>
          {alreadyPassed
            ? "Nice work. You can take another one for practice; it won't change your progress."
            : `${QUIZ_LENGTH} questions on your lesson: ${CHOICE_QUESTIONS} to pick from and ${QUIZ_LENGTH - CHOICE_QUESTIONS} to answer in your own words. Plan on 10 to 15 minutes.`}
        </StepIntro>
        {alreadyPassed ? null : (
          <ul className="list-disc space-y-1.5 pl-5 text-slate-300">
            <li>You need {ORIENT_CHECK_PASS_SCORE}% to move on. Your written answers are 40% of the score.</li>
            <li>If you don&apos;t pass, you&apos;ll see what to review, then take a new quiz with new questions.</li>
            <li>There&apos;s no time limit, and your answers save as you go.</li>
            <li>You&apos;re graded on understanding. Spelling and length don&apos;t matter.</li>
          </ul>
        )}
        {!alreadyPassed && (noLesson || unread > 0) ? (
          <p className="text-sm text-amber-200">
            {noLesson
              ? "Tip: do the lesson first. The quiz is based on it. "
              : `Tip: you have ${unread} ${unread === 1 ? "idea" : "ideas"} left in the lesson. `}
            <button type="button" className="underline underline-offset-4 pointer-coarse:py-3" onClick={() => goTo("learn")}>
              Go to the lesson
            </button>
          </p>
        ) : null}
        {error ? <ErrorNote>{error}</ErrorNote> : null}
        <Button
          variant={alreadyPassed ? "outline" : "default"}
          disabled={busy !== null}
          onClick={() => void start()}
        >
          {busy ? <Working>Writing {QUIZ_LENGTH} new questions. About 15 seconds.</Working> : alreadyPassed ? "Practice again" : "Start the quiz"}
        </Button>
      </div>
    );
  }

  const question = quiz.questions[index];
  const value = answers[question.id] ?? "";
  const last = index === quiz.questions.length - 1;
  const unanswered = quiz.questions.filter((q) => isBlankAnswer(answers[q.id] ?? "")).length;

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <p className="text-sm text-slate-400" aria-live="polite">
          Question {index + 1} of {quiz.questions.length}
        </p>
        <ol className="flex gap-1 sm:gap-1.5" aria-label="Questions">
          {quiz.questions.map((q, i) => (
            <li key={q.id} className="flex-1">
              <button
                type="button"
                aria-label={`Question ${i + 1}${isBlankAnswer(answers[q.id] ?? "") ? "" : " (answered)"}`}
                aria-current={i === index ? "step" : undefined}
                onClick={() => setIndex(i)}
                className="block w-full py-2 pointer-coarse:py-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span
                  className={cn(
                    "block h-1.5 rounded-full",
                    isBlankAnswer(answers[q.id] ?? "") ? "bg-slate-700" : "bg-sky-400",
                    i === index && "ring-2 ring-sky-300/70 ring-offset-1 ring-offset-background",
                  )}
                />
              </button>
            </li>
          ))}
        </ol>
      </div>

      <QuestionForm
        key={question.id}
        question={question}
        value={value}
        disabled={busy !== null}
        onChange={(next) => setAnswer(question.id, next)}
      />

      {error ? <ErrorNote>{error}</ErrorNote> : null}

      <div className="flex flex-wrap items-center gap-2">
        {index > 0 ? (
          <Button variant="ghost" disabled={busy !== null} onClick={() => setIndex(index - 1)}>
            <ArrowLeft aria-hidden /> Back
          </Button>
        ) : null}
        {last ? (
          <Button disabled={busy !== null || unanswered > 0} onClick={() => void submit()}>
            {busy ? <Working>Checking your answers</Working> : "Hand in my quiz"}
          </Button>
        ) : (
          <Button
            variant={isBlankAnswer(value) ? "outline" : "default"}
            onClick={() => setIndex(index + 1)}
          >
            {isBlankAnswer(value) ? "Skip for now" : "Next"} <ArrowRight aria-hidden />
          </Button>
        )}
        {last && unanswered > 0 ? (
          <p className="text-sm text-slate-400">
            {unanswered} {unanswered === 1 ? "question still needs" : "questions still need"} an answer.
            Tap a gray bar to go to it.
          </p>
        ) : null}
      </div>
    </div>
  );
}

function QuestionForm({
  question,
  value,
  disabled,
  onChange,
}: {
  question: Question;
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <div className="space-y-5">
      {question.type === "choice" && question.options ? (
        <fieldset className="space-y-4" disabled={disabled}>
          <legend className="text-balance text-xl font-semibold leading-snug">{question.prompt}</legend>
          <div className="space-y-2 pt-4">
            {question.options.map((option) => {
              const selected = value === option;
              return (
                <label
                  key={option}
                  className={cn(
                    "flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 leading-relaxed transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                    selected
                      ? "border-sky-400 bg-sky-400/10"
                      : "border-slate-700 hover:border-slate-500 hover:bg-slate-900",
                  )}
                >
                  <input
                    type="radio"
                    name={question.id}
                    checked={selected}
                    onChange={() => onChange(option)}
                    className="mt-1.5 accent-sky-400"
                  />
                  {option}
                </label>
              );
            })}
          </div>
        </fieldset>
      ) : (
        <div className="space-y-4">
          <label htmlFor={question.id} className="block text-balance text-xl font-semibold leading-snug">
            {question.prompt}
          </label>
          <Textarea
            id={question.id}
            rows={5}
            value={value}
            disabled={disabled}
            maxLength={MAX_ANSWER_CHARS}
            placeholder="Two to four sentences in your own words is plenty."
            onChange={(event) => onChange(event.target.value)}
          />
        </div>
      )}
    </div>
  );
}

function QuizResults({
  quiz,
  answers,
  results,
  busy,
  error,
  onNew,
}: {
  quiz: Quiz;
  answers: Answers;
  results: Result[];
  busy: boolean;
  error: string | null;
  onNew: () => void;
}) {
  const { project, steps, goTo } = useWorkspace();
  const unlocked = project.state.phase === "find_question";
  const todo = steps.find((step) => step.part === 1 && !step.done);
  const right = results.filter((row) => row.passed).length;
  // Misses first: that's what is worth reading.
  const rows = quiz.questions
    .map((question, index) => ({
      question,
      number: index + 1,
      result: results.find((row) => row.questionId === question.id),
    }))
    .sort((a, b) => Number(a.result?.passed ?? false) - Number(b.result?.passed ?? false));
  const review = [
    ...new Set(rows.filter((row) => !row.result?.passed).flatMap((row) => row.question.concept ?? [])),
  ];
  return (
    <div className="space-y-7">
      <StepIntro title={quiz.passed ? `You passed with ${quiz.score}%` : `${quiz.score}%. Not yet.`}>
        {quiz.passed
          ? unlocked
            ? "You know enough to start reading real research. Part 2 is open."
            : `Great work. To open Part 2, finish one more thing: ${todo?.title ?? "Part 1"}.`
          : `You got ${right} of ${quiz.questions.length} right and need ${ORIENT_CHECK_PASS_SCORE}%. Read why you missed these, then take a new quiz with new questions.`}
      </StepIntro>
      <AiNote>
        An AI wrote this quiz and graded your written answers, so it can be wrong. This score only opens
        the next part of the app: it isn&apos;t a school grade. If a grade looks off, show it to a teacher.
      </AiNote>

      {!quiz.passed && review.length > 0 ? (
        <section className="space-y-2">
          <h3 className="font-medium">Go over these ideas first</h3>
          <ul className="list-disc space-y-1 pl-5 text-slate-300">
            {review.map((title) => (
              <li key={title}>{title}</li>
            ))}
          </ul>
        </section>
      ) : null}

      <ol className="space-y-5">
        {rows.map(({ question, number, result }) => {
          const missedChoice = !result?.passed && result?.correctOption;
          return (
            <li key={question.id} className="flex gap-3">
              <span
                className={cn(
                  "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full",
                  result?.passed ? "bg-emerald-500/20 text-emerald-300" : "bg-amber-400/20 text-amber-200",
                )}
              >
                {result?.passed ? (
                  <Check className="size-4" aria-label="Correct" />
                ) : (
                  <X className="size-4" aria-label="Needs another look" />
                )}
              </span>
              <div className="min-w-0 space-y-1.5">
                <p className="font-medium leading-snug">
                  {number}. {question.prompt}
                </p>
                <p className="break-words text-sm text-slate-400">You said: {answers[question.id]}</p>
                {missedChoice ? (
                  <p className="text-sm text-emerald-200">Right answer: {result.correctOption}</p>
                ) : null}
                <p className="text-pretty text-sm leading-relaxed text-slate-200">{result?.reason}</p>
              </div>
            </li>
          );
        })}
      </ol>

      {error ? <ErrorNote>{error}</ErrorNote> : null}

      <div className="flex flex-wrap gap-2">
        {quiz.passed ? (
          <Button onClick={() => goTo(unlocked ? "papers" : (todo?.id ?? "ideas"))}>
            {unlocked ? "Start finding papers" : `Go to ${todo?.title.toLowerCase() ?? "the next step"}`}
            <ArrowRight aria-hidden />
          </Button>
        ) : (
          <>
            <Button onClick={() => goTo("learn")}>Review the lesson</Button>
            <Button variant="outline" disabled={busy} onClick={onNew}>
              {busy ? <Working>Writing new questions. About 15 seconds.</Working> : "Take a new quiz"}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
