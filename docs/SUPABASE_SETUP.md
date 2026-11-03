# Supabase + Vercel setup

Do not push the backend integration to production until these steps are complete.

## 1. Create the Supabase project

Create a Supabase project in a region close to the Vercel Functions region. Open **SQL Editor**, paste the complete contents of:

`supabase/migrations/001_initial.sql`

Run it once. It creates the tables, indexes, balanced-randomization function, rate-limit function and internal research views.

Then run:

`supabase/migrations/002_ai_evaluation.sql`

If `002_ai_evaluation.sql` was run before the ambiguity fix was added, also run:

`supabase/migrations/003_fix_start_submission_ambiguity.sql`

Migration 004 is retained in the historical migration sequence, although the current participant app no longer exposes a leaderboard. Run:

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

To add the contact-email fields and authenticated admin contact view, run:

`supabase/migrations/011_email_results_and_outreach_consent.sql`

To balance Inquiry and Conclusion assignments across the full event cohort rather than within participant-role strata, run:

`supabase/migrations/012_global_balanced_randomization.sql`

Migration 012 does not change existing assignments. Before the live event, remove all test participants and their cascading records so the production cohort starts at 0 Inquiry / 0 Conclusion. With a clean cohort, every completed pair is split across the two conditions; an odd-sized assigned cohort differs by at most one.

To collect an optional email through an affirmative future-outreach consent button without sending email, run:

`supabase/migrations/013_outreach_contact_only.sql`

To let participants either revise Version 0, submit a completely new Round 2 idea, or keep Version 0—and record those choices separately—run:

`supabase/migrations/014_round2_choice_mode.sql`

To add the required five-item Feedback perception survey, partial-response recovery, completion/exit records and admin export fields, run:

`supabase/migrations/015_feedback_perception_survey.sql`

The survey is shown only after the participant has kept Version 0 or successfully submitted Version 1. Its responses do not modify the saved experimental condition, final score, completion record or prize eligibility.

To add the required self-report question about whether this is the participant's first Pitch Challenge attempt, run:

`supabase/migrations/016_first_participation_self_report.sql`

Historical participants remain `null`. New responses are exported as `yes`, `no`, or `unsure`. This field is descriptive only: it does not block repeat participation, affect condition assignment, or change prize eligibility.

To replace the legacy five-dimension scorer with the context-adapted Dean et al. (2006) four-dimension rubric, preserve exact scores, separate scoring from matched-feedback generation, and keep legacy records distinguishable, run:

`supabase/migrations/017_dean_four_dimension_rubric.sql`

New records use `dean-2006-context-adapted-four-dimension-v1`. The migration does not backfill or reinterpret legacy five-dimension fields. It stores Novelty, Workability, Relevance and Specificity ratings and reasons, plus the exact 0–100 score, scoring/feedback prompt versions and scoring timestamp. Historical leaderboard views remain restricted to the service role and are not exposed by the current app. This is an adapted research rubric informed by Dean et al. (2006), not a validated AI scale.

To increase the participant-facing idea limit to 500 English words or 500 Chinese characters, and expand the raw database storage guard accordingly, run:

`supabase/migrations/018_pitch_500_limit.sql`

For the student-class variant, run the additive profile migration:

`supabase/migrations/019_student_class_profile.sql`

Migration 019 adds a 1–5 self-rated coding level and a separate participant-creation RPC for the class interface. It does not remove or reinterpret age, role, AI-use or first-participation fields from historical Info Day records. New class participants store those uncollected fields as `null`, use the fixed role `學生`, and continue to save prior venture experience.

To collect pre-feedback idea history and initial commitment, run:

`supabase/migrations/020_idea_baseline_survey.sql`

Migration 020 stores whether the Version 0 idea was first conceived today, previously considered privately, or previously shared, plus a required 1–5 willingness-to-pursue rating. The questions appear directly below the Version 0 idea field and are submitted with it; the answers are saved before the participant sees the score or randomized written Feedback.

To add the classroom motivational display score while preserving the original research outcome, run:

`supabase/migrations/021_motivational_display_scores.sql`

Migration 021 leaves the four-dimension `score_exact` unchanged. For a new response classified as a substantive, comprehensible attempt, the participant-facing score is `max(61, 60 + 0.4 × raw score)`; clearly non-substantive responses retain their raw score capped at 50. The database stores the raw score, display score, classification, reason and transformation version separately. Round 1, post-survey Round 2, final records and participant emails use the display score, while the admin export includes both. Historical submissions are not retroactively classified or transformed.

Migration 007 is retained only for compatibility with older clients and historical data; the current app does not collect or require that field. Migration 008 can run directly after 006. Migrations 008–016 establish the AI evaluation lifecycle, retry metadata, token/latency records, historical leaderboard support, a canonical single-field idea, the historical five-dimension rubric, immediate post-score server-side inquiry/conclusion randomization, matched feedback renderings, final-version persistence and event tracking. Migration 017 supersedes that historical rubric for all new submissions while preserving the original data unchanged. The current participant app does not expose a leaderboard endpoint or interface.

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

To test optional outreach contact collection, run migration 013, restart the local server, finish the experience and open **View my data record**. Entering an email is optional; selecting the affirmative save button records the email and consent timestamp but does not send an email.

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
- Contact collection is optional. The affirmative save button records explicit consent for future outreach and does not send an email.
- Contact emails and consent timestamps are linked to the participant research record and available only through the authenticated admin endpoint and CSV export; they are not exposed through participant-facing endpoints.
