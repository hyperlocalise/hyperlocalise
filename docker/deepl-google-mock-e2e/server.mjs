// Stands in for the DeepL API (https://developers.deepl.com) and Google Cloud Translation Basic
// (https://cloud.google.com/translate/docs/reference/rest/v2), which workspaces use with their own key.
// It has the calls that the web app (src/lib/providers/machine-translation/own-key-engine-client.ts)
// and `hl run` (internal/mt) make:
//   DeepL   GET  /v3/languages, POST /v2/translate with JSON (web app) or a form (`hl`)
//   Google  GET  /language/translate/v2/languages, POST /language/translate/v2,
//           POST /language/translate/v2/detect. Every text is English
//
// - Callers use the services' own addresses. docker/mock-gateway-e2e answers there and passes each
//   call on to port 4281, so the code under test is unchanged.
// - Every key that starts with `e2e-` works until a test changes its state. DeepL's free keys end in
//   `:fx` and work only at api-free.deepl.com, and its other keys only at api.deepl.com.
// - Every reply is worked out from the request, so a test knows what to expect:
//     "Sign out" to fr-FR is "[DeepL FR-FR] Sign out" or "[Google fr] Sign out"
//     MOCK_MT_BUSY_2 is turned away twice with 429, then translated. Each list of texts is counted on
//     its own, for each language
// - Tests use the control API on plain HTTP port 4280:
//     POST /keys { key, state }      `refused`: the key no longer works. `used-up`: it works, but
//                                    translates nothing more. `working`: as at first
//     GET  /requests?contains=<text> the translate requests with this in one of their texts, oldest
//                                    first, as { engine, host, key, source, target, texts, client, status }.
//                                    `client` is `hl` or `web`
// - It is written from the services' documentation, and has not been compared with the real APIs. It
//   lists fewer languages than they have.
import { createServer } from "node:http";

const API_PORT = 4281;
const CONTROL_PORT = 4280;
const MAX_RECORDED_REQUESTS = 5_000;
const KEY_STATES = ["working", "refused", "used-up"];

/** A test that needs a language an engine does not have uses one that is not here. */
const DEEPL_SOURCES = ["DE", "EN", "ES", "FR", "JA", "PT", "ZH"];
const DEEPL_TARGETS = [
  "DE",
  "EN-GB",
  "EN-US",
  "ES",
  "FR",
  "FR-CA",
  "JA",
  "PT-BR",
  "PT-PT",
  "ZH",
  "ZH-HANS",
  "ZH-HANT",
];
/** What DeepL also accepts as a target, for a language it lists in another form. */
const DEEPL_TARGET_ALIASES = ["DE-DE", "EN", "FR-FR", "PT"];
const GOOGLE_LANGUAGES = ["de", "en", "es", "fr", "fr-CA", "ja", "pt", "pt-PT", "zh-CN", "zh-TW"];

/** Key -> its state, when a test set one. */
const keyStates = new Map();
const recorded = [];
/** Request (engine, target and texts) -> how many times it was turned away. */
const turnedAway = new Map();

