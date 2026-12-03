import {
  firstReply,
  continueChat,
  PROMPT_VERSION,
} from "../api/_classroom-ai.js";
// Uses synthetic input only; does not touch classroom records or print secrets.
if (!process.env.DEEPSEEK_API_KEY?.trim()) {
  console.error("Missing DEEPSEEK_API_KEY. Fill it privately in .env.local.");
  process.exit(1);
}
const config = {
  provider: "deepseek",
  model: process.env.DEEPSEEK_MODEL || "deepseek-flash",
  promptVersion: PROMPT_VERSION,
};
const idea =
  "A campus service where students can borrow rarely used tools from each other. I am unsure how to handle deposits and returns.";
try {
  for (const condition of ["tell", "ask"]) {
    const first = await firstReply(idea, condition, config);
    console.log(
      JSON.stringify({
        condition,
        model: config.model,
        reply: first.content,
        attempts: first.attempts,
      }),
    );
    const next = await continueChat(
      [
        { role: "user", content: idea },
        { role: "assistant", content: first.content },
        {
          role: "user",
          content:
            "What is one way to test whether students would use this service?",
        },
      ],
      config,
      condition,
    );
    console.log(
      JSON.stringify({
        condition,
        phase: "chat",
        reply: next.content,
        attempts: next.attempts,
      }),
    );
  }
  console.log(
    "PASS: real DeepSeek Tell, Ask and follow-up responses satisfy structural checks.",
  );
} catch (error) {
  console.error(
    JSON.stringify({ result: "failed", attempts: error.attempts || [] }),
  );
  process.exitCode = 1;
}
