@AGENTS.md

# Hoothesis

(Was "Research Coach". Env names, `__researchCoach…` globals, cookies, and
storage keys keep the old name on purpose: renaming them would lose data.)

Web app that coaches high school and early college students through
**starting** a research project (any field), from a vague interest to a
research question and plan. No experiments, methods, or paper drafting.

**Differentiator:** the model never treats chat history as memory. Structured
project state ("Project Brain", `projects.state`) is the source of truth.
Every model call is assembled from it by a pure function.

**Stack:** Next.js 16 App Router (`src/app`), TypeScript strict, Tailwind v4 +
shadcn/ui, Supabase (auth + Postgres + RLS), Groq (primary) and Google Gemini
(`@google/genai`, fallback) from server routes only, OpenAlex for papers.

**Hard rules**
- API keys only in server code. Never `NEXT_PUBLIC_` for secrets.
- Cite only papers in the `papers` list or real OpenAlex results. Never invent
  references, or findings the abstract does not state.
- Coach and critique; do not ghostwrite.
- Interface and coach text use plain words for a 15-year-old. Never show
  internal terms (phase, patch, Brain, gate, milestone, stance, novelty).
- Research-progress changes from the coach are **suggestions** the student
  accepts. Exception: `update_profile` fields are applied directly, except
  that a topic which is already specific is only replaced with their OK.
- `lib/prompt/assemble.ts` stays a pure function with tests.
- Papers step needs 5 saved, 5 discussed (`PAPERS_NEEDED`), and the papers
  compared with each other (`state.synthesis`) before a question
  can be chosen; the server enforces it (`canChooseQuestion`). Only the question
  route sets `chosenQuestion` / `noveltyClaim`; coach suggestions become ideas.
- All tables use RLS scoped to `auth.uid()`. School tables (`0004_schools.sql`,
  not used by the app yet) add roles; see `docs/SCHOOLS.md`. Any new table needs
  a test in `supabase/tests/`.
- On Vercel, never fall back to local storage: throw `DatabaseUnavailableError`.
- Gemini stays off when hosted (`getGeminiApiKey`): its terms bar under-18 apps.
- Answers copied from an abstract or the coach are refused before any AI call,
  and a coach suggestion keeps only what the student said (`lib/own-words.ts`).
- Steps and the phone's Coach tab live in the address (`?step=&view=`); change
  them with `goTo` / `show` so Back works. Touch targets are at least 44 px
  (`pointer-coarse:`). New `localStorage` drafts use `useDraft` and a key that
  `clearDrafts` knows.
- After changing a coach prompt, run `npm run eval` and read the replies.
- Validate API input and tool output with zod.
- Withdrawn studies are never listed or saved (`isWithdrawn`).
- Never claim legal compliance; see `docs/POLICY_CHECKLIST.md`.
- Change project state only through `repo.mutateProjectState(edit)`; `edit`
  may run again on a conflict, so keep it pure.

## Map

```
src/app/page.tsx                 home: topic box, guest start, project list
src/app/projects/[id]/page.tsx   workspace
src/app/api/
  auth  me  me/data              sign-in, session + storage mode, export / delete
  chat                           SSE coach reply
  angles                         narrower topics for a broad interest
  papers  papers/[id]            save (full hit or OpenAlex id) / tag / remove
  papers/search  papers/explain  OpenAlex search / plain-English abstract
  patches/[id]                   accept or reject a coach suggestion
  projects  projects/[id]        list + create / read, edit, delete
  projects/[id]/lesson           write the lesson (optional new level)
  projects/[id]/lesson/ideas     add or remove one lesson idea
  projects/[id]/lesson/respond   feedback on a lesson answer
  projects/[id]/discuss          one answer about an idea or a paper
  projects/[id]/search-plan      improve the student's search words
  projects/[id]/orient-check     the quiz: list / start / submit
  projects/[id]/question-review  feedback on a question (not saved)
  projects/[id]/question         save question + gap + reason
src/app/example/page.tsx         worked example (made-up studies, no AI)
src/app/privacy/page.tsx         plain-words privacy and AI page
src/components/
  workspace-shell.tsx            layout, data loading, step nav, chat state
  workspace-context.tsx          what steps can use (save, goTo, ask, ...)
  steps/*.tsx                    one component per step
  discussion.tsx                 guided discussion, used for ideas and papers
  coach-panel.tsx  suggestions.tsx  markdown.tsx  auto-field.tsx  ui-bits.tsx
components/ui/                   shadcn button, dialog, input, textarea
lib/client/                      fetch helper, SSE reader, drafts, save-queue.ts
lib/db/                          types, zod schemas, repo interface, storage
lib/auth/  lib/supabase/         sessions, guest cookie, Supabase clients
lib/phases/gates.ts  steps.ts    Part 1 exit criteria / the seven steps
lib/orient/                      quiz: ai-check.ts (write, grade), check.ts (score)
lib/discussions.ts  learning-links.ts  see "Lessons and discussions"
lib/api/limit.ts  once.ts        AI requests per person / share a running request
lib/own-words.ts                 spots pasted, repeated, or coach-written text
lib/orient/stated-question.ts    spots "I wonder if…" ideas in chat
lib/prompt/assemble.ts           the coach's master prompt
lib/prompt/comparing.ts          when to say "comparing is yours"
lib/ai/run-coach.ts  tools.ts    tool loop and tool declarations
lib/ai/study-aids.ts             lesson, angles, paper explainer, question review
lib/ai/json.ts groq.ts gemini.ts providers
lib/ai/backstage.ts              keeps the coach's instructions out of replies
lib/papers/  lib/patches/        OpenAlex client / applying edits + suggestions
lib/plan.ts                      the finished plan as Markdown
lib/account.ts                   download or delete all of a person's data
src/app/api/tests/               routes against a temporary store, AI faked
evals/                           live coach checks (`npm run eval`)
supabase/tests/                  migrations and access rules on a real Postgres
lib/summaries/rolling.ts         recap every 20 messages
```

