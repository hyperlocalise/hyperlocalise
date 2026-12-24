// Stands in for Smartling's REST APIs (https://api-reference.smartling.com) with the calls behind
// live Smartling projects and the copies of a glossary or a translation memory:
// - The sign-in with a user identifier and a user secret, which answers a token.
// - An account's projects, with their files and source strings.
// - The account's glossaries, downloaded as TBX, and its translation memories with their entries.
//
// - docker/mock-gateway-e2e answers at the real https://api.smartling.com and passes each call on to
//   port 4181.
// - Tests use the control API on plain HTTP port 4180. `id` is the account's UID:
//     PUT    /accounts/{id}           load { userIdentifier, userSecret, projects, glossaries,
//                                     memories }, back to "normal"
//     PUT    /accounts/{id}/mode      { "mode": "normal" | "fail" | "revoked" }
//     GET    /accounts/{id}/requests  every request of the account, oldest first
//     DELETE /accounts/{id}           forget the account
//   "fail": every call answers 503, as in an outage. "revoked": Smartling refuses the user secret and
//   the tokens made with it, as after somebody deleted the token in Smartling.
// - A call that is not listed here gets 404 and is logged and recorded.
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";

const API_PORT = 4181;
const CONTROL_PORT = 4180;
const CHANGED_AT = "2026-12-01T00:00:00Z";
const TOKEN_SECONDS = 480;
const MODES = new Set(["normal", "fail", "revoked"]);

/** accountUid -> { uid, userIdentifier, userSecret, projects, glossaries, memories, mode, requests } */
const accounts = new Map();

/** Access token -> accountUid. */
const tokens = new Map();

function send(res, status, body) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(body === undefined ? "" : JSON.stringify(body));
}

/** Smartling puts what it answers in an envelope. */
function success(res, data) {
  send(res, 200, { response: { code: "SUCCESS", data } });
}

function smartlingError(res, status, code, message) {
  send(res, status, { response: { code, errors: [{ key: null, message, details: null }] } });
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      const text = Buffer.concat(chunks).toString("utf8");
      if (!text) return resolve({});
      try {
        resolve(JSON.parse(text));
      } catch (error) {
        reject(error);
      }
    });
    req.on("error", reject);
  });
}

/** One page of a list, with the number of all its items. */
function page(items, query) {
  const offset = Number(query.get("offset") ?? 0);
  const limit = Number(query.get("limit") ?? 100);
  return { totalCount: items.length, items: items.slice(offset, offset + limit) };
}

// ---- Smartling data -----------------------------------------------------------------------------

function projectSummary(account, project) {
  return {
    accountUid: account.uid,
    projectId: project.id,
    projectName: project.name,
    sourceLocaleId: project.sourceLocale,
    archived: false,
    projectTypeCode: "APPLICATION_RESOURCES",
  };
}

/** The project itself also names its languages, which the account's list leaves out. */
function projectDetails(account, project) {
  return {
    ...projectSummary(account, project),
    sourceLocaleDescription: project.sourceLocale,
    targetLocales: project.targetLocales.map((localeId) => ({
      localeId,
      description: localeId,
      enabled: true,
    })),
  };
}

function fileResource(file) {
  return {
    fileUri: file.uri,
    fileType: file.type ?? "json",
    lastUploaded: CHANGED_AT,
    created: CHANGED_AT,
    hasInstructions: false,
  };
}

function sourceString(file, string) {
  return {
    hashcode: string.hashcode,
    stringText: string.text,
    parsedStringText: string.text,
    stringVariant: string.key,
    keys: [{ key: string.key, fileUri: file.uri }],
  };
}

function glossaryResource(account, glossary) {
  return {
    accountUid: account.uid,
    glossaryUid: glossary.uid,
    glossaryName: glossary.name,
    description: "",
    localeIds: glossary.localeIds,
    archived: false,
    createdDate: CHANGED_AT,
    modifiedDate: CHANGED_AT,
  };
}

function memoryResource(memory) {
  return {
    translationMemoryUid: memory.uid,
    name: memory.name,
    sourceLocaleId: memory.sourceLocale,
    localeIds: memory.localeIds,
  };
}

