> Superseded locally by [Formulation / Solution workflow](FORMULATION_SOLUTION_LOCAL.md). The remainder documents the earlier prompt-only iteration.

# Local problem-orientation prompt revision

Source: Problem_Finding_Research_Proposal.docx (research brief dated 2026-12-04, proposed).
Protocol: `problem-orientation-2026-12-04-v2`.

The route/database codes remain unchanged for compatibility:

| Route/code | Orientation | Focus |
| --- | --- | --- |
| `/tell` / `tell` | Problem Solving (control) | Treat the current problem as a working premise; ask about solution mechanisms, use, value creation, resources or testing. Accept student-initiated changes but do not initiate problem reframing. |
| `/ask` / `ask` | Problem Finding (treatment) | Treat the problem as provisional; ask about its origins, observations, current experience, causes or interpretations. Do not elaborate implementation or force reframing. |

Both groups use the same neutral tone, one brief grounded acknowledgement and one focused open question, at most 80 English words or 160 Chinese characters. Stop requests receive an acknowledgement without another question. No advice, scores, praise, menus of alternatives, invented evidence or assessment criteria. Uncertainty gets a smaller question; disagreement is respected. The facilitator controls time.

The previous convergent Tell advice/selection rules and divergent Ask move-rotation rules have been removed from active prompts. The evaluator now assesses the two orientations and their shared conversational rules. Hidden legacy V0 diagnostics remain for export compatibility but are never fed into reply prompts. Runtime checks catch length, language, multiple question marks, praise, lists and criteria headings. Semantic focus, compound questions and appropriate stopping still require transcript review; the checks cannot establish these automatically.

Per the user's explicit choice, this change ONLY replaces prompts: V0/V1/V2 stages, links, random-assignment procedure and UI remain unchanged. In particular, the existing Tell pre-V1 screen displays its first AI reply without a reply box, while Ask supports pre-V1 conversation. Therefore this local version is NOT the proposal's matched V0 → 15-minute conversation → final V1 experiment. Do not interpret a test of the existing workflow as a clean test of that proposal.

Use a fresh local CLASSROOM_SESSION_ID and a new participant to test this protocol. Existing records are retained. No GitHub push or Aliyun deployment is part of this change.

## Local validation

- Syntax checks and 13 unit tests passed; PostgreSQL integration passed, including immutable V0/V1/V2, recovery, exports and 70 concurrent mock first replies.
- Three small real DeepSeek evaluations used 55,416 tokens total (including automatic judge and diagnostics). Final report: `eval-reports/2026-12-03T07-47-30.md`.
- Final sample: two English/Chinese personas × two conditions, 16 replies. The automatic judge flagged no orientation deviations; one of ten Problem Finding questions failed the open/single-question criterion. This meets the evaluator's ≤10% failure threshold, not perfect compliance. Stop/disagreement cases were not covered by this sample. Model-judged compliance does not validate research effects.
- Local development server restarted on port 3000 with a fresh local session. Production credentials/settings and cloud deployment were not changed.

## v2: stop probing sufficient answers

Accept answers once they suffice; short answers do not imply missing information. Only clarify a detail if it materially affects understanding. Avoid chains of questions about sound, colour, wording or gestures unless the student makes these central. Move to a consequential unresolved issue within the assigned orientation; if none remains, acknowledge without manufacturing a question or ending the activity. Repetition and praise are not required. A fresh local session separates v2 from v1 records.
