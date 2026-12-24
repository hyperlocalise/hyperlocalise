// Stands in for Lokalise: its OAuth server (https://app.lokalise.com/oauth2) and its API v2
// (https://developers.lokalise.com/reference) with the calls behind live Lokalise projects:
// - Projects with their languages, keys, translations, key comments and tasks. The app writes
//   translations and comments, and the next read shows them.
// - The OAuth sign-in: the page where a person agrees, and the tokens for the code it hands out.
//   Lokalise is asked for a new access token with the refresh token.
//
// - docker/mock-gateway-e2e answers at the real https://app.lokalise.com and
//   https://api.lokalise.com, and passes each call on to port 4211. The app has no setting for the
//   first, so tests use the real names.
// - Tests use the control API on plain HTTP port 4210. An account is a person in Lokalise with one
//   OAuth app; `id` is any name a test chooses:
//     PUT    /accounts/{id}           load { clientId, clientSecret, user, projects,
//                                     accessTokenSeconds }, back to "normal"
//     PUT    /accounts/{id}/mode      { "mode": "normal" | "fail" | "revoked" }
//     PUT    /accounts/{id}/translations  { projectId, keyId, languageIso, translation }: a change
//                                     somebody makes in Lokalise itself
//     GET    /accounts/{id}/projects  the projects as Lokalise holds them now
//     GET    /accounts/{id}/requests  every API and token request of the account, oldest first,
//                                     with the body of each write
//     DELETE /accounts/{id}           forget the account
//   "fail": every API call answers 503, as in an outage. "revoked": the person took the app's access
//   away in Lokalise, so its tokens are refused.
// - The browser is outside the stack, so tests send the sign-in page to
//   http://localhost:4210/oauth2/auth with `account` added. It agrees at once.
// - A call that is not listed here gets 404 and is logged and recorded.
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";

const API_PORT = 4211;
const CONTROL_PORT = 4210;
const API_PREFIX = "/api2";
const CHANGED_AT = "2026-12-01 00:00:00 (Etc/UTC)";
const CHANGED_AT_TIMESTAMP = 1_796_083_200;
const PLATFORMS = ["ios", "android", "web", "other"];
const MODES = new Set(["normal", "fail", "revoked"]);

/** id -> { id, clientId, clientSecret, user, projects, accessTokenSeconds, mode, requests } */
const accounts = new Map();

/** Codes and tokens the OAuth server handed out -> { accountId, kind, redirectUri }. */
const grants = new Map();

/** Ids of the comments the app adds. Far above the ids tests choose. */
let nextId = 1_000_000_000;

function send(res, status, body, headers = {}) {
  res.writeHead(status, { "content-type": "application/json", ...headers });
  res.end(body === undefined ? "" : JSON.stringify(body));
}

