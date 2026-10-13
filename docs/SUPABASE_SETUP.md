# Supabase + Vercel setup

Do not push the backend integration to production until these steps are complete.

## 1. Create the Supabase project

Create a Supabase project in a region close to the Vercel Functions region. Open **SQL Editor**, paste the complete contents of:

`supabase/migrations/001_initial.sql`

Run it once. It creates the tables, indexes, balanced-randomization function, rate-limit function, safe leaderboard view and admin export view.

Then run:

`supabase/migrations/002_ai_evaluation.sql`

If `002_ai_evaluation.sql` was run before the ambiguity fix was added, also run:

`supabase/migrations/003_fix_start_submission_ambiguity.sql`

To enable expandable full pitches in the anonymous leaderboard, run:

`supabase/migrations/004_expand_leaderboard_pitches.sql`

Then run:

`supabase/migrations/005_unified_pitch.sql`

Then run:

`supabase/migrations/006_pitch_250_limit.sql`

Then run:

`supabase/migrations/007_uncertain_assumption.sql`

`supabase/migrations/008_randomized_feedback_experiment.sql`

If the project already ran migration 008, also run the two repair migrations:

`supabase/migrations/009_fix_participant_condition_constraint.sql`

`supabase/migrations/010_fix_feedback_condition_ambiguity.sql`

To enable optional result-email delivery and separately consented future outreach, run:

`supabase/migrations/011_email_results_and_outreach_consent.sql`

To balance Inquiry and Conclusion assignments across the full event cohort rather than within participant-role strata, run:

`supabase/migrations/012_global_balanced_randomization.sql`

Migration 012 does not change existing assignments. Before the live event, remove all test participants and their cascading records so the production cohort starts at 0 Inquiry / 0 Conclusion. With a clean cohort, every completed pair is split across the two conditions; an odd-sized assigned cohort differs by at most one.

Migration 007 is retained only for compatibility with older clients and historical data; the current app does not collect or require that field. Migration 008 can run directly after 006. These migrations add the AI evaluation lifecycle, retry metadata, token/latency records, the expandable leaderboard, a canonical single-field idea, the locked five-dimension rubric, immediate post-score server-side inquiry/conclusion randomization, matched feedback renderings, final-version persistence and event tracking.

## 2. Collect the server credentials

From the Supabase project's **Connect** dialog, copy:

- Project URL
- Secret API key (`sb_secret_...`), not the publishable browser key

Never put the secret key in `app.js`, HTML, Git, chat, or any `NEXT_PUBLIC_` variable.

## 3. Add Vercel environment variables

In Vercel → project → Settings → Environment Variables, add these to Production and Preview:

| Variable | Value |
| --- | --- |
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_SECRET_KEY` | Supabase `sb_secret_...` key |
| `ADMIN_EXPORT_TOKEN` | A new long random password (32+ characters) |
| `APP_ORIGIN` | `https://info-day-rct.vercel.app` |
| `IP_HASH_SALT` | Another new random value (32+ characters) |
| `OPENAI_API_KEY` | OpenAI project API key; server-side only |
| `OPENAI_MODEL` | `gpt-6-sol` initially; evaluate before changing |
| `RESEND_API_KEY` | Resend server API key; server-side only |
| `EMAIL_FROM` | Sender using a domain verified in Resend, e.g. `Venture Engineering Lab <results@example.org>` |

Generate the two random values locally with `openssl rand -base64 32`. Do not reuse either value.

Environment-variable changes apply only to new deployments, so redeploy after saving them.

## Local AI test before deployment

Copy the same variable names into `.env.local`. It may point to the production Supabase project while the database is empty, but every local test submission will be real production data. Never commit `.env.local`.

```bash
npm install
npm run check
npm run dev
```

Open `http://localhost:3000` in a private browser window. The included local server runs both the static interface and the server-side API endpoint.

To test emailing the completed record, add `RESEND_API_KEY` and `EMAIL_FROM` to `.env.local`, restart the local server, finish the experience and open **View my data record**. The email field is required only for sending the record; future-outreach consent is a separate optional checkbox and is never preselected.

For each language, submit Version 0 and confirm in Supabase that `evaluation_status` is `completed`, the score and both matched feedback renderings are populated, and `model_name`, response ID, token counts, and latency are recorded. Confirm that the submission response is not returned until `condition` has been persisted as `inquiry` or `conclusion`, and that the participant page shows only the total score plus assigned text Feedback. A failed call stays as one `failed` row and can be retried; the unique participant/round constraint prevents duplicate submissions.

## 4. Verify before the event

1. Submit a Round 1 pitch on the production URL.
2. Confirm that `participants` and `submissions` each contain a row in Supabase.
3. Open `/admin.html`, enter `ADMIN_EXPORT_TOKEN`, and confirm counts.
4. Test CSV export in Excel and Google Sheets.
5. Submit and skip Round 2 on separate devices.
6. Confirm the two conditions stay balanced within participant type.
7. Test iPhone Safari, Android Chrome, and WeChat's in-app browser.

## Security model

- The browser talks only to same-origin `/api/*` endpoints.
- The Supabase secret key exists only in Vercel Functions.
- RLS is enabled and `anon`/`authenticated` receive no table access.
- Participant access uses an unguessable bearer token; only its SHA-256 hash is stored.
- Admin CSV/stats require a separate bearer token.
- IP addresses are salted and hashed for rate limiting, never stored raw.
- CSV cells beginning with formula characters are neutralized.
- Result-email delivery is optional, and consent for future outreach is collected separately and never preselected.
- Contact emails and consent timestamps are available only through the authenticated admin endpoint and CSV export; they are never exposed in the public leaderboard.
