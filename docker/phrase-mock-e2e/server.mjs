// Stands in for Phrase TMS (https://developers.phrase.com/en/api/tms), formerly Memsource, with the
// calls behind an OAuth connection:
// - The sign-in: the page where a person agrees, and the tokens for the code it hands out.
// - The jobs of the account's projects: a file is uploaded and read, with a job for each language,
//   and the translated file of a job is written in the background and downloaded once.
// - The account's term bases, exported as TBX, and its translation memories, exported as TMX. A
//   memory's export runs in the background: the app asks for the file until it is there.
// - For `hl phrase`, a person's own API token, new translation memories, and TMX files imported into
//   them in the background.
// strings.mjs stands in for Phrase Strings, a product with its own API.
//
// - docker/mock-gateway-e2e answers at the real https://cloud.memsource.com and passes each call on
//   to port 4201. The app accepts no other host for Phrase TMS. Phrase Strings is at the real
//   https://api.phrase.com, which leads to port 4202.
// - Tests use the control API on plain HTTP port 4200 (browsers and fetch refuse 4190). An account is
//   a person in Phrase with one OAuth app, an API token, or both; `id` is any name a test chooses:
//     PUT    /accounts/{id}           load { clientId, clientSecret, user, projects, termBases,
//                                     memories, accessTokenSeconds }, back to "normal". For `hl`,
//                                     load { apiToken, stringsProjects }
//     PUT    /accounts/{id}/texts     { projectId, branch, locale, texts }: people translate keys of
//                                     a Phrase Strings project
//     PUT    /accounts/{id}/mode      { "mode": "normal" | "fail" | "revoked" }
//     PUT    /accounts/{id}/jobs/{jobId}  { status, file }: people finish or cancel a job. `file` is
//                                     the translated file, as text
//     GET    /accounts/{id}/requests  every API and token request of the account, oldest first
//     DELETE /accounts/{id}           forget the account
//   "fail": every API call answers 503, as in an outage. "revoked": the person took the app's access
//   away in Phrase, so its tokens are refused.
// - The browser is outside the stack, so tests send the sign-in page to
//   http://localhost:4200/web/oauth/authorize with `account` added. It agrees at once.
// - A call that is not listed here gets 404 and is logged and recorded.
import { createHash, randomUUID } from "node:crypto";
import { createServer } from "node:http";

import { findLocale, handleStrings, inBranch, setTexts, stringsProject } from "./strings.mjs";

const API_PORT = 4201;
const STRINGS_PORT = 4202;
const CONTROL_PORT = 4200;
const OAUTH_PREFIX = "/web/oauth";
const API_PREFIX = "/web/api2";
const MODES = new Set(["normal", "fail", "revoked"]);

/** id -> { id, clientId, clientSecret, user, projects, termBases, memories, apiToken, ... } */
const accounts = new Map();

function accountWithToken(apiToken) {
  return [...accounts.values()].find((item) => apiToken && item.apiToken === apiToken);
}

/** Codes and tokens the OAuth server handed out -> { accountId, kind, redirectUri, challenge }. */
const grants = new Map();

/** Exports of translation memories -> { memory, targetLangs, pollsLeft }. */
const memoryExports = new Map();

/** Imports into translation memories -> { accountId, looks }. */
const memoryImports = new Map();

/** Files Phrase writes in the background -> { accountId, job, looks }. */
const targetFiles = new Map();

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

/** A job as Phrase answers it. Its file is read from the second look on. */
function jobResource(job) {
  job.looks = (job.looks ?? 0) + 1;
  return {
    uid: job.uid,
    status: job.status,
    targetLang: job.targetLang,
    filename: job.filename,
    dateDue: job.dateDue ?? null,
    workflowLevel: 1,
    importStatus: { status: job.looks > 1 ? "OK" : "RUNNING" },
  };
}

/** What Phrase says in the background work's `asyncRequest` when it is over. */
const WRITTEN = { dateCreated: "2026-12-01T00:00:00+0000", errorCode: null, errorDesc: null };

function segmentCounts(job) {
  const done = job.status === "COMPLETED" ? job.segments : 0;
  return {
    jobPartUid: job.uid,
    counts: {
      segmentsCount: job.segments,
      translatedSegmentsCount: done,
      completedSegmentsCount: done,
    },
  };
}

