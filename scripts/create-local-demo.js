import { writeFile } from "node:fs/promises";
if (process.env.NODE_ENV === "production") throw new Error("Local demo only");
await writeFile(
  ".local-demo.json",
  JSON.stringify(
    {
      links: [
        { entry: "tell", link: "http://localhost:3000/tell" },
        { entry: "ask", link: "http://localhost:3000/ask" },
      ],
    },
    null,
    2,
  ),
  { mode: 0o600 },
);
console.log("Open /tell or /ask, then enter a name.");
