// Stands in for Vercel BotID (https://vercel.com/docs/botid), which tells the web app whether a
// visitor is a bot. The app and its BotID package are unchanged: the package calls
// https://api.vercel.com/bot-protection, and docker/mock-gateway-e2e answers there.
//
//   GET  /bot-protection/v1/challenge     the script that a protected page loads. It leaves an answer
//                                         that the page sends with its requests (x-is-human)
//   GET  /bot-protection/v1/proxy/...     the second script, for a deeper check. Never needed here
//   POST /bot-protection/v1/is-bot        whether the visitor of a request is a bot
//
// A visitor is a bot when the request came without the script's answer, as from a program that calls
// the API without the page, or when its user agent contains MOCK_BOT. src/e2e/ai/request-context.mjs
// in the web app hands the package the visitor's headers, as Vercel does.
import { createServer } from "node:http";

const PORT = 4280;
const BASE = "/bot-protection/v1";
/** In the script's answer, which the page sends back. */
const HUMAN = "human";
/** Any other `b` makes the page wait for the second script. */
const CHALLENGE = `(window.V_C ??= []).push(() => ({ b: 1, v: 3, e2e: "${HUMAN}" }));`;

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function isBot({ headers }) {
  const byName = new Map(headers.map(([name, value]) => [name.toLowerCase(), value]));
  return (
    !(byName.get("x-is-human") ?? "").includes(HUMAN) ||
    (byName.get("user-agent") ?? "").includes("MOCK_BOT")
  );
}

async function handle(req, res) {
  const path = new URL(req.url, "http://localhost").pathname;
  const sendJson = (status, value) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(value));
  };
  if (req.method === "GET" && path === "/health") {
    sendJson(200, { ok: true });
  } else if (req.method === "GET" && path === `${BASE}/challenge`) {
    res.writeHead(200, { "content-type": "text/javascript", "cache-control": "no-store" });
    res.end(CHALLENGE);
  } else if (req.method === "POST" && path === `${BASE}/is-bot`) {
    const bot = isBot(await readJson(req));
    sendJson(200, { isBot: bot, isHuman: !bot, isVerifiedBot: false, bypassed: false });
  } else {
    console.error(`botid-mock: no reply for ${req.method} ${path}`);
    sendJson(404, { error: "not_found" });
  }
}

createServer((req, res) => {
  handle(req, res).catch((error) => {
    console.error("botid-mock:", error);
    if (!res.headersSent) {
      res.writeHead(400).end();
    }
  });
}).listen(PORT, "0.0.0.0", () => console.log(`botid-mock listening on ${PORT}`));

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => process.exit(0));
}
