# Put Research Coach online

The app needs a server (it keeps the AI key secret), so GitHub Pages can't run
it. This guide uses Vercel for the app and your existing Supabase project for
accounts and saved work. Both have free plans.

## 1. Merge your code

Open a pull request from your branch into `main` on GitHub and merge it.
Vercel publishes `main`, and republishes every time `main` changes.

## 2. Create the site on Vercel

1. Sign in at https://vercel.com with GitHub.
2. **Add New > Project**, then import `scholar-gate`. Keep the default settings.
3. Before you deploy, open **Environment Variables** and copy these from your
   `.env.local`:

| Name | Needed? | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | yes | |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | yes | |
| `GROQ_API_KEY` | yes | lessons, quiz, and coach need it |
| `OPENALEX_API_KEY` | recommended | more paper searches per day |
| `YOUTUBE_API_KEY` | optional | links straight to videos; without it, lessons link to a YouTube search |
| `FEEDBACK_URL` | recommended | a Google Form link; adds "Give feedback" to the home page |
| `AI_DAILY_LIMIT_PER_USER` | optional | AI requests per person per day, 150 if unset |

   Leave out `GEMINI_API_KEY` if anyone under 18 will use the site: Google's
   Gemini API terms don't allow that. A hosted app ignores the key anyway unless
   `GEMINI_ALL_USERS_ARE_ADULTS=true`, which a student app must never set.
4. **Deploy.** You get an address like `https://scholar-gate-xxxx.vercel.app`.

## 3. Tell Supabase about the new address

In Supabase, open **Authentication > URL Configuration**:

- Site URL: your Vercel address
- Redirect URLs: add your Vercel address followed by `/**`

## 4. Let testers sign up

Supabase's built-in email only reaches members of your own Supabase team, so
testers would never get a confirmation email. Pick one:

- **Small beta with people you know:** Authentication > Sign In / Providers >
  Email, turn off **Confirm email**. People can sign up right away. The
  trade-offs: anyone can sign up with an address that isn't theirs, and
  password reset emails won't reach testers.
- **Open beta:** set up your own email sender under Authentication > Emails >
  SMTP Settings, and keep confirmation on.

Guest mode is off on Vercel, so every tester needs an account.

## 5. Check it

On your phone, on the Vercel address: sign up, start a project, load the
lesson, ask the coach something, sign out, sign back in, and make sure the
project is still there.

## How many testers the free plans can handle

- **Groq** is the tight spot: about 100 requests per model per day, 300 in
  total. One student going through every step uses about 50, so plan for
  **5 or 6 students a day**. After that people see "The AI is busy". A paid
  Groq plan raises this.
- **Supabase** pauses a free project after about a week with no use. Open the
  dashboard and press Restore.
- The per-person limit is kept in each server's memory, so it slows down
  accidents. It is not protection against a determined attacker.

## Before you invite people

- Make a new Groq key, use it on Vercel and in `.env.local`, and delete the old
  one if it was ever pasted into a chat.
- Check that Groq's terms fit your testers' ages:
  https://console.groq.com/docs/legal/services-agreement
- An adult should own the Groq account: its terms require users to be 18 or
  older.
- Sign-up asks people to confirm they are 13 or older and, if under 18, have a
  parent's or guardian's permission. It is only a checkbox, so for testers
  under 18 also get a text or email from the parent. The site's
  `/privacy` page says in plain words what is stored and who processes it. It
  is not legal advice; a school may need more.

## If something breaks

- Vercel > your project > **Logs** shows errors.
- "The AI is busy" or "has reached its limit": the message says how long to wait.
  Check your usage at
  https://console.groq.com.
- "We can't reach your saved projects" or nobody can sign in: check that the
  Supabase project isn't paused.
- Bad release: Vercel > **Deployments** > an older one > **Promote to
  Production**.
