// Stands in for Phrase TMS (https://developers.phrase.com/en/api/tms), formerly Memsource, with the
// calls behind an OAuth connection:
// - The sign-in: the page where a person agrees, and the tokens for the code it hands out.
// - The account's term bases, exported as TBX, and its translation memories, exported as TMX. A
//   memory's export runs in the background: the app asks for the file until it is there.
//
// - docker/mock-gateway-e2e answers at the real https://cloud.memsource.com and passes each call on
//   to port 4201. The app accepts no other host for Phrase TMS.
// - Tests use the control API on plain HTTP port 4200 (browsers and fetch refuse 4190). An account is
//   a person in Phrase with one OAuth app; `id` is any name a test chooses:
//     PUT    /accounts/{id}           load { clientId, clientSecret, user, termBases, memories,
//                                     accessTokenSeconds }, back to "normal"
//     PUT    /accounts/{id}/mode      { "mode": "normal" | "fail" | "revoked" }
//     GET    /accounts/{id}/requests  every API and token request of the account, oldest first
//     DELETE /accounts/{id}           forget the account
//   "fail": every API call answers 503, as in an outage. "revoked": the person took the app's access
//   away in Phrase, so its tokens are refused.
// - The browser is outside the stack, so tests send the sign-in page to
//   http://localhost:4200/web/oauth/authorize with `account` added. It agrees at once.
// - A call that is not listed here gets 404 and is logged and recorded.
import { createHash, randomUUID } from "node:crypto";
import { createServer } from "node:http";

const API_PORT = 4201;
const CONTROL_PORT = 4200;
const OAUTH_PREFIX = "/web/oauth";
const API_PREFIX = "/web/api2";
const MODES = new Set(["normal", "fail", "revoked"]);

/** id -> { id, clientId, clientSecret, user, termBases, memories, accessTokenSeconds, mode, requests } */
const accounts = new Map();

/** Codes and tokens the OAuth server handed out -> { accountId, kind, redirectUri, challenge }. */
const grants = new Map();

/** Exports of translation memories -> { memory, targetLangs, pollsLeft }. */
const memoryExports = new Map();

function send(res, status, body, contentType = "application/json") {
  res.writeHead(status, { "content-type": contentType });
  if (body === undefined) return res.end();
  return res.end(typeof body === "string" ? body : JSON.stringify(body));
}

function phraseError(res, status, errorCode, errorDescription) {
  send(res, status, { errorCode, errorDescription });
}

function readText(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

async function readJson(req) {
  const text = await readText(req);
  return text ? JSON.parse(text) : {};
}

// ---- OAuth --------------------------------------------------------------------------------------

function grant(account, kind, extra = {}) {
  const value = `phrase-${kind}-${randomUUID()}`;
  grants.set(value, { accountId: account.id, kind, ...extra });
  return value;
}

/** The page where a person agrees. It sends them back with a code, or with why it can't. */
function authorize(url, res) {
  const query = url.searchParams;
  const account = accounts.get(query.get("account"));
  const redirectUri = query.get("redirect_uri");
  if (!account || !redirectUri || query.get("response_type") !== "code") {
    return send(res, 400, { error: "invalid_request" });
  }
  const back = new URL(redirectUri);
  back.searchParams.set("state", query.get("state") ?? "");
  if (query.get("client_id") !== account.clientId) {
    back.searchParams.set("error", "unauthorized_client");
  } else {
    const challenge = query.get("code_challenge");
    back.searchParams.set("code", grant(account, "code", { redirectUri, challenge }));
  }
  res.writeHead(302, { location: back.toString() });
  return res.end();
}

async function handleToken(req, res) {
  const form = new URLSearchParams(await readText(req));
  const refresh = form.get("grant_type") === "refresh_token";
  const value = form.get(refresh ? "refresh_token" : "code");
  const used = grants.get(value);
  const account = used && accounts.get(used.accountId);
  if (!account || used.kind !== (refresh ? "refresh" : "code")) {
    return send(res, 400, { error: "invalid_grant" });
  }
  account.requests.push({
    method: req.method,
    path: "/oauth/token",
    query: {},
    body: { grant_type: form.get("grant_type") },
  });
  if (
    form.get("client_id") !== account.clientId ||
    form.get("client_secret") !== account.clientSecret
  ) {
    return send(res, 401, { error: "invalid_client" });
  }
  if (account.mode === "revoked") return send(res, 400, { error: "invalid_grant" });
  if (!refresh) {
    // A code works once, only for the address and the browser session it was made for.
    grants.delete(value);
    const challenge = createHash("sha256")
      .update(form.get("code_verifier") ?? "")
      .digest("base64url");
    if (form.get("redirect_uri") !== used.redirectUri || challenge !== used.challenge) {
      return send(res, 400, { error: "invalid_grant" });
    }
  }
  return send(res, 200, {
    access_token: grant(account, "access"),
    refresh_token: grant(account, "refresh"),
    token_type: "Bearer",
    expires_in: account.accessTokenSeconds,
  });
}

// ---- Phrase data --------------------------------------------------------------------------------

/** One page of a list. Phrase's pages start at 0. */
function page(items, query) {
  const pageNumber = Number(query.get("pageNumber") ?? 0);
  const pageSize = Number(query.get("pageSize") ?? 50);
  const content = items.slice(pageNumber * pageSize, (pageNumber + 1) * pageSize);
  return {
    totalElements: items.length,
    totalPages: Math.ceil(items.length / pageSize),
    pageSize,
    pageNumber,
    numberOfElements: content.length,
    content,
  };
}

function termBaseResource({ uid, name, langs }) {
  return { id: uid, uid, name, langs };
}

function memoryResource({ uid, name, sourceLang, targetLangs }) {
  return { id: uid, uid, name, sourceLang, targetLangs };
}

const XML_ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };

