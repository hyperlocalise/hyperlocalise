// Stands in for the Lara Translate API (https://developers.laratranslate.com) with the calls managed
// Lara makes, from the web app (src/lib/providers/lara/lara-client.ts) and from `hl run`, which uses
// Lara's Go SDK:
//   POST /v2/auth       a token for the access key, when the signature is right
//   GET  /v2/languages  the languages in LANGUAGES
//   POST /v2/translate  translations, streamed as JSON lines
//
// - Both callers use https://api.laratranslate.com. docker/mock-gateway-e2e answers there and passes
//   each call on to port 4161, so the code under test is unchanged.
// - The key is LARA_ACCESS_KEY_ID and LARA_ACCESS_KEY_SECRET, the same as on web. Any other key, and a
//   token this mock did not give out, gets 401.
// - Every reply is worked out from the request, so a test knows what to expect:
//     "Sign out" to fr-FR is "[Lara fr-FR] Sign out"
//     MOCK_LARA_FAIL in a text gets 400 for its request, and MOCK_LARA_FAIL_de-DE for de-DE only
//     MOCK_LARA_BUSY_2 is turned away twice with 429, then translated. Each list of texts is counted
//     on its own, for each language
//     MOCK_LARA_DROP_PLACEHOLDERS comes back without its {placeholders}
// - Tests use the control API on plain HTTP port 4160:
//     GET /requests?contains=<text>  the translate requests with this in one of their texts, oldest
//     first, as { texts, source, target, adaptTo, glossaries, noTrace, reasoning, sdk, status }.
//     `adaptTo` and `glossaries` are null when the request does not name them: Lara then uses every
//     memory and glossary in the account. `reasoning` is whether it asked for Lara Think, which costs
//     more. `sdk` is the Lara SDK that sent it, or null for the web app
// - It is written from Lara's documentation and SDKs, and has not been compared with the real API.
//   It has no memories, glossaries or styles, does not detect a language, and answers Lara Think as it
//   answers standard Lara. It refuses a language that is not in LANGUAGES, where Lara may fall back to
//   another.
import { createHash, createHmac, randomUUID } from "node:crypto";
import { createServer } from "node:http";

const API_PORT = 4161;
const CONTROL_PORT = 4160;
const TOKEN_LIFETIME_SECONDS = 3600;
const MAX_TEXTS_PER_REQUEST = 128;
const MAX_RECORDED_REQUESTS = 5_000;
/** Fewer than Lara has. A test that needs a language Lara does not know uses one that is not here. */
const LANGUAGES = [
  "ar-SA",
  "de-DE",
  "en-GB",
  "en-US",
  "es-ES",
  "fr-FR",
  "it-IT",
  "ja-JP",
  "pt-BR",
  "zh-CN",
  "zh-TW",
];

const { LARA_ACCESS_KEY_ID: keyId, LARA_ACCESS_KEY_SECRET: keySecret } = process.env;
if (!keyId || !keySecret) {
  throw new Error("lara-mock needs LARA_ACCESS_KEY_ID and LARA_ACCESS_KEY_SECRET");
}

const tokens = new Set();
const recorded = [];
/** Request (target and texts) -> how many times it was turned away. */
const turnedAway = new Map();

function send(res, status, body, headers = {}) {
  res.writeHead(status, { "content-type": "application/json", ...headers });
  res.end(JSON.stringify(body));
}

