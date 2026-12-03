> Current local workflow: see [Formulation / Solution](FORMULATION_SOLUTION_LOCAL.md). The protocol v4 notes below describe the previous implementation.

# Local development, tests and agent evaluation

## 1. Local database (one command)

Needs Node 22 and PostgreSQL binaries (`brew install postgresql@15`, or set `PG_BIN=/path/to/bin`).

```sh
npm install
npm run db:local        # create/start/migrate — safe to re-run
npm run dev             # http://localhost:3000/tell and /ask
```

`npm run db:local`:

- creates `.env.local` if it is missing (mock AI, fresh random admin token and salt; never commit it);
- creates a durable cluster in `.local/pg` (gitignored), listening on `127.0.0.1` only, TCP only (no Unix socket — worktree paths are too long for one), with the macOS locale workaround (`LC_ALL=en_US.UTF-8`);
- takes the port, database and app role from `DATABASE_URL` (default `127.0.0.1:55439/idea_evol_hk_test_classroom`, role `idea_evol_app`). The database name must start with `idea_evol_hk_test`; the role must be unprivileged;
- runs the real classroom migration (`scripts/init-classroom.js`), which re-checks that the app role is unprivileged.

If the port is already taken by another Postgres it stops and names the process instead of touching it. Change the port in `DATABASE_URL` or stop the other server.

Other commands: `npm run db:local:status`, `npm run db:local:stop`, `npm run db:local:reset` (deletes `.local/pg` after asking; `-- --yes` to skip the prompt).

Auth is `trust` on loopback: fine for a local test database, never for anything shared.

## 2. Tests

```sh
npm run check              # syntax
npm test                   # unit tests (no database, no network)
npm run test:integration   # full HTTP + PostgreSQL flow with the mock AI
```

The integration test refuses anything but a local `idea_evol_hk_test*` database. It forces instant, failure-free mock replies.

## 3. Mock AI (offline plumbing check only)

`AI_MODE=mock` replaces the DeepSeek HTTP call with fixed replies from `api/_mock-ai.js`. The replies go through the same validation, retry and attempt logging as real replies. Production refuses mock mode in three places (`configuration()`, the server's startup checks, and the mock itself). Mock sessions are flagged in the page and excluded from research exports.

Optional knobs: `MOCK_AI_LATENCY_MS` (`800` or `800-2500`), `MOCK_AI_FAIL_RATE` (0–1), `MOCK_AI_FAIL_STATUS`, `MOCK_AI_MAX_CONCURRENCY`, `MOCK_AI_SEED`. To force a failure from the UI, put `[[mock:fail-once]]` in a submission: the first request fails and the retry succeeds (`[[mock:fail]]` always fails).

The mock says nothing about reply quality. Use the agent evaluation below for that.

## 4. Agent evaluation against real DeepSeek (costs money)

```sh
npm run eval:agent -- --yes --env /path/to/.env.local
```

`scripts/eval-agent.js` runs 7 scripted student personas (English and Chinese: vague fragments, competing possibilities, "I don't know", disagreement, a new possibility mid-chat, wanting to stop) through both Tell and Ask. Each conversation goes through the real server path (`api/classroom.js` → `api/_classroom-ai.js` → DeepSeek) against the local test database, under a fresh `eval-<timestamp>` classroom session.

- **Cost cap:** every DeepSeek call (agent replies, hidden diagnostic, judge) goes through a token budget. A call is refused before it is sent if it could push the total over `--budget` (default 100 000). Usage from every call is logged. The total is printed at the end. `--yes` is required.
- **Scoring:** first deterministic checks (`replyIssues()`: length, reply language, praise opening, more than two question marks, lists, scores, criteria headings). Then one strict LLM-judge call per conversation scores each AI turn against each rule. Conditional rules (for example "after 'I don't know'") only apply to the turns the script marks. A rule passes when its failures are ≤ 10% of applicable turns, rounded down (so fewer than 10 applicable turns allows zero failures).
- **Output:** `eval-reports/<timestamp>.md` (readable transcripts and verdicts) and a `.json` file. Both are gitignored.
- Options: `--personas id,id`, `--conditions tell|ask`, `--budget N`, `--concurrency N`, `--no-judge`.

A full run uses about 60–75k tokens and takes under a minute.

## 5. Protocol `classroom-2026-12-03-v4` (Tell/Ask rewrite)

- Both conditions use the research team's core Tell / Ask rules verbatim (`TELL_RULES`, `ASK_RULES` in `api/_classroom-ai.js`), plus a short "how to apply" guide tuned with the evaluation.
- **Tell:** the first reply is short prose, not the old formulation/assessment template. The same rules apply after V1.
- **Ask:** the pre-generated 4–7 question checklist is gone. The AI opens with one invitation. Each student answer (`answer` action) now waits for an AI reply (phase `ask-reply`). The conversation continues until the student starts V1 (capped at 30 turns). If the AI fails, the answer is kept as the draft (`answer_N`) and can be sent again. Marker: `askInteractionVersion = conversation-2026-12-03`.
- Each Ask reply starts with a hidden `[move: …]` tag. The server strips it before saving the text and stores the label on the message as `move` (shift perspective / change context / loosen assumption / combine ideas / another implementation / none). The next turn's prompt names the previous move so the model varies it. The label is also research data on which exploratory moves were used.
- Validator-rejected AI text is kept (first 200 characters, never shown to students) on the failed attempt as `rejected`, for auditing the checks.
- The client contract is unchanged: `askMode`, `currentQuestion` (the AI turn being answered), `messages`, drafts `answer_N`, and the `answer` action.
- The five-element coverage push is removed from every reply prompt. The hidden structured diagnostic is kept, because the research export (`diagnostics`) and the design doc depend on it. It runs in parallel, is never fed into any reply, and its failure no longer blocks the student. It costs about 180 tokens per student.
- Reply `max_tokens` dropped from 1800 to 600 (300 for the diagnostic).
- **Every class needs a new `CLASSROOM_SESSION_ID`.** Sessions freeze their prompt version, so old- and new-protocol records never mix. Sessions created before v4 reject student actions with "Session protocol changed".
