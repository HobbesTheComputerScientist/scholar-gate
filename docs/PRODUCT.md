# Hoothesis: product spec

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
| Learn the basics | a real answer to every idea's task (optional for unlocking) |
| Question ideas | two questions, one thought through with the coach |
| Quiz | 70% |
| Find papers | five saved papers, five discussed, then compared |
| Your question | question, gap, and reason saved |
| Your plan | all of the above |

Part 2 opens by itself once Part 1's required steps are done, in any order.
Choosing a question stays locked until the papers step is done. A question the
coach offers to save becomes an idea, never the choice.

## The lesson

Two to six ideas written for the topic (the coach fits the number to it, or the
student picks Quick or Deep dive) and the student's level (Starter, Standard,
Challenge, Expert). For each: guess first, read, try a practice question,
write a short answer, get feedback. Real video and article links open outside
the app. Changing the level or length writes a new lesson. Students can also add
an idea, on anything they want, or remove one (2 to 8 in all) without losing
their answers. An idea is done when the
written answer shows effort; ideas can be skipped.

## Discussions

Short guided exchanges, one question at a time. A real attempt moves on, a
partial one gets one follow-up, and an empty one never moves on.

- **One question idea:** predict the answer, find another explanation, say what
  would prove you wrong.
- **Five papers:** what it says, how convincing it is, what it means for your
  question. The coach checks answers against the abstract only.

## The quiz

Fifteen questions: twelve multiple choice, two written, and one about the
student's own idea.

- Each quiz is graded once. Trying again always means new questions; ones that
  mostly repeat earlier wording are thrown out.
- Multiple choice is graded exactly and is 60% of the score. Written answers
  are 40%, graded by the model against a hidden rubric, on understanding only.
  Length, spelling, and grammar never count.
- An answer showing no understanding earns 0, so lucky picks cannot pass.
- After grading, students see the right answers, why, and which lesson ideas
  to review. Before grading, answers and rubrics never reach the browser.
- Without an AI provider there is no quiz, only "try again in a minute".

## What the coach may change

- **Directly:** what they know, experience, limits, and a topic that is still
  vague (`update_profile`), with a note in the chat.
- **As a suggestion with a Save button:** everything else, including
  replacing a specific topic. Accepting only adds to lists.
- **Never:** unlocking Part 2 or passing the quiz.

## Out of scope

Running experiments, methods, writing the paper, outreach, submission.
