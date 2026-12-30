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

## Scale
- Per-person AI limits live in each server's memory. Move them to the database
  before opening the app to a whole school, and add a queue for a class that
  presses the same button at once.
- The paper cache is also per server.

## Phone and web
- Works only online: no service worker, so the installed app needs a connection.
  Edits that can't be saved wait in the open page and are lost if it is closed.
- Test on real phones: home-screen install, keyboard, print and share. iPhones
  ignore the setting that shrinks the page above the keyboard.
- A read-only link to a finished plan (needs a decision about who can open it).

## Sources
- A paper withdrawn after it was saved is never rechecked, and OpenAlex doesn't
  mark every duplicate copy of a withdrawn paper.

## Learning
- Pasted text is matched word for word, so a lightly reworded paste from another
  AI still gets through.
- If papers are swapped after comparing, the old comparison still counts.
- Ask testers whether comparing papers makes Part 2 feel too long.
- Show students which kinds of critique they have practised.
- Handing in a plan to a teacher, and teacher comments.
