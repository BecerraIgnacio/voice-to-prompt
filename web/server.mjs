// Serves the web version and gives it Claude through your API key.
// The page sends its whole instruction as `prompt`; this only relays it.
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 3000);
const MODEL = process.env.MODEL ?? "claude-haiku-5-5";
const MAX_BODY = 512 * 1024;
const client = new Anthropic();

async function complete(prompt) {
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 8000,
    output_config: { effort: "medium" },
    messages: [{ role: "user", content: prompt }],
  });
  if (response.stop_reason === "refusal") throw Object.assign(new Error("The model declined this request."), { status: 422 });
  const text = response.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  return { text, truncated: response.stop_reason === "max_tokens" };
}

function send(res, status, body, type = "application/json") {
  res.writeHead(status, { "content-type": type });
  res.end(type === "application/json" ? JSON.stringify(body) : body);
}

http
  .createServer(async (req, res) => {
    try {
      if (req.method === "POST" && req.url === "/api/complete") {
        let body = "";
        for await (const chunk of req) {
          body += chunk;
          if (body.length > MAX_BODY) return send(res, 413, { error: "request too large" });
        }
        const { prompt } = JSON.parse(body);
        if (typeof prompt !== "string" || !prompt) return send(res, 400, { error: "prompt must be a non-empty string" });
        return send(res, 200, await complete(prompt));
      }
      if (req.method === "GET" && (req.url === "/" || req.url === "/index.html")) {
        return send(res, 200, await fs.readFile(path.join(here, "index.html")), "text/html; charset=utf-8");
      }
      send(res, 404, { error: "not found" });
    } catch (err) {
      const status = err instanceof Anthropic.RateLimitError ? 429 : err.status ?? 500;
      if (status >= 500) console.error(err);
      send(res, status, { error: err.message });
    }
  })
  .listen(PORT, () => console.log(`voice-to-prompt on http://localhost:${PORT}  (model: ${MODEL})`));
