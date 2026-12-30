# Hoothesis

A friendly AI coach that helps high school and early college students turn
"I wonder…" into a research question of their own, backed by real papers. It
teaches and gives feedback; it never writes the paper.

## What it does

| Part 1: Get to know your topic | Part 2: Find your question |
| --- | --- |
| **Your topic**: say what you're curious about, get help narrowing it | **Find papers**: search OpenAlex, plan the search with the coach, save five, discuss each one, then compare them |
| **Learn the basics**: the key ideas at your level, as many as you need: guess, read, practice, get feedback, plus videos and articles | **Your question**: test it, name the gap, say why you picked it |
| **Question ideas**: write two, then think one through with the coach | **Your plan**: print, copy, or download it with real references |
| **Quiz**: 15 questions (12 multiple choice, 3 written), a new quiz on every try | |

A coach sits beside every step. It knows the whole project because every
reply is built from saved project data, not from chat history.

## Run it

```bash
npm install
cp .env.example .env.local   # then fill in the keys you have
npm run dev                  # http://localhost:3000
```

You can start without keys, but lessons and the quiz need an AI key:

| Set | You get |
| --- | --- |
| nothing | guest mode, projects saved in `.data/`, short built-in coach replies |
| `GROQ_API_KEY` and/or `GEMINI_API_KEY` | the real AI coach, lessons, and quiz (Groq first, Gemini fallback) |
| `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY` | accounts and cloud storage |

Groq's free tier limits each model per minute and per day. The app spreads
work over three models and waits out short limits, but heavy use can still
get "The AI is busy". One student going through every step uses about 50
requests; see `docs/HOSTING.md`.

## Where projects are saved

| Situation | Storage |
| --- | --- |
| Guest, or no Supabase keys | `.data/store.json` on the machine running the app |
| Signed in, database has the original schema | Supabase, whole project in `projects.state` |
| Signed in, after running migration `0003` | Supabase, one table per kind of data |

The app picks the right one by itself. Guest projects move into the account
when the student signs in. `0003_reconcile_live_schema.sql` is optional, safe
to run twice, and unpacks existing projects into the tables. A brand-new
database needs only `0001_init.sql`.

Guest mode is off on Vercel, where files do not persist.

## Scripts

```bash
npm run dev     # dev server
npm test        # unit and database access tests (Vitest)
npm run eval    # live checks of the coach; uses about 15 AI requests
npm run lint    # ESLint
npm run build   # production build
```

## Docs

- `docs/HOSTING.md`: put it online, step by step
- `docs/SCHOOLS.md`: what a school can see, and what's left before one can use it
- `docs/POLICY_CHECKLIST.md`: what is kept, for how long, and what to settle first (not legal advice)
- `docs/PRODUCT.md`: product spec
- `VERSION_HISTORY.md`: scored changes, cycle by cycle
- `CLAUDE.md`: architecture and conventions for contributors and AI agents
