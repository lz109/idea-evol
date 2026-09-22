# Supabase + Vercel setup

Do not push the backend integration to production until these steps are complete.

## 1. Create the Supabase project

Create a Supabase project in a region close to the Vercel Functions region. Open **SQL Editor**, paste the complete contents of:

`supabase/migrations/001_initial.sql`

Run it once. It creates the tables, indexes, balanced-randomization function, rate-limit function, safe leaderboard view and admin export view.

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

Generate the two random values locally with `openssl rand -base64 32`. Do not reuse either value.

Environment-variable changes apply only to new deployments, so redeploy after saving them.

## 4. Verify before the event

1. Submit a Round 1 pitch on the production URL.
2. Confirm that `participants` and `submissions` each contain a row in Supabase.
3. Open `/admin.html`, enter `ADMIN_EXPORT_TOKEN`, and confirm counts.
4. Test CSV export in Excel and Google Sheets.
5. Submit and skip Round 2 on separate devices.
6. Confirm the three conditions stay balanced.
7. Test iPhone Safari, Android Chrome, and WeChat's in-app browser.

## Security model

- The browser talks only to same-origin `/api/*` endpoints.
- The Supabase secret key exists only in Vercel Functions.
- RLS is enabled and `anon`/`authenticated` receive no table access.
- Participant access uses an unguessable bearer token; only its SHA-256 hash is stored.
- Admin CSV/stats require a separate bearer token.
- IP addresses are salted and hashed for rate limiting, never stored raw.
- CSV cells beginning with formula characters are neutralized.