## Storage

`getRepo(user)` in `lib/db/server.ts` returns one `DbRepo`; callers never care
which. `getPersistence()` decides, and rechecks the live schema:

| Mode | When | Where |
| --- | --- | --- |
| `local` | guests, or no Supabase keys | `.data/store.json` (`local-store.ts`) |
| `documents` | Supabase has the original schema (`projects.title`) | whole project in `projects.state`, extras under `state._doc` (`supabase-docs.ts`) |
| `supabase` | schema matches migration `0001` / `0003` | normal tables (`supabase-repo.ts`) |

- `documents` and `local` share `doc-repo.ts`. Saves use `updated_at` as an
  optimistic lock and retry.
- If Supabase refuses to create a project, it is kept locally and moved over
  later (`withOverflow`, `move-projects.ts`). Guest projects move the same way
  at sign-in.
- Guests are disabled on Vercel (no lasting disk).
- `0003_reconcile_live_schema.sql` is idempotent and unpacks `_doc` into tables.

Tables: `profiles`, `projects` (`state jsonb`), `papers`, `orient_checks`,
`decisions`, `messages`, `summaries`, `proposed_patches`. RLS everywhere:
`auth.uid() = user_id` (profiles: `id`).

## Project state

`ProjectState` in `lib/db/types.ts`: `phase`, `interest`, `background`,
`experienceLevel`, `constraints`, `keyConcepts` (the lesson),
`candidateQuestions`, `chosenQuestion`, `noveltyClaim` (the gap),
`openQuestions`, `milestones`, `studentTakeaways`, `identifiedGaps`,
`conflictingEvidenceNotes`, `discussions`. New fields get defaults when older rows load.

`phase` and the `orient_check` milestone are server-owned. Every edit goes
through `withUnlockedPhase`, which opens Part 2 once the Part 1 criteria pass.

## Coach

`assemblePrompt(input)` builds the system prompt (rules, project data, step
checklist, focus for the current step) and the user prompt (recent messages as
context, then the new one). `run-coach.ts` runs the tool loop on Groq, then
Gemini, then `local-coach.ts`.

| Tool | Effect |
| --- | --- |
| `update_profile` | applied directly; unchanged fields are ignored |
| `recommend_readings` | real OpenAlex hits, listed with Save buttons |
| `update_state` `add_paper` `log_decision` | suggestion to accept or reject |

Accepting a suggestion only adds to lists (`applySuggestion`), since it may be
older than the student's latest edits.

**Groq free tier:** about 8,000 tokens a minute and 100 requests per model.
Reserved output (`max_completion_tokens`) counts, so keep it small. When every
model is over its limit, `AiBusyError` carries the real wait to the student.
`firstThatWorks` rotates three models and waits up to 12 s for a short limit.
Simple rewrites pass `light: true` to use the smaller model.

## Quiz (`lib/orient/ai-check.ts`)

15 questions: 12 multiple choice (exact grading, 60%), 2 written and 1 about
the student's own idea (model-graded against a hidden rubric, 40%). Pass mark
70; written answers under 40 count as 0. Every attempt is a new quiz:
`isRepeat` rejects reworded questions, and a graded quiz returns 409 if
submitted again. `forClient` strips rubrics, correct options, and
explanations: keep it that way. No offline fallback.

## Lessons and discussions

- `LEVELS` (`lib/ai/levels.ts`) turns `experienceLevel` into how lessons,
  quizzes, and the coach pitch things.
- Lesson size is flexible (`lib/lesson.ts`): never assume five ideas.
- `KeyConcept` holds each idea's guess, practice question, task, and links.
  Links come only from `lib/learning-links.ts` (YouTube, Frontiers for Young
  Minds or review papers via OpenAlex, Wikipedia), never from the model.
- `lib/discussions.ts` is the pure state machine for idea and paper
  discussions (`state.discussions`, papers keyed by `externalId`) and for
  comparing papers (`state.synthesis`). The coach never writes the comparison;
  `lib/ai/discuss.ts` judges answers and words the next question.
- Every AI route calls `guardAi(user.id)` (`lib/api/limit.ts`).

## Paper search

`searchOpenAlex(query, { mode, limit })`: `general`, `foundational` (reranked
by citations), `conflicting` (adds critique terms). Saved hits use
`source: "openalex"` and the short work id. Lookups are cached for an hour and
retried once (`lib/papers/cache.ts`). `source` keeps older values so old
rows load.

## Environment

Template: `.env.example`. Real values go in git-ignored `.env.local`. Modes are
switched by which keys are present. Restart the dev server after edits.
Hosting steps: `docs/HOSTING.md`. `RESEARCH_COACH_DATA_DIR` moves the local store (used by tests).
