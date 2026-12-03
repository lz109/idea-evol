# Formulation / Solution local workflow

Protocol: `formulation-solution-2026-12-04-v1`.

- Entry links: `/solution` and `/formulation`. No server randomization. Legacy database condition codes `tell` / `ask` are retained to preserve historical records; they map to solution / formulation respectively. Old public `/tell` and `/ask` routes are removed.
- Name → V0 → continuous dialogue in both groups. The server starts a per-participant 15-minute clock when the first AI reply is successfully saved. At minute 12, the next response uses the identical closing prompt, replacing the orientation. The UI also announces closing when polled. No visible countdown.
- At minute 15, the server opens independent V1 writing. Reloading does not reset the clock. Oriented responses arriving after minute 12 are withheld; any intervention response arriving after minute 15 is withheld. No early V1 bypass is exposed.
- V1 is immutable. No questionnaire or automatic feedback follows it. Both groups enter the same free AI assistant, whose context contains V1 and free-stage messages only; earlier experimental dialogue does not carry its instructions forward.
- Students may move between free chat and the PPT page. DeepSeek produces a 10-slide JSON outline and the server creates an editable PPTX using a common template. Missing evidence must be labelled unverified. Generated drafts are never automatically outcomes.
- Up to 10 generation attempts per participant (including failed attempts); downloaded drafts may be edited outside the site. Upload .pptx, maximum 10MB, and explicitly confirm first submission. Old binary .ppt and macro/embedded-program presentations are not supported. The first final submission is immutable; retrying the same request is idempotent.
- Files are stored in a private PostgreSQL bytea table, not a static/public directory. Student downloads require their token; admin downloads require the admin key. Admin page has a PPT list. Research exports contain file IDs, timestamps and SHA-256 digests. The blind JSON includes PPT file IDs, not an anonymized PPT content package: manually check student-authored names/metadata before handing files to blind reviewers.
- AI responses remain probabilistic. Format checks do not prove the absence of leading/compound questions or unverified claims. Students must check generated deck content. No automated factual verification or external image sourcing is implemented.

## Local run

Use a new CLASSROOM_SESSION_ID in ignored `.env.local`. The existing local test database has been migrated additively. For another environment, run `scripts/init-classroom.js` with its owner migration credentials before using PPT features; it creates `classroom.decks` and grants the app only SELECT/INSERT on files. This task has not migrated Aliyun or pushed GitHub.

Commands: `npm run dev`, `npm run check`, `npm test`, `npm run test:integration`.
The integration suite advances clocks ONLY in its isolated synthetic test records, not via a public bypass. It covers closing/end boundaries, late replies, immutable V1, common free chat, editable PPTs, cross-user download denial and immutable first submission.

## Evaluation

`scripts/eval-agent.js` now exercises both pre-V1 chats and ends the synthetic intervention via a local database clock fixture. Its token budget still applies only to that evaluation run, not to ordinary website usage. Student request/message limits and the 10-attempt PPT cap are not monetary budgets.

Local data and code are ready for testing. Cloud deployment remains a separate action.