/** Uploads a file: its name and languages are in headers, and the body is the file itself. */
function createJobs(project, req, text) {
  const [, name] = (req.headers["content-disposition"] ?? "").split("filename*=UTF-8''");
  const { targetLangs = [], due = null } = JSON.parse(req.headers.memsource ?? "{}");
  if (!name || targetLangs.some((lang) => !project.targetLangs.includes(lang))) return null;
  const jobs = targetLangs.map((targetLang) => ({
    uid: randomUUID().replaceAll("-", "").slice(0, 22),
    status: "NEW",
    targetLang,
    filename: decodeURIComponent(name),
    dateDue: due,
    segments: Object.keys(JSON.parse(text)).length,
  }));
  project.jobs.push(...jobs);
  return { jobs: jobs.map(jobResource), unsupportedFiles: [] };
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

function unescapeXml(text) {
  return Object.entries(XML_ESCAPES)
    .toReversed()
    .reduce((result, [character, escaped]) => result.replaceAll(escaped, character), text);
}

/** Adds the units of a TMX file to a memory. */
function importTmx(memory, tmx) {
  for (const [unit] of tmx.matchAll(/<tu\b[^>]*>[\s\S]*?<\/tu>/g)) {
    const variants = unit.matchAll(/<tuv[^>]*xml:lang="([^"]+)"[^>]*>\s*<seg>([\s\S]*?)<\/seg>/g);
    const texts = Object.fromEntries([...variants].map(([, lang, seg]) => [lang, unescapeXml(seg)]));
    memory.segments.push({ id: randomUUID(), texts });
  }
}

// ---- API ----------------------------------------------------------------------------------------

/** Answers a call below `/projects/{uid}`, or returns undefined for one this mock does not know. */
function routeProject(account, project, call, query, body, req, res) {
  const missing = () => phraseError(res, 404, "ObjectNotFound", "The object was not found");
  switch (call) {
    case "GET v1 ": {
      const { uid, name, sourceLang, targetLangs } = project;
      return send(res, 200, { uid, name, sourceLang, targetLangs });
    }
    case "POST v1 jobs": {
      const created = createJobs(project, req, body);
      return created
        ? send(res, 200, created)
        : phraseError(res, 400, "InvalidLanguage", "The project does not have this language");
    }
    case "GET v2 jobs": {
      const statuses = query.getAll("status");
      const jobs = project.jobs.filter((job) => statuses.includes(job.status));
      return send(res, 200, page(jobs.map(jobResource), query));
    }
    case "POST v1 jobs/segmentsCount": {
      const uids = body.jobs.map((job) => job.uid);
      const jobs = project.jobs.filter((job) => uids.includes(job.uid));
      return send(res, 200, { segmentsCountsResults: jobs.map(segmentCounts) });
    }
  }
  const [verb, jobUid, action = "", requestId] = call
    .match(/^(\w+ v\d) jobs\/([^/]+)(?:\/([^/]+))?(?:\/([^/]+))?$/)
    ?.slice(1) ?? [""];
  const job = project.jobs.find((item) => item.uid === jobUid);
  switch (`${verb} ${action}`) {
    case "GET v1 ":
      return job ? send(res, 200, jobResource(job)) : missing();
    case "PUT v2 targetFile": {
      if (!job) return missing();
      const id = randomUUID();
      targetFiles.set(id, { accountId: account.id, job, looks: 0 });
      return send(res, 200, { asyncRequest: { id } });
    }
    case "GET v2 downloadTargetFile": {
      const written = targetFiles.get(requestId);
      if (!written || written.job !== job || written.looks < 2) return missing();
      // Phrase gives each file once.
      targetFiles.delete(requestId);
      return send(res, 200, job.file ?? "{}", "application/octet-stream");
    }
    default:
      return undefined;
  }
}

