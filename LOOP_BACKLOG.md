# Improvement backlog

Ideas found during the improvement loop that were left out on purpose.

## Needs the owner
- Supabase: turn off Confirm email (or set up SMTP); set Site URL and Redirect URLs.
- Test sign-up, saving, the coach, and paper search on the live site, on a phone.
- Back up the live database, then run migrations 0003 and 0004 on a copy first.
  They are tested from this repo's own schema, not from the older live one.
- School agreements, AI-provider terms for under-18s, and legal review (`docs/SCHOOLS.md`).

## Security and honesty
- A student who calls Supabase directly could read quiz answers or mark their own
  quiz as passed: both sit in rows they own. Fixing it needs a server-only key.
  It matters once a teacher relies on the score.
- Save the sign-up age confirmation to `consent_records` once 0004 is live.
- Log when a teacher views a student's plan.

## Scale
- Per-person AI limits live in each server's memory. Move them to the database
  before opening the app to a whole school, and add a queue for a class that
  presses the same button at once.
- The paper cache is also per server.

## Learning
- Ask testers whether comparing papers makes Part 2 feel too long.
- Show students which kinds of critique they have practised.
- Handing in a plan to a teacher, and teacher comments.
