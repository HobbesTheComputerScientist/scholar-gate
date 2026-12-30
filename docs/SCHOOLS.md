# Schools: what's ready and what isn't

The app has no school screens yet. The database design and its access rules
are written and tested (`supabase/migrations/0004_schools.sql`,
`supabase/tests/`), so features can be built on them. Running the migration
changes nothing for students today.

> This is an engineering checklist, not legal advice. Before a school uses the
> app, have a lawyer or the school's own privacy office review it.

## Who sees what

| | Student | Teacher of the class | School admin | Other schools |
| --- | --- | --- | --- | --- |
| Projects, chat, quizzes, saved papers | their own | no | no | no |
| Plan handed in to a class | their own | yes | no | no |
| Class list | only themselves | their classes | yes | no |
| People and roles | only themselves | only themselves | yes | no |
| Audit log | no | no | yes | no |

- Handing in a plan makes a **copy**. The student can change it or take it back.
- Students can hand in only while the school's agreement is `verified` and the
  class isn't archived. The database sets the hand-in time, not the student.
- Teachers read plans through `class_plans` (a list) and `open_plan` (one plan).
  Each opened plan is written to the audit log, and there is no other way in.
- A teacher loses access when they leave the class, stop being staff, or the
  school's agreement ends. The student keeps their copy.
- Admins can't change their own role, so a school always keeps one.

## Consent: two different things

| Record | Means | Who can write it |
| --- | --- | --- |
| `self_attested` | someone ticked a box | the person |
| `school_verified` | a signed agreement was checked | the server only |

The age box at sign-up is only the first kind. It is not proof of age, parental
consent, or a school agreement, and must never be shown as one.
`organizations.agreement_status` can't be changed by a school admin.

## Before the first school

Engineering:
- [ ] Run migrations 0003 and 0004 on a copy of the live database first, then live
- [ ] Invitations or class codes (only the server can add people today)
- [ ] Class, hand-in, and teacher screens
- [ ] Turn on daily `select app.delete_expired_submissions(), app.delete_old_audit();`
- [ ] Shared AI limits per school (today they are per person, per server)
- [ ] A paid AI plan: the free one covers about 5 students a day

Not engineering (more in `docs/POLICY_CHECKLIST.md`):
- [ ] A signed data agreement with the school, and its list of outside services
      (Vercel, Supabase, Groq, OpenAlex, Wikipedia, YouTube)
- [ ] The AI provider's written terms for users under 18
- [ ] Whether FERPA, COPPA, state student-privacy laws, or GDPR apply
- [ ] A named contact for privacy requests and security problems