async function handleApi(req, res) {
  const url = new URL(req.url, "http://phrase-mock");
  if (req.method === "POST" && url.pathname === `${OAUTH_PREFIX}/token`) {
    return handleToken(req, res);
  }
  // An app has an access token, and a person their own API token.
  const [scheme, value] = (req.headers.authorization ?? "").split(" ");
  const token = grants.get(value);
  const account =
    scheme === "ApiToken"
      ? accountWithToken(value)
      : token?.kind === "access" && accounts.get(token.accountId);
  if (!account || account.mode === "revoked") {
    return phraseError(res, 401, "AuthUnauthorized", "The access token is not valid");
  }
  const path = url.pathname.startsWith(API_PREFIX)
    ? url.pathname.slice(API_PREFIX.length)
    : url.pathname;
  const isFile = req.headers["content-type"] === "application/octet-stream";
  const body =
    req.method === "GET" ? undefined : isFile ? await readText(req) : await readJson(req);
  account.requests.push({
    method: req.method,
    path,
    query: Object.fromEntries(url.searchParams),
    ...(body === undefined ? {} : { body }),
    // An uploaded file's languages and due date are in a header.
    ...(isFile ? { memsource: JSON.parse(req.headers.memsource ?? "{}") } : {}),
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

  if (version === "v1" && collection === "async") {
    const written = targetFiles.get(id) ?? memoryImports.get(id);
    if (!written || written.accountId !== account.id) return missing();
    written.looks += 1;
    return send(res, 200, { id, asyncResponse: written.looks > 1 ? WRITTEN : null });
  }
  if (collection === "projects" && id) {
    const project = account.projects.find((item) => item.uid === id);
    if (!project) return missing();
    const rest = path.split("/").slice(4).map(decodeURIComponent).join("/");
    const projectCall = `${req.method} ${version} ${rest}`;
    const answer = routeProject(account, project, projectCall, url.searchParams, body, req, res);
    if (answer !== undefined) return answer;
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
    case "GET v2 transMemories":
      return send(res, 200, page(account.memories.map(memoryResource), url.searchParams));
    case "GET v1 transMemories :id":
      return memory ? send(res, 200, memoryResource(memory)) : missing();
    case "POST v1 transMemories": {
      const { name, sourceLang, targetLangs } = body;
      account.memories.push({ uid: randomUUID(), name, sourceLang, targetLangs, segments: [] });
      return send(res, 201, memoryResource(account.memories.at(-1)));
    }
    case "POST v2 transMemories :id import": {
      if (!memory) return missing();
      const importId = randomUUID();
      importTmx(memory, body);
      memoryImports.set(importId, { accountId: account.id, looks: 0 });
      return send(res, 200, { asyncRequest: { id: importId } });
    }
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

  const [collection, id, action = "", jobId] = url.pathname
    .split("/")
    .slice(1)
    .map(decodeURIComponent);
  if (collection !== "accounts" || !id) return send(res, 404, { error: "not_found" });
  const call = `${req.method} ${action}`;
  if (call === "PUT ") {
    const { clientId, clientSecret, user, ...data } = await readJson(req);
    const { apiToken, stringsProjects = [] } = data;
    if (!apiToken && (!clientId || !clientSecret || !user)) {
      return send(res, 400, { error: "invalid_account" });
    }
    const { projects = [], termBases = [], memories = [], accessTokenSeconds = 3600 } = data;
    accounts.set(id, {
      id,
      clientId,
      clientSecret,
      user,
      projects: projects.map((project) => ({ ...project, jobs: project.jobs ?? [] })),
      termBases,
      memories,
      accessTokenSeconds,
      apiToken,
      stringsProjects: stringsProjects.map(stringsProject),
      glossaries: [],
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
  if (call === "PUT jobs") {
    const job = account.projects
      .flatMap((project) => project.jobs)
      .find((item) => item.uid === jobId);
    if (!job) return send(res, 404, { error: "unknown_job" });
    const { status, file } = await readJson(req);
    Object.assign(job, { status, ...(file === undefined ? {} : { file }) });
    return send(res, 204);
  }
  if (call === "PUT texts") {
    const { projectId, branch, locale, texts } = await readJson(req);
    const main = account.stringsProjects.find((item) => item.id === projectId);
    const project = main && inBranch(main, branch);
    const found = project && findLocale(project, locale);
    if (!found) return send(res, 404, { error: "unknown_locale" });
    setTexts(project, found, texts);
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

createServer(guard((req, res) => handleStrings(req, res, accountWithToken))).listen(
  STRINGS_PORT,
  () => console.log(`phrase-mock: Phrase Strings on port ${STRINGS_PORT}`),
);

createServer(guard(handleControl)).listen(CONTROL_PORT, () =>
  console.log(`phrase-mock: controls on http://localhost:${CONTROL_PORT}`),
);
