# Privacy, retention, and consent checklist

> **This is an engineering checklist, not legal advice.** It doesn't say the app
> complies with COPPA, FERPA, GDPR, or any state law, and nobody should say so
> until a lawyer or a school's privacy office has reviewed it.

## What is kept, and for how long

| Data | Where | Kept until | Who can delete it |
| --- | --- | --- | --- |
| Email, password (hashed by Supabase) | Supabase sign-in | the account is deleted | the person, once `0004` is live; until then the site owner, by hand |
| Age and permission checkbox, with the time | Supabase sign-in record | the account is deleted | same as above |
| Projects, chat, quizzes, papers | Supabase | deleted by the student | the student, one project or everything |
| Unfinished answers | the student's own browser | sent, or sign-out | the student |
| Text sent for AI replies | Groq | see Groq's own terms | not this app |
| Search words | OpenAlex, Wikipedia, YouTube | see their own terms | not this app |
| Server error logs | Vercel | see the Vercel plan | the site owner |
| Handed-in plans (not in use) | Supabase, `class_submissions` | the school's `retention_days`, or taken back | the student, or the daily clean-up |
| Audit log (not in use) | Supabase, `audit_log` | 3 years by default | the daily clean-up only |

The audit log holds ids and access changes, never names, emails, or writing. It
outlives a deleted account on purpose, so a school can show who opened what.

## Two kinds of permission, never mixed

1. **What a person says** (`self_attested`): the sign-up checkbox. It is not proof
   of age or of a parent's consent.
2. **What a school signs** (`school_verified`): a data agreement someone checked.
   Only the server can record it. A school's agreement is a contract with the
   school; it does not turn the checkbox into parental consent.

## Decide before testers under 18

- [ ] A parent's or guardian's yes in writing (text or email), kept by the owner
- [ ] The AI provider's written terms allow it, on an account an adult owns
- [ ] Gemini stays off (`getGeminiApiKey` blocks it when hosted)
- [ ] A contact address for privacy questions, added to `/privacy`

## Decide before a school

- [ ] Lawyer or school privacy office review of this file, `/privacy`, and `docs/SCHOOLS.md`
- [ ] Signed data agreement, with the list of outside services
- [ ] How long plans and the audit log are kept, in the agreement
- [ ] Who answers a parent asking to see or delete a child's data, and how fast
- [ ] What happens, and who is told, if data leaks
- [ ] Daily clean-up switched on: `select app.delete_expired_submissions(), app.delete_old_audit();`

## Known gaps

- Accounts nobody uses are never deleted automatically.
- Until `0004` is live, "Delete everything" removes projects but not the sign-in.
  The app says so when it happens.
