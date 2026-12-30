# Version history

Local loop versions (`v0.x.y-loop`), newest last. `x` goes up for a teaching,
architecture, or school milestone; `y` goes up for every other verified cycle.
Nothing here is a public release, and nothing has been pushed.

## How to read the scores

- **Sim** is the builder's own score from code, tests, and a test browser. It is
  self-graded, so treat it as a to-do list, not proof of quality.
- **Field cap** is the most the app can claim today. It stays at 60 until live
  sign-up and phone checks, real student testing, and a lawyer's review are
  logged under "Field evidence".
- A broken check, a way to skip the thinking, a cross-school leak, or an
  unproven legal claim caps Sim at 85, whatever the pillars add up to.
- Pillars: **UX** student and phone (16%), **PED** teaching (16%), **PAR** web and
  phone parity (12%), **RES** sources and AI limits (12%), **B2B** school data
  (12%), **LEG** privacy and safety (12%), **ACC** accessibility (10%), **DIF**
  better than a plain chatbot (10%).
- From v0.2.0 on, rows list all eight pillars in the order above, and the total is
  their weighted sum.
- A commit can't contain its own hash, so each row's hash is filled in by the
  commit after it.

## Versions

| Version | Date / cycle | Commit | Sim / cap | What changed | Rollback / notes |
| --- | --- | --- | --- | --- | --- |
| v0.1.0-loop | 2026-12-30, baseline | `8baebaf` | 83 / 60 | Audit only. UX 82, PED 78, PAR 88, RES 87, B2B 84, LEG 82, ACC 85, DIF 78 | Two ways to skip the thinking found, so the 85 cap applies |
| v0.1.1-loop | 2026-12-30, cycle 1 | `562ceac` | 84 / 60 | A question can be chosen only in the question step, after five papers are discussed and compared. A coach suggestion becomes an idea instead. PED 78→84 | Tests: `src/app/api/tests/gates.test.ts`. Revert restores the skip. Cap still applies: lesson answers can be pasted |
| v0.1.2-loop | 2026-12-30, cycle 2 | `429b6b5` | 84 / 60 | When the main AI model is over its limit, chat now falls back to a model that stays on topic, and replies that talk about the coach's own thinking are dropped and asked again. RES 87→89 | Tests: `lib/ai/run-coach.test.ts`; 3 live replies read. Revert `WEAK_IN_CHAT` in `lib/ai/groq.ts` to undo |
| v0.1.3-loop | 2026-12-30, cycle 3 | `894f3c5` | 85 / 60 | Lesson answers pasted from the lesson or the coach are sent back without using an AI request. PED 84→88. No known way to skip the thinking is left, so the 85 cap is lifted | Tests: `own-words.test.ts`. A reworded paste from another AI still gets through |
| v0.1.4-loop | 2026-12-30, cycle 4 | `4c6e71c` | 85 / 60 | The coach gets the 'comparing is yours' rule only when a student asks it to compare. It now challenges a comparison they made, and engages with a new idea instead of refusing it. PED 88→90 | Tests: `lib/prompt/comparing.test.ts`; all 7 live coach checks pass |
| v0.2.0-loop | 2026-12-30, cycle 5, **milestone** | `022d036` | 86.3 / 60 | Worked example at `/example`: a made-up student questions two made-up studies and finds her own question. Linked from home and from an empty papers step, and skippable. Pillars: 87/90/88/89/84/82/85/83 | Tests: `src/app/example/page.test.tsx`; no accessibility findings. Teaching pillar reaches 90 |
| v0.2.1-loop | 2026-12-30, cycle 6 | `aebdc36` | 86.8 / 60 | Every screen has one main area, and choosing a step moves keyboard and screen reader focus into it. Pillars: 87/90/88/89/84/82/90/83 | Checked with axe on every step at phone size, and on ideas and privacy at desktop size: 0 findings. Not tried with a real screen reader |
| v0.2.2-loop | 2026-12-30, cycle 7 | `0cc971c` | 87.3 / 60 | Deleting a question idea you've thought through now asks first, says what is lost, and starts on the safe choice. Pillars: 90/90/88/89/84/82/90/83 | Checked in the browser at phone size. Untouched ideas still delete in one tap |
| v0.3.0-loop | 2026-12-30, cycle 8, **milestone** | `d0718ef` | 87.7 / 60 | A school's plans close to its teachers the moment its agreement ends; students keep their copy. Other-school, role, and log rules unchanged. Pillars: 90/90/88/89/88/82/90/83 | Tests: `supabase/tests/schools.test.ts` on a real Postgres. Not run on any live database, and there are no teacher screens |
| v0.3.1-loop | 2026-12-30, cycle 9 | `2f170c5` | 87.9 / 60 | Withdrawn studies and retraction notices are left out of search and can't be saved by id. Pillars: 90/90/88/90/88/82/90/83 | Checked against live OpenAlex and in `openalex.test.ts`. Limit: unmarked duplicate copies of a withdrawn paper still appear, and a paper withdrawn after it was saved isn't rechecked |
| v0.3.2-loop | 2026-12-30, cycle 10 | `b09c88f` | 88.5 / 60 | One table of what is kept, where, and for how long, with the decisions to make before under-18 testers or a school. Old audit entries can now be cleared, but never under a year. Pillars: 90/90/88/90/88/87/90/83 | `docs/POLICY_CHECKLIST.md` (not legal advice); tested in `schools.test.ts`. No lawyer has read it |
| v0.4.0-loop | 2026-12-30, cycle 11, **milestone** | `37fcbb8` | 89.0 / 60 | The finished plan shows up to three places where a coach question changed the student's answer: first try next to second. A chatbot essay can't show that, and a teacher can ask about it. Pillars: 90/91/88/90/88/87/90/87 | Tests: `lib/plan.test.ts`. Never shows empty answers or the coach's words |
| v0.4.1-loop | 2026-12-30, cycle 12 | (next commit) | 89.3 / 60 | The home page says plainly how this differs from a chatbot, and tells teachers what the plan does and doesn't prove. Pillars: 90/91/88/90/88/87/90/90 | Checked at phone and desktop size, no accessibility findings. No teacher has read it. **Loop stopped here:** cycles were gaining under 1 point each |