function xml(text) {
  return text.replace(/[&<>"]/g, (character) => XML_ESCAPES[character]);
}

function termBaseTbx(termBase) {
  const entries = termBase.concepts.map((concept) => {
    const languages = Object.entries(concept.terms).map(
      ([lang, term]) =>
        `<langSet xml:lang="${xml(lang)}"><tig><term>${xml(term)}</term></tig></langSet>`,
    );
    const definition = concept.definition
      ? `<descrip type="definition">${xml(concept.definition)}</descrip>`
      : "";
    return `<termEntry id="${xml(concept.id)}">${definition}${languages.join("")}</termEntry>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<martif type="TBX" xml:lang="${xml(termBase.langs[0])}">
<martifHeader><fileDesc><sourceDesc><p>${xml(termBase.name)}</p></sourceDesc></fileDesc></martifHeader>
<text><body>${entries.join("\n")}</body></text>
</martif>
`;
}

function memoryTmx(memory, targetLangs) {
  const variant = (lang, text) => `<tuv xml:lang="${xml(lang)}"><seg>${xml(text)}</seg></tuv>`;
  const units = memory.segments.map((segment) => {
    const targets = targetLangs
      .filter((lang) => segment.texts[lang] !== undefined)
      .map((lang) => variant(lang, segment.texts[lang]));
    const source = variant(memory.sourceLang, segment.texts[memory.sourceLang]);
    return `<tu tuid="${xml(segment.id)}">${source}${targets.join("")}</tu>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<tmx version="1.4">
<header creationtool="Phrase TMS" creationtoolversion="1" segtype="sentence" o-tmf="Phrase" adminlang="en" srclang="${xml(memory.sourceLang)}" datatype="plaintext"/>
<body>${units.join("\n")}</body>
</tmx>
`;
}

// ---- API ----------------------------------------------------------------------------------------

async function handleApi(req, res) {
  const url = new URL(req.url, "http://phrase-mock");
  if (req.method === "POST" && url.pathname === `${OAUTH_PREFIX}/token`) {
    return handleToken(req, res);
  }
  const token = grants.get((req.headers.authorization ?? "").replace(/^Bearer /, ""));
  const account = token?.kind === "access" && accounts.get(token.accountId);
  if (!account || account.mode === "revoked") {
    return phraseError(res, 401, "AuthUnauthorized", "The access token is not valid");
  }
  const path = url.pathname.startsWith(API_PREFIX)
    ? url.pathname.slice(API_PREFIX.length)
    : url.pathname;
  const body = req.method === "GET" ? undefined : await readJson(req);
  account.requests.push({
    method: req.method,
    path,
    query: Object.fromEntries(url.searchParams),
    ...(body === undefined ? {} : { body }),
  });
  if (account.mode === "fail") {
    return phraseError(res, 503, "ServiceUnavailable", "Phrase is down for maintenance");
  }

  const [version, collection, id = "", action = ""] = path
    .split("/")
    .slice(1)
    .map(decodeURIComponent);
  const call = [req.method, version, collection, id && ":id", action].filter(Boolean).join(" ");
  if (path === "/v1/auth/whoAmI") return send(res, 200, { user: account.user });
  const missing = () => phraseError(res, 404, "ObjectNotFound", "The object was not found");
  if (path.startsWith("/v1/transMemories/downloadExport/")) {
    const started = memoryExports.get(action);
    if (!started || started.accountId !== account.id) return missing();
    if (started.pollsLeft > 0) {
      started.pollsLeft -= 1;
      return send(res, 202);
    }
    const tmx = memoryTmx(started.memory, started.targetLangs);
    return send(res, 200, tmx, "application/octet-stream");
  }

  const termBase = account.termBases.find((item) => item.uid === id);
  const memory = account.memories.find((item) => item.uid === id);
  switch (call) {
    case "GET v1 termBases":
      return send(res, 200, page(account.termBases.map(termBaseResource), url.searchParams));
    case "GET v1 termBases :id export":
      if (!termBase) return missing();
      return send(res, 200, termBaseTbx(termBase), "application/octet-stream");
    case "GET v1 transMemories":
      return send(res, 200, page(account.memories.map(memoryResource), url.searchParams));
    case "GET v1 transMemories :id":
      return memory ? send(res, 200, memoryResource(memory)) : missing();
    case "POST v2 transMemories :id export": {
      if (!memory) return missing();
      const exportId = randomUUID();
      memoryExports.set(exportId, {
        accountId: account.id,
        memory,
        targetLangs: body.exportTargetLangs ?? memory.targetLangs,
        pollsLeft: 1,
      });
      return send(res, 200, { asyncRequest: { id: exportId }, asyncExport: { id: exportId } });
    }
    default:
      console.error(`phrase-mock: no answer for ${req.method} ${url.pathname}${url.search}`);
      return missing();
  }
}

// ---- Control API --------------------------------------------------------------------------------

async function handleControl(req, res) {
  const url = new URL(req.url, "http://localhost");
  if (req.method === "GET" && url.pathname === "/health") return send(res, 200, { ok: true });
  if (req.method === "GET" && url.pathname === `${OAUTH_PREFIX}/authorize`) {
    return authorize(url, res);
  }

  const [collection, id, action = ""] = url.pathname.split("/").slice(1).map(decodeURIComponent);
  if (collection !== "accounts" || !id) return send(res, 404, { error: "not_found" });
  const call = `${req.method} ${action}`;
  if (call === "PUT ") {
    const { clientId, clientSecret, user, ...data } = await readJson(req);
    if (!clientId || !clientSecret || !user) return send(res, 400, { error: "invalid_account" });
    const { termBases = [], memories = [], accessTokenSeconds = 3600 } = data;
    accounts.set(id, {
      id,
      clientId,
      clientSecret,
      user,
      termBases,
      memories,
      accessTokenSeconds,
      mode: "normal",
      requests: [],
    });
    return send(res, 204);
  }
  const account = accounts.get(id);
  if (!account) return send(res, 404, { error: "unknown_account" });
  if (call === "DELETE ") {
    accounts.delete(id);
    return send(res, 204);
  }
  if (call === "PUT mode") {
    const { mode } = await readJson(req);
    if (!MODES.has(mode)) return send(res, 400, { error: "invalid_mode" });
    account.mode = mode;
    return send(res, 204);
  }
  if (call === "GET requests") return send(res, 200, { requests: account.requests });
  return send(res, 405, { error: "method_not_allowed" });
}

function guard(handler) {
  return (req, res) => {
    Promise.resolve(handler(req, res)).catch((error) => {
      console.error("phrase-mock:", error);
      if (!res.headersSent) send(res, 400, { error: "bad_request" });
    });
  };
}

createServer(guard(handleApi)).listen(API_PORT, () =>
  console.log(`phrase-mock: API on port ${API_PORT}`),
);

createServer(guard(handleControl)).listen(CONTROL_PORT, () =>
  console.log(`phrase-mock: controls on http://localhost:${CONTROL_PORT}`),
);