/** An entry with its texts in the asked languages, or in all of them. */
function memoryEntry(memory, entry, localeIds) {
  const { [memory.sourceLocale]: sourceText, ...texts } = entry.texts;
  return {
    entryUid: entry.uid,
    sourceLocaleId: memory.sourceLocale,
    sourceText,
    translations: Object.entries(texts)
      .filter(([localeId]) => localeIds.length === 0 || localeIds.includes(localeId))
      .map(([targetLocaleId, translationText]) => ({ targetLocaleId, translationText })),
  };
}

const XML_ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };

function xml(text) {
  return text.replace(/[&<>"]/g, (character) => XML_ESCAPES[character]);
}

/** The glossary as TBX version 3, which is what the app asks for. */
function glossaryTbx(glossary, localeIds) {
  const concepts = glossary.entries.map((entry) => {
    const languages = localeIds
      .filter((localeId) => entry.terms[localeId])
      .map(
        (localeId) =>
          `<langSec xml:lang="${xml(localeId)}"><termSec><term>${xml(entry.terms[localeId])}</term></termSec></langSec>`,
      );
    const definition = entry.definition
      ? `<descrip type="definition">${xml(entry.definition)}</descrip>`
      : "";
    return `<conceptEntry id="${xml(entry.uid)}">${definition}${languages.join("")}</conceptEntry>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<tbx style="dca" type="TBX-Core" xml:lang="${xml(localeIds[0])}" xmlns="urn:iso:std:iso:30042:ed-2">
<tbxHeader><fileDesc><sourceDesc><p>${xml(glossary.name)}</p></sourceDesc></fileDesc></tbxHeader>
<text><body>${concepts.join("\n")}</body></text>
</tbx>
`;
}

// ---- API ----------------------------------------------------------------------------------------

async function authenticate(req, res) {
  const { userIdentifier, userSecret } = await readJson(req);
  const account = [...accounts.values()].find((item) => item.userIdentifier === userIdentifier);
  // The secret stays out of the record.
  account?.requests.push({ method: req.method, path: "/auth-api/v2/authenticate", query: {} });
  if (account?.mode === "fail") {
    return smartlingError(res, 503, "GENERAL_ERROR", "Smartling is down for maintenance");
  }
  if (!account || account.mode === "revoked" || account.userSecret !== userSecret) {
    return smartlingError(res, 401, "AUTHENTICATION_ERROR", "HTTP 401 Unauthorized");
  }
  const accessToken = `smartling-${randomUUID()}`;
  tokens.set(accessToken, account.uid);
  return success(res, {
    accessToken,
    refreshToken: `smartling-refresh-${randomUUID()}`,
    expiresIn: TOKEN_SECONDS,
    refreshExpiresIn: TOKEN_SECONDS * 2,
    tokenType: "Bearer",
  });
}

const notFound = Symbol("not found");

/** Answers with what the call reads, `notFound`, or undefined for a call this mock does not know. */
function readResource(account, method, path, query) {
  const [api, version, scope, id, ...rest] = path.split("/").slice(1).map(decodeURIComponent);
  const call = `${method} ${api}/${version}/${scope} ${rest.map((part, index) => (index % 2 ? ":id" : part)).join("/")}`;

  if (scope === "accounts") {
    if (id !== account.uid) return notFound;
    const [, resourceUid] = rest;
    const memory = account.memories.find((item) => item.uid === resourceUid);
    const glossary = account.glossaries.find((item) => item.uid === resourceUid);
    switch (call) {
      case "GET accounts-api/v2/accounts projects":
        return page(
          account.projects.map((project) => projectSummary(account, project)),
          query,
        );
      case "GET glossary-api/v2/accounts glossaries":
        return page(
          account.glossaries.map((item) => glossaryResource(account, item)),
          query,
        );
      case "GET glossary-api/v3/accounts glossaries/:id":
        return glossary ? glossaryResource(account, glossary) : notFound;
      case "GET translation-memory-api/v2/accounts translation-memories":
        return page(account.memories.map(memoryResource), query);
      case "GET translation-memory-api/v2/accounts translation-memories/:id/entries":
        if (!memory) return notFound;
        return page(
          memory.entries.map((entry) =>
            memoryEntry(memory, entry, query.getAll("targetLocaleIds")),
          ),
          query,
        );
      default:
        return undefined;
    }
  }

  if (scope !== "projects") return undefined;
  const project = account.projects.find((item) => item.id === id);
  if (!project) return notFound;
  const file = project.files.find((item) => item.uri === query.get("fileUri"));
  switch (call) {
    case "GET projects-api/v2/projects ":
      return projectDetails(account, project);
    case "GET files-api/v2/projects files/:id":
      return rest[1] === "list" ? page(project.files.map(fileResource), query) : undefined;
    case "GET strings-api/v2/projects source-strings":
      if (!file) return notFound;
      return page(
        file.strings.map((string) => sourceString(file, string)),
        query,
      );
    case "GET jobs-api/v3/projects jobs":
      return page([], query);
    default:
      return undefined;
  }
}

const GLOSSARY_DOWNLOAD = /^\/glossary-api\/v3\/accounts\/([^/]+)\/glossaries\/([^/]+)\/entries\/download$/;

async function handleApi(req, res) {
  const url = new URL(req.url, "http://smartling-mock");
  if (req.method === "POST" && url.pathname === "/auth-api/v2/authenticate") {
    return authenticate(req, res);
  }
  const token = (req.headers.authorization ?? "").replace(/^Bearer /, "");
  const account = accounts.get(tokens.get(token));
  if (!account || account.mode === "revoked") {
    return smartlingError(res, 401, "AUTHENTICATION_ERROR", "Invalid access token");
  }
  const body = req.method === "GET" ? undefined : await readJson(req);
  const query = Object.fromEntries(url.searchParams);
  account.requests.push({
    method: req.method,
    path: url.pathname,
    query,
    ...(body === undefined ? {} : { body }),
  });
  if (account.mode === "fail") {
    return smartlingError(res, 503, "GENERAL_ERROR", "Smartling is down for maintenance");
  }

  const download = req.method === "POST" && url.pathname.match(GLOSSARY_DOWNLOAD);
  if (download) {
    const glossary = account.glossaries.find((item) => item.uid === download[2]);
    if (!glossary) return smartlingError(res, 404, "NOT_FOUND_ERROR", "Glossary not found");
    res.writeHead(200, { "content-type": "application/octet-stream" });
    return res.end(glossaryTbx(glossary, body.localeIds ?? glossary.localeIds));
  }

  const data = readResource(account, req.method, url.pathname, url.searchParams);
  if (data === undefined || data === notFound) {
    if (data === undefined) {
      console.error(`smartling-mock: no answer for ${req.method} ${url.pathname}${url.search}`);
    }
    return smartlingError(res, 404, "NOT_FOUND_ERROR", "The resource was not found");
  }
  return success(res, data);
}

// ---- Control API --------------------------------------------------------------------------------

async function handleControl(req, res) {
  const url = new URL(req.url, "http://localhost");
  if (req.method === "GET" && url.pathname === "/health") return send(res, 200, { ok: true });

  const [collection, id, action = ""] = url.pathname.split("/").slice(1).map(decodeURIComponent);
  if (collection !== "accounts" || !id) return send(res, 404, { error: "not_found" });
  const call = `${req.method} ${action}`;
  if (call === "PUT ") {
    const { userIdentifier, userSecret, ...data } = await readJson(req);
    if (!userIdentifier || !userSecret) return send(res, 400, { error: "invalid_account" });
    const { projects = [], glossaries = [], memories = [] } = data;
    accounts.set(id, {
      uid: id,
      userIdentifier,
      userSecret,
      projects,
      glossaries,
      memories,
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
      console.error("smartling-mock:", error);
      if (!res.headersSent) send(res, 400, { error: "bad_request" });
    });
  };
}

createServer(guard(handleApi)).listen(API_PORT, () =>
  console.log(`smartling-mock: API on port ${API_PORT}`),
);

createServer(guard(handleControl)).listen(CONTROL_PORT, () =>
  console.log(`smartling-mock: controls on http://localhost:${CONTROL_PORT}`),
);