function laraError(res, status, type, message, headers) {
  send(res, status, { status, error: { type, message } }, headers);
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

// ---- Lara ---------------------------------------------------------------------------------------

/** Whether the request is signed with our key, as Lara's SDKs sign it. */
function isSigned(req, path, body) {
  const md5 = req.headers["content-md5"];
  const digest = createHash("md5").update(body).digest();
  // The Node SDK and the web app send the digest in base64, the Go SDK in hex.
  if (md5 !== digest.toString("base64") && md5 !== digest.toString("hex")) return false;
  const signature = createHmac("sha256", keySecret)
    .update(["POST", path, md5, req.headers["content-type"], req.headers["x-lara-date"]].join("\n"))
    .digest("base64");
  return req.headers.authorization === `Lara:${signature}`;
}

/** A JWT that nobody verifies: callers only read when it expires. */
function createToken() {
  const encode = (part) => Buffer.from(JSON.stringify(part)).toString("base64url");
  const exp = Math.floor(Date.now() / 1000) + TOKEN_LIFETIME_SECONDS;
  const token = `${encode({ alg: "none" })}.${encode({ exp, jti: randomUUID() })}.e2e`;
  tokens.add(token);
  return token;
}

function signIn(req, path, body, res) {
  if (!isSigned(req, path, body) || JSON.parse(body).id !== keyId) {
    return laraError(res, 401, "AuthenticationError", "Invalid access key");
  }
  return send(res, 200, { token: createToken() });
}

/** Whether Lara turns this request away once more, as MOCK_LARA_BUSY_<times> in a text asks. */
function isBusy({ texts, target }) {
  const times = Number(/MOCK_LARA_BUSY_(\d+)/.exec(texts.join("\n"))?.[1] ?? 0);
  const key = JSON.stringify([target, texts]);
  const count = turnedAway.get(key) ?? 0;
  if (count >= times) return false;
  turnedAway.set(key, count + 1);
  return true;
}

/** MOCK_LARA_FAIL fails every language, and MOCK_LARA_FAIL_<locale> only that one. */
function mustFail({ texts, target }) {
  return texts.some((text) =>
    [...text.matchAll(/MOCK_LARA_FAIL(?:_([a-z]{2,3}-[A-Z]{2}))?/g)].some(
      ([, locale]) => !locale || locale === target,
    ),
  );
}

function translateText(text, target) {
  const kept = text.includes("MOCK_LARA_DROP_PLACEHOLDERS") ? text.replace(/\{[^{}]*\}/g, "") : text;
  return `[Lara ${target}] ${kept}`;
}

function translate(req, body, res) {
  const { q, source, target, adapt_to: adaptTo, glossaries, reasoning } = JSON.parse(body);
  const single = typeof q === "string";
  const texts = single ? [q] : q;
  if (!Array.isArray(texts) || !texts.every((text) => typeof text === "string")) {
    console.error("lara-mock: q is not a text or a list of texts");
    return laraError(res, 400, "BadRequest", "q must be a string or a list of strings");
  }
  const entry = {
    texts,
    source: source ?? null,
    target,
    adaptTo: adaptTo ?? null,
    glossaries: glossaries ?? null,
    noTrace: req.headers["x-no-trace"] === "true",
    reasoning: reasoning === true,
    sdk: req.headers["x-lara-sdk-name"] ?? null,
    status: 200,
  };
  recorded.push(entry);
  if (recorded.length > MAX_RECORDED_REQUESTS) recorded.shift();
  const refuse = (status, type, message, headers) => {
    entry.status = status;
    return laraError(res, status, type, message, headers);
  };

  if (texts.length > MAX_TEXTS_PER_REQUEST) {
    return refuse(400, "BadRequest", `q has more than ${MAX_TEXTS_PER_REQUEST} texts`);
  }
  if ((source && !LANGUAGES.includes(source)) || !LANGUAGES.includes(target)) {
    return refuse(400, "BadRequest", `Language not supported: ${source} to ${target}`);
  }
  if (isBusy(entry)) {
    return refuse(429, "TooManyRequests", "Too many requests", { "retry-after": "1" });
  }
  if (mustFail(entry)) return refuse(400, "BadRequest", "The mock was asked to fail");

  const translations = texts.map((text) => translateText(text, target));
  // Lara sends the answer in lines, each replacing the one before. Its Go SDK reads a line only in this
  // form. Its Node SDK also accepts { status, data: <this> }, and so does the web app.
  const line = (translation) =>
    `${JSON.stringify({ content_type: "text/plain", source_language: source ?? "en-US", translation })}\n`;
  res.writeHead(200, { "content-type": "application/x-ndjson" });
  res.write(line(single ? "" : texts.map(() => "")));
  return res.end(line(single ? translations[0] : translations));
}

async function handleApi(req, res) {
  const { pathname } = new URL(req.url ?? "/", "https://api.laratranslate.com");
  const body = await readBody(req);
  const call = `${req.method} ${pathname}`;
  if (call === "POST /v2/auth") return signIn(req, pathname, body, res);
  if (!tokens.has((req.headers.authorization ?? "").replace(/^Bearer\s+/i, ""))) {
    return laraError(res, 401, "AuthenticationError", "Invalid token");
  }
  if (call === "GET /v2/languages") return send(res, 200, LANGUAGES);
  if (call === "POST /v2/translate") return translate(req, body, res);
  console.error(`lara-mock: no answer for ${call}`);
  return laraError(res, 404, "NotFound", "Not in the Lara mock");
}

// ---- Test controls ------------------------------------------------------------------------------

async function handleControl(req, res) {
  const { pathname, searchParams } = new URL(req.url ?? "/", "http://localhost");
  if (pathname === "/health") return send(res, 200, { ok: true });
  if (req.method === "GET" && pathname === "/requests") {
    const text = searchParams.get("contains") ?? "";
    const requests = recorded.filter(({ texts }) => texts.some((sent) => sent.includes(text)));
    return send(res, 200, { requests });
  }
  return send(res, 404, { error: "not_found" });
}

function guard(handler) {
  return (req, res) => {
    handler(req, res).catch((error) => {
      console.error("lara-mock:", error);
      if (!res.headersSent) send(res, 400, { error: "bad_request" });
    });
  };
}

for (const [name, handler, port] of [
  ["API", handleApi, API_PORT],
  ["controls", handleControl, CONTROL_PORT],
]) {
  createServer(guard(handler)).listen(port, "0.0.0.0", () =>
    console.log(`lara-mock: ${name} on port ${port}`),
  );
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => process.exit(0));
}