## Baseline findings (v0.1.0-loop)

1. **High, PED:** `PATCH /api/projects/[id]` and accepting a coach suggestion both
   saved a chosen question with no papers read (`lib/patches/apply.ts`).
2. **High, PED:** a lesson answer pasted from the lesson was accepted
   (`lesson/respond/route.ts` had no own-words check).
3. **Medium, UX:** deleting a question idea also dropped its discussion, with no
   warning (`ideas-step.tsx`).
4. **Medium, DIF/UX:** no example of what good critique looks like, and nothing
   saying why this beats asking a chatbot (`src/app/page.tsx`).
5. **Medium, B2B:** a teacher could still open plans after the school's agreement
   ended (`app.teaches` in `0004_schools.sql` ignores it).
6. **Medium, LEG:** the audit log had no deletion date; no policy checklist.
7. **Low, ACC:** the phone's Coach tab has no main landmark, the privacy page's
   logo sits outside one, and changing steps doesn't move keyboard focus.

## What happened to the baseline findings

1, 2, 3, 5, and 7 are fixed. 4 is fixed as far as code can: nobody has shown yet
that students or teachers find it convincing. 6 is fixed in code and written
down, but not reviewed by a lawyer.

## Why it stopped below 97

- PAR 88: never run on a real phone (install, keyboard, print, share).
- B2B 88: the school rules have never run on a live database, and there are no
  teacher screens or invitations.
- LEG 87: no lawyer's review, no privacy contact, and until `0004` is live
  "Delete everything" leaves the sign-in behind.
- The rest sit at 90 or 91 because no student or teacher has tried them.

More code can't honestly raise these much. The evidence below can.

## Field evidence

None logged yet. Needed: live sign-up on a phone, a student finishing all seven
steps, a teacher's opinion, migrations tried on a copy of the live database, and
a lawyer or school privacy office's review.