function lokaliseError(res, status, message) {
  send(res, status, { error: { message, code: status } });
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

// ---- OAuth --------------------------------------------------------------------------------------

function grant(account, kind, extra = {}) {
  const value = `lokalise-${kind}-${randomUUID()}`;
  grants.set(value, { accountId: account.id, kind, ...extra });
  return value;
}

/** The page where a person agrees. It sends them back with a code, or with why it can't. */
function authorize(url, res) {
  const account = accounts.get(url.searchParams.get("account"));
  const redirectUri = url.searchParams.get("redirect_uri");
  if (!account || !redirectUri || url.searchParams.get("response_type") !== "code") {
    return send(res, 400, { error: "invalid_request" });
  }
  const back = new URL(redirectUri);
  back.searchParams.set("state", url.searchParams.get("state") ?? "");
  if (url.searchParams.get("client_id") !== account.clientId) {
    back.searchParams.set("error", "unauthorized_client");
  } else {
    back.searchParams.set("code", grant(account, "code", { redirectUri }));
  }
  res.writeHead(302, { location: back.toString() });
  return res.end();
}

async function handleToken(req, res) {
  const body = await readJson(req);
  const refresh = body.grant_type === "refresh_token";
  const used = grants.get(refresh ? body.refresh_token : body.code);
  const account = used && accounts.get(used.accountId);
  const kind = refresh ? "refresh" : "code";
  if (!account || used.kind !== kind) return send(res, 400, { error: "invalid_grant" });

  account.requests.push({
    method: req.method,
    path: "/oauth2/token",
    query: {},
    body: { grant_type: body.grant_type },
  });
  if (body.client_id !== account.clientId || body.client_secret !== account.clientSecret) {
    return send(res, 401, { error: "invalid_client" });
  }
  if (account.mode === "revoked") return send(res, 400, { error: "invalid_grant" });
  if (!refresh) {
    // A code works once, and only for the address it was made for.
    grants.delete(body.code);
    if (body.redirect_uri !== used.redirectUri) return send(res, 400, { error: "invalid_grant" });
  }
  return send(res, 200, {
    access_token: grant(account, "access"),
    // Lokalise keeps the refresh token, so it names one only the first time.
    ...(refresh ? {} : { refresh_token: grant(account, "refresh") }),
    token_type: "Bearer",
    expires_in: account.accessTokenSeconds,
  });
}

// ---- Lokalise data ------------------------------------------------------------------------------

function projectResource(project) {
  const [base] = project.languages;
  return {
    project_id: project.id,
    project_type: "localization_files",
    name: project.name,
    description: "",
    created_at: CHANGED_AT,
    created_at_timestamp: CHANGED_AT_TIMESTAMP,
    created_by: 1,
    created_by_email: "e2e@lokalise-mock.test",
    team_id: 1,
    base_language_id: base.id,
    base_language_iso: base.iso,
  };
}

function languageResource(language) {
  return { lang_id: language.id, lang_iso: language.iso, lang_name: language.iso, is_rtl: false };
}

/** Lokalise writes a name for each platform, also when they are all the same. */
function perPlatform(value, platforms = PLATFORMS) {
  return Object.fromEntries(
    PLATFORMS.map((platform) => [platform, platforms.includes(platform) ? value : ""]),
  );
}

/** Lokalise answers the forms of a plural key as JSON in a string. */
function textOf(translation) {
  return typeof translation === "string" ? translation : JSON.stringify(translation);
}

function translationResource(project, key, language) {
  const held = key.translations[language.iso];
  return {
    translation_id: key.id * 100 + project.languages.indexOf(language),
    key_id: key.id,
    language_iso: language.iso,
    translation: held ? textOf(held.text) : "",
    modified_by: 1,
    modified_by_email: "e2e@lokalise-mock.test",
    modified_at: CHANGED_AT,
    modified_at_timestamp: CHANGED_AT_TIMESTAMP,
    is_reviewed: held?.reviewed ?? false,
    reviewed_by: 0,
    is_unverified: held?.unverified ?? false,
    words: 1,
  };
}

function keyResource(project, key, query) {
  const languageIds = query.get("filter_translation_lang_ids")?.split(",");
  return {
    key_id: key.id,
    created_at: CHANGED_AT,
    created_at_timestamp: CHANGED_AT_TIMESTAMP,
    key_name: perPlatform(key.name),
    filenames: perPlatform(key.file, [key.platform]),
    description: key.description ?? "",
    platforms: [key.platform],
    tags: [],
    is_plural: key.plural,
    plural_name: "",
    is_hidden: false,
    is_archived: false,
    context: "",
    modified_at: CHANGED_AT,
    modified_at_timestamp: CHANGED_AT_TIMESTAMP,
    translations_modified_at: CHANGED_AT,
    translations_modified_at_timestamp: CHANGED_AT_TIMESTAMP,
    ...(query.get("include_translations") === "1"
      ? {
          translations: project.languages
            .filter((language) => !languageIds || languageIds.includes(String(language.id)))
            .map((language) => translationResource(project, key, language)),
        }
      : {}),
  };
}

function commentResource(account, comment) {
  return {
    comment_id: comment.id,
    key_id: comment.keyId,
    comment: comment.text,
    added_by: account.user.id,
    added_by_email: account.user.email,
    added_at: CHANGED_AT,
    added_at_timestamp: CHANGED_AT_TIMESTAMP,
  };
}

/** One page of a list, `page` and `limit` in the query, with the counts Lokalise puts in headers. */
function sendPage(res, items, query, field, extra = {}) {
  const limit = Number(query.get("limit") ?? 100);
  const page = Number(query.get("page") ?? 1);
  return send(
    res,
    200,
    { ...extra, [field]: items.slice((page - 1) * limit, page * limit) },
    {
      "x-pagination-total-count": String(items.length),
      "x-pagination-page": String(page),
      "x-pagination-limit": String(limit),
      "x-pagination-page-count": String(Math.ceil(items.length / limit)),
    },
  );
}

function listKeys(project, query, res) {
  const matches = {
    filter_key_ids: (key, wanted) => wanted.includes(String(key.id)),
    filter_platforms: (key, wanted) => wanted.includes(key.platform),
    filter_filenames: (key, wanted) => wanted.includes(key.file),
  };
  const keys = project.keys
    .filter((key) =>
      Object.entries(matches).every(
        ([name, match]) => !query.has(name) || match(key, query.get(name).split(",")),
      ),
    )
    .map((key) => keyResource(project, key, query));
  if (query.get("pagination") !== "cursor") {
    return sendPage(res, keys, query, "keys", { project_id: project.id });
  }
  const limit = Number(query.get("limit") ?? 100);
  const start = Number(query.get("cursor") || 0);
  const next = start + limit < keys.length ? { "x-pagination-next-cursor": `${start + limit}` } : {};
  return send(
    res,
    200,
    { project_id: project.id, keys: keys.slice(start, start + limit) },
    next,
  );
}

/** Why Lokalise would refuse this translation, or null. */
function translationProblem(project, key, { language_iso: iso, translation }) {
  if (!project.languages.some((language) => language.iso === iso)) return "Unknown language_iso";
  // "Pass as an object, in case it includes plural forms and is_plural is true."
  const isForms = typeof translation === "object" && translation !== null;
  if (key.plural !== isForms) {
    return key.plural ? "translation must hold the plural forms" : "translation must be a string";
  }
  return null;
}

/** Saves what it can and lists the keys it refused beside them, with a 200, as Lokalise does. */
function updateKeys(project, body, res) {
  if (!Array.isArray(body.keys)) return lokaliseError(res, 400, "Invalid `keys` parameter");
  const keys = [];
  const errors = [];
  for (const change of body.keys) {
    const key = project.keys.find((item) => item.id === change.key_id);
    const translations = change.translations ?? [];
    const problem = key
      ? translations.map((item) => translationProblem(project, key, item)).find(Boolean)
      : "Key not found";
    if (problem) {
      errors.push({ message: problem, code: 400, key: { key_id: change.key_id } });
      continue;
    }
    for (const item of translations) {
      key.translations[item.language_iso] = {
        text: item.translation,
        reviewed: item.is_reviewed ?? false,
        unverified: item.is_unverified ?? false,
      };
    }
    keys.push(keyResource(project, key, new URLSearchParams({ include_translations: "1" })));
  }
  return send(res, 200, { project_id: project.id, keys, errors });
}

function addComments(account, project, key, body, res) {
  const texts = (body.comments ?? []).map(({ comment }) => comment);
  if (texts.length === 0 || texts.some((text) => typeof text !== "string" || !text.trim())) {
    return lokaliseError(res, 400, "Invalid `comments` parameter");
  }
  const added = texts.map((text) => ({ id: nextId++, keyId: key.id, text }));
  project.comments.push(...added);
  return send(res, 200, {
    project_id: project.id,
    comments: added.map((comment) => commentResource(account, comment)),
  });
}

/** Answers a call below `/projects/{id}`. `path` is the rest, such as `/keys`. */
function routeProject(account, project, method, path, query, body, res) {
  const inProject = { project_id: project.id };
  switch (`${method} ${path}`) {
    case "GET ":
      return send(res, 200, projectResource(project));
    case "GET /languages":
      return sendPage(res, project.languages.map(languageResource), query, "languages", inProject);
    case "GET /contributors/me":
      return send(res, 200, {
        ...inProject,
        contributor: {
          user_id: account.user.id,
          email: account.user.email,
          fullname: account.user.name,
          is_admin: true,
          is_reviewer: true,
          languages: [],
        },
      });
    case "GET /keys":
      return listKeys(project, query, res);
    case "PUT /keys":
      return updateKeys(project, body, res);
    case "GET /tasks":
    case "GET /screenshots":
      return sendPage(res, [], query, path.slice(1), inProject);
    case "GET /glossary-terms":
      return send(res, 200, { data: [], meta: { count: 0, limit: 500, cursor: null } });
  }

  const match = path.match(/^\/keys\/(\d+)\/comments$/);
  if (match) {
    const key = project.keys.find((item) => String(item.id) === match[1]);
    if (!key) return lokaliseError(res, 404, "Not Found");
    if (method === "POST") return addComments(account, project, key, body, res);
    if (method === "GET") {
      const comments = project.comments
        .filter(({ keyId }) => keyId === key.id)
        .map((comment) => commentResource(account, comment));
      return sendPage(res, comments, query, "comments", inProject);
    }
  }
  return noRoute(method, `/projects/${project.id}${path}`, res);
}

// ---- Routes -------------------------------------------------------------------------------------

function noRoute(method, path, res) {
  console.log(`lokalise-mock: no route for ${method} ${path}`);
  return lokaliseError(res, 404, "Not Found");
}

async function handleApi(req, res) {
  const url = new URL(req.url ?? "/", "https://api.lokalise.com");
  if (url.pathname === "/oauth2/token" && req.method === "POST") return handleToken(req, res);
  if (!url.pathname.startsWith(`${API_PREFIX}/`)) return noRoute(req.method, url.pathname, res);

  const token = (req.headers.authorization ?? "").replace(/^Bearer\s+/i, "");
  const used = grants.get(token);
  const account = used?.kind === "access" ? accounts.get(used.accountId) : undefined;
  if (!account) return lokaliseError(res, 401, "Invalid `X-Api-Token` header");

  const path = url.pathname.slice(API_PREFIX.length);
  const request = { method: req.method, path, query: Object.fromEntries(url.searchParams) };
  account.requests.push(request);
  const body = await readJson(req);
  if (req.method !== "GET") request.body = body;
  if (account.mode === "revoked") return lokaliseError(res, 401, "Invalid `X-Api-Token` header");
  if (account.mode === "fail") return lokaliseError(res, 503, "Service Unavailable");

  if (path === "/projects" && req.method === "GET") {
    return sendPage(res, account.projects.map(projectResource), url.searchParams, "projects");
  }
  const match = path.match(/^\/projects\/([^/]+)(\/.*)?$/);
  if (!match) return noRoute(req.method, path, res);
  const id = decodeURIComponent(match[1]);
  const project = account.projects.find((item) => item.id === id);
  if (!project) return lokaliseError(res, 404, "Not Found");
  return routeProject(account, project, req.method, match[2] ?? "", url.searchParams, body, res);
}

// ---- Test controls ------------------------------------------------------------------------------

async function handleControl(req, res) {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (url.pathname === "/health") return send(res, 200, { ok: true });
  if (url.pathname === "/oauth2/auth") return authorize(url, res);

  const match = url.pathname.match(
    /^\/accounts\/([^/]+)(?:\/(mode|translations|projects|requests))?$/,
  );
  if (!match) return send(res, 404, { error: "not_found" });
  const id = decodeURIComponent(match[1]);
  const call = `${req.method} ${match[2] ?? ""}`;

  if (call === "PUT ") {
    const body = await readJson(req);
    accounts.set(id, {
      id,
      clientId: body.clientId,
      clientSecret: body.clientSecret,
      user: body.user,
      accessTokenSeconds: body.accessTokenSeconds ?? 3600,
      projects: (body.projects ?? []).map((project) => ({
        ...project,
        comments: [],
        keys: (project.keys ?? []).map((key) => ({
          ...key,
          platform: key.platform ?? "web",
          plural: key.plural ?? false,
          translations: key.translations ?? {},
        })),
      })),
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
  if (call === "PUT translations") {
    const { projectId, keyId, languageIso, translation } = await readJson(req);
    const key = account.projects
      .find((project) => project.id === projectId)
      ?.keys.find((item) => item.id === keyId);
    if (!key) return send(res, 404, { error: "unknown_key" });
    key.translations[languageIso] = translation;
    return send(res, 204);
  }
  if (call === "GET projects") return send(res, 200, { projects: account.projects });
  if (call === "GET requests") return send(res, 200, { requests: account.requests });
  return send(res, 405, { error: "method_not_allowed" });
}

function guard(handler) {
  return (req, res) => {
    Promise.resolve(handler(req, res)).catch((error) => {
      console.error("lokalise-mock:", error);
      if (!res.headersSent) send(res, 400, { error: "bad_request" });
    });
  };
}

createServer(guard(handleApi)).listen(API_PORT, () =>
  console.log(`lokalise-mock: API on port ${API_PORT}`),
);

createServer(guard(handleControl)).listen(CONTROL_PORT, () =>
  console.log(`lokalise-mock: controls on http://localhost:${CONTROL_PORT}`),
);
