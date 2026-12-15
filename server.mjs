// Tiny server: serves the UI and turns a raw transcript into a structured idea with Claude Haiku.
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 3000);
const MODEL = process.env.MODEL ?? "claude-haiku-5-5";
const client = new Anthropic();

// The structured "translation". Every item points back at the transcript segments it came from,
// which is what lets the UI link the two panes side by side.
const Item = z.object({
  id: z.string().describe("Stable short id, e.g. 'p1'. Reuse ids from the previous structure."),
  text: z.string().describe("The point as the speaker means it NOW, rewritten clearly and briefly."),
  status: z.enum(["current", "changed", "dropped"]).describe(
    "current = stands as said; changed = speaker revised it (text is the new version); dropped = speaker abandoned it."
  ),
  previously: z.string().nullable().describe("For changed/dropped: what it used to be. Otherwise null."),
  sources: z.array(z.number().int()).describe("Ids of the transcript segments this point comes from, including the revision."),
});

const Structure = z.object({
  title: z.string().describe("A 2-6 word title for what the speaker is working on."),
  goal: z.string().describe("One sentence: what the speaker ultimately wants."),
  sections: z.array(
    z.object({
      heading: z.string().describe("e.g. Requirements, Constraints, Ideas, Context, Audience"),
      items: z.array(Item),
    })
  ),
  open_questions: z.array(
    z.object({ text: z.string(), sources: z.array(z.number().int()) })
  ).describe("Things the speaker left unresolved or contradicted without settling."),
  prompt: z.string().describe("A clean, self-contained prompt that reflects only the current state of the idea."),
});

const SYSTEM = `You turn someone's live, spoken thinking into a clean structure.

Speech is messy: people ramble, repeat themselves, change their mind halfway, return to an earlier point, use filler words, and get transcribed imperfectly. Your job is to show what they MEAN right now.

Rules:
- The transcript arrives as numbered segments [n]. Cite segment numbers in "sources" for every item.
- When the speaker changes their mind ("actually", "no wait", "scratch that", "go back to..."), do not create a second item. Update the original item: status "changed", new text, the old version in "previously", and sources covering both the original and the revision.
- When they abandon something, keep it with status "dropped" so the change is visible.
- When they return to an earlier point to add detail, merge the detail into that point.
- Keep item ids stable across updates: reuse the ids from the previous structure for the same points. New points get new ids.
- Group items into a few sections whose headings fit the content. Don't invent content the speaker did not say.
- Ignore filler and transcription noise. Write each item in the speaker's language, short and concrete.
- "prompt" is what the speaker would paste into an AI assistant: only current items, no dropped ones, written as a direct request.
- If there is too little to structure yet, return what you can and leave the rest empty.`;

async function structure({ segments, previous }) {
  const transcript = segments.map((s) => `[${s.id}] ${s.text}`).join("\n");
  const content =
    (previous ? `Previous structure (keep ids stable):\n${JSON.stringify(previous)}\n\n` : "") +
    `Full transcript so far:\n${transcript}`;

  const response = await client.messages.parse({
    model: MODEL,
    max_tokens: 8000,
    // Live UI: favour speed. Thinking may be disabled on Haiku 5.5 at effort high or below.
    thinking: { type: "disabled" },
    output_config: { effort: "low", format: zodOutputFormat(Structure) },
    system: SYSTEM,
    messages: [{ role: "user", content }],
  });

  if (response.stop_reason === "refusal") throw new Error("The model declined this request.");
  if (response.stop_reason === "max_tokens") throw new Error("Output was cut off (max_tokens).");
  if (!response.parsed_output) throw new Error("Model output did not match the schema.");
  return response.parsed_output;
}

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css" };

http
  .createServer(async (req, res) => {
    try {
      if (req.method === "POST" && req.url === "/api/structure") {
        let body = "";
        for await (const chunk of req) body += chunk;
        const input = JSON.parse(body);
        if (!Array.isArray(input.segments)) throw new Error("segments must be an array");
        const result = await structure(input);
        res.writeHead(200, { "content-type": "application/json" });
        return res.end(JSON.stringify(result));
      }
      if (req.method === "GET") {
        const rel = req.url === "/" ? "index.html" : decodeURIComponent(req.url.split("?")[0]).replace(/^\/+/, "");
        const file = path.join(here, "public", path.normalize(rel));
        if (!file.startsWith(path.join(here, "public"))) throw Object.assign(new Error("not found"), { status: 404 });
        const data = await fs.readFile(file);
        res.writeHead(200, { "content-type": MIME[path.extname(file)] ?? "application/octet-stream" });
        return res.end(data);
      }
      res.writeHead(405).end();
    } catch (err) {
      const status = err.status ?? (err.code === "ENOENT" ? 404 : 500);
      if (status >= 500) console.error(err);
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: err.message }));
    }
  })
  .listen(PORT, () => console.log(`voice-to-prompt on http://localhost:${PORT}  (model: ${MODEL})`));