function send(res, status, body, headers = {}) {
  res.writeHead(status, { "content-type": "application/json", ...headers });
  res.end(JSON.stringify(body));
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

const keyState = (key) => keyStates.get(key) ?? (key?.startsWith("e2e-") ? "working" : "refused");

function record(req, entry) {
  const saved = {
    ...entry,
    host: req.headers.host,
    client: req.headers["user-agent"]?.startsWith("Go-http-client") ? "hl" : "web",
    status: 200,
  };
  recorded.push(saved);
  if (recorded.length > MAX_RECORDED_REQUESTS) recorded.shift();
  return saved;
}

/** Whether to turn this request away once more, as MOCK_MT_BUSY_<times> in a text asks. */
function isBusy({ engine, target, texts }) {
  const times = Number(/MOCK_MT_BUSY_(\d+)/.exec(texts.join("\n"))?.[1] ?? 0);
  const id = JSON.stringify([engine, target, texts]);
  const count = turnedAway.get(id) ?? 0;
  if (count >= times) return false;
  turnedAway.set(id, count + 1);
  return true;
}

const isTextList = (texts) =>
  Array.isArray(texts) && texts.length > 0 && texts.every((text) => typeof text === "string");

// ---- DeepL --------------------------------------------------------------------------------------

async function handleDeepl(req, res, url) {
  const key = /^DeepL-Auth-Key (.+)$/.exec(req.headers.authorization ?? "")?.[1] ?? null;
  const ownHost = key?.endsWith(":fx") ? "api-free.deepl.com" : "api.deepl.com";
  const isRefused = req.headers.host !== ownHost || keyState(key) === "refused";
  const call = `${req.method} ${url.pathname}`;
  const body = await readBody(req);

  if (call === "GET /v3/languages") {
    if (isRefused) return send(res, 403, { message: "Forbidden" });
    if (url.searchParams.get("resource") !== "translate_text") {
      return send(res, 400, { message: "Value for 'resource' not supported." });
    }
    const codes = [...new Set([...DEEPL_SOURCES, ...DEEPL_TARGETS])];
    return send(
      res,
      200,
      codes.map((lang) => ({
        lang,
        name: lang,
        usable_as_source: DEEPL_SOURCES.includes(lang),
        usable_as_target: DEEPL_TARGETS.includes(lang),
      })),
    );
  }
  if (call !== "POST /v2/translate") return notInMock(res, call);

  const isJson = req.headers["content-type"]?.startsWith("application/json");
  const form = isJson ? null : new URLSearchParams(body);
  const input = form
    ? {
        text: form.getAll("text"),
        source_lang: form.get("source_lang"),
        target_lang: form.get("target_lang"),
      }
    : JSON.parse(body);
  const { text: texts, source_lang: source = null, target_lang: target } = input;
  if (!isTextList(texts)) return send(res, 400, { message: "Parameter 'text' not specified." });
  const entry = record(req, { engine: "deepl", key, source, target, texts });
  const refuse = (status, message) => {
    entry.status = status;
    return send(res, status, { message });
  };
  if (isRefused) return refuse(403, "Forbidden");
  if (keyState(key) === "used-up") return refuse(456, "Quota Exceeded");
  if (source !== null && !DEEPL_SOURCES.includes(source)) {
    return refuse(400, "Value for 'source_lang' not supported.");
  }
  if (![...DEEPL_TARGETS, ...DEEPL_TARGET_ALIASES].includes(target)) {
    return refuse(400, "Value for 'target_lang' not supported.");
  }
  if (isBusy(entry)) return refuse(429, "Too many requests");
  return send(res, 200, {
    translations: texts.map((text) => ({
      detected_source_language: source ?? "EN",
      text: `[DeepL ${target}] ${text}`,
    })),
  });
}

// ---- Google Translate ---------------------------------------------------------------------------

/** Google's answer to a failed call. `errors` has the reason of its older APIs. */
function googleError(res, code, message, reason, { domain = "global", status, details } = {}) {
  return send(res, code, {
    error: { code, message, errors: [{ message, domain, reason }], status, details },
  });
}

function googleRefusesKey(res) {
  return googleError(res, 400, "API key not valid. Please pass a valid API key.", "badRequest", {
    status: "INVALID_ARGUMENT",
    details: [
      {
        "@type": "type.googleapis.com/google.rpc.ErrorInfo",
        reason: "API_KEY_INVALID",
        domain: "googleapis.com",
        metadata: { service: "translate.googleapis.com" },
      },
    ],
  });
}

async function handleGoogle(req, res, url) {
  // The web app sends the key in a header, `hl` in the address.
  const key = req.headers["x-goog-api-key"] ?? url.searchParams.get("key");
  const isRefused = keyState(key) === "refused";
  const call = `${req.method} ${url.pathname}`;
  const body = await readBody(req);

  if (call === "GET /language/translate/v2/languages") {
    if (isRefused) return googleRefusesKey(res);
    return send(res, 200, {
      data: { languages: GOOGLE_LANGUAGES.map((language) => ({ language })) },
    });
  }
  if (call === "POST /language/translate/v2/detect") {
    if (isRefused) return googleRefusesKey(res);
    const detections = JSON.parse(body).q.map(() => [{ language: "en", confidence: 1 }]);
    return send(res, 200, { data: { detections } });
  }
  if (call !== "POST /language/translate/v2") return notInMock(res, call);

  const { q, source = null, target, format } = JSON.parse(body);
  const texts = typeof q === "string" ? [q] : q;
  if (!isTextList(texts)) {
    return googleError(res, 400, "Required Text", "required", { status: "INVALID_ARGUMENT" });
  }
  const entry = record(req, { engine: "google", key, source, target, texts });
  if (isRefused) {
    entry.status = 400;
    return googleRefusesKey(res);
  }
  if (keyState(key) === "used-up") {
    entry.status = 403;
    return googleError(res, 403, "Daily Limit Exceeded", "dailyLimitExceeded", {
      domain: "usageLimits",
    });
  }
  if ((source && !GOOGLE_LANGUAGES.includes(source)) || !GOOGLE_LANGUAGES.includes(target)) {
    entry.status = 400;
    return googleError(res, 400, "Bad language pair", "badRequest", {
      status: "INVALID_ARGUMENT",
    });
  }
  if (isBusy(entry)) {
    entry.status = 429;
    return googleError(res, 429, "Quota exceeded", "rateLimitExceeded", {
      status: "RESOURCE_EXHAUSTED",
    });
  }
  // Without `format: "text"` Google takes the text for HTML, and escapes its answer.
  const escape = (text) =>
    format === "text" ? text : text.replaceAll("&", "&amp;").replaceAll("'", "&#39;");
  return send(res, 200, {
    data: {
      translations: texts.map((text) => ({
        translatedText: escape(`[Google ${target}] ${text}`),
      })),
    },
  });
}

function notInMock(res, call) {
  console.error(`deepl-google-mock: no answer for ${call}`);
  return send(res, 404, { message: "Not in the DeepL and Google mock" });
}

async function handleApi(req, res) {
  const url = new URL(req.url ?? "/", "http://localhost");
  const isGoogle = req.headers.host === "translation.googleapis.com";
  return isGoogle ? handleGoogle(req, res, url) : handleDeepl(req, res, url);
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
  if (req.method === "POST" && pathname === "/keys") {
    const { key, state } = JSON.parse(await readBody(req));
    if (typeof key !== "string" || !KEY_STATES.includes(state)) {
      return send(res, 400, { error: "bad_request" });
    }
    keyStates.set(key, state);
    return send(res, 200, { ok: true });
  }
  return send(res, 404, { error: "not_found" });
}

function guard(handler) {
  return (req, res) => {
    handler(req, res).catch((error) => {
      console.error("deepl-google-mock:", error);
      if (!res.headersSent) send(res, 400, { error: "bad_request" });
    });
  };
}

for (const [name, handler, port] of [
  ["APIs", handleApi, API_PORT],
  ["controls", handleControl, CONTROL_PORT],
]) {
  createServer(guard(handler)).listen(port, "0.0.0.0", () =>
    console.log(`deepl-google-mock: ${name} on port ${port}`),
  );
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => process.exit(0));
}
