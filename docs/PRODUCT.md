# Research Coach: product spec

## Who it is for

High school and early college students with something they are curious about
and no research experience. They need a tutor and a coach, not a ghostwriter.

## Principles

1. **One clear next step.** Every screen says what to do and why.
2. **Plain words.** No internal terms (phase, patch, Brain, novelty claim) in
   the interface or in coach replies.
3. **Their words.** The coach never writes the question, gap, or plan.
4. **Real sources.** Only papers from OpenAlex. Findings are stated only when
   the abstract says them.
5. **Nothing gets lost.** Everything saves itself, including quiz drafts.

## Steps (`lib/phases/steps.ts`)

| Step | Done when |
| --- | --- |
| Your topic | specific topic, something about what they know, one limit |
| Learn the basics | every lesson idea marked "Got it" (optional for unlocking) |
| Question ideas | two questions |
| Quick quiz | 70% |
| Find papers | three saved papers |
| Your question | question, gap, and reason saved |
| Your plan | all of the above |

Part 2 opens by itself once Part 1's required steps are done, in any order.

## The quiz

Five questions based on the lesson the student took: three multiple choice,
one explanation in their own words, one about their own question idea.

- Multiple choice is graded exactly. Written answers are graded by the model
  against a hidden rubric, on understanding only. Length, spelling, and
  grammar never count.
- An answer showing no understanding earns 0, so lucky picks cannot pass.
- A miss shows a hint, never the answer. Unlimited retries; other answers are
  kept; unfinished quizzes resume.
- Answers and rubrics never reach the browser.

## What the coach may change

- **Directly:** what they know, experience, limits, and a topic that is still
  vague (`update_profile`), with a note in the chat.
- **As a suggestion with a Save button:** everything else, including
  replacing a specific topic. Accepting only adds to lists.
- **Never:** unlocking Part 2 or passing the quiz.

## Out of scope

Running experiments, methods, writing the paper, outreach, submission.
