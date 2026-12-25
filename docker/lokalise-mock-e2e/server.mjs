// Stands in for Lokalise: its OAuth server (https://app.lokalise.com/oauth2) and its API v2
// (https://developers.lokalise.com/reference) with the calls behind live Lokalise projects:
// - Projects with their languages, keys, translations, key comments and tasks. The app writes
//   translations and comments, and the next read shows them.
// - Files: an uploaded JSON file is read in the background into keys, and a download is a ZIP archive
//   with a JSON file for each asked language.
// - The OAuth sign-in: the page where a person agrees, and the tokens for the code it hands out.
//   Lokalise is asked for a new access token with the refresh token.
// - For `hl lokalise` and `hl sync`, new keys, a person's own API token, project branches and glossary terms.
//
// - docker/mock-gateway-e2e answers at the real https://app.lokalise.com and
//   https://api.lokalise.com, and passes each call on to port 4211. The app has no setting for the
//   first, so tests use the real names.
// - Tests use the control API on plain HTTP port 4210. An account is a person in Lokalise with one
//   OAuth app; `id` is any name a test chooses:
//     PUT    /accounts/{id}           load { clientId, clientSecret, user, projects, apiToken,
//                                     accessTokenSeconds }, back to "normal"
//     PUT    /accounts/{id}/mode      { "mode": "normal" | "fail" | "revoked" }
//     PUT    /accounts/{id}/translations  { projectId, keyId, languageIso, translation }: a change
//                                     somebody makes in Lokalise itself
//     PUT    /accounts/{id}/tasks/{taskId}  { status }: people finish a task
//     GET    /accounts/{id}/projects  the projects as Lokalise holds them now
//     GET    /accounts/{id}/requests  every API and token request of the account, oldest first,
//                                     with the body of each write
//     DELETE /accounts/{id}           forget the account
//   "fail": every API call answers 503, as in an outage. "revoked": the person took the app's access
//   away in Lokalise, so its tokens are refused.
// - The browser is outside the stack, so tests send the sign-in page to
//   http://localhost:4210/oauth2/auth with `account` added. It agrees at once.
// - Tokens hold the scopes the app asked for, and calls on files, processes and new tasks answer 403
//   without theirs. A person's own API token can do everything.
// - A branch starts as a copy of its project. Calls name it as `{projectId}:{branch}`.
// - A call that is not listed here gets 404 and is logged and recorded.
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { crc32 } from "node:zlib";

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

/** Archives to download -> their bytes. */
const bundles = new Map();

/** Ids of the comments, keys and tasks the app adds. Far above the ids tests choose. */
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
    back.searchParams.set(
      "code",
      grant(account, "code", { redirectUri, scopes: url.searchParams.get("scope") ?? "" }),
    );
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
    access_token: grant(account, "access", { scopes: used.scopes }),
    // Lokalise keeps the refresh token, so it names one only the first time.
    ...(refresh ? {} : { refresh_token: grant(account, "refresh", { scopes: used.scopes }) }),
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

/** Makes keys. Lokalise refuses a name that the project has, and lists it with a 200. */
function createKeys(project, body, res) {
  if (!Array.isArray(body.keys)) return lokaliseError(res, 400, "Invalid `keys` parameter");
  const keys = [];
  const errors = [];
  for (const item of body.keys) {
    const key = {
      id: nextId++,
      name: item.key_name,
      file: "",
      platform: item.platforms?.[0],
      plural: item.is_plural ?? false,
      description: item.description,
      translations: {},
    };
    const translations = item.translations ?? [];
    const problem = !PLATFORMS.includes(key.platform)
      ? "Invalid `platforms` parameter"
      : project.keys.some(({ name }) => name === key.name)
        ? "This key name is already taken"
        : translations.map((text) => translationProblem(project, key, text)).find(Boolean);
    if (problem) {
      errors.push({ message: problem, code: 400, key_name: perPlatform(key.name) });
      continue;
    }
    for (const { language_iso: iso, translation } of translations) {
      key.translations[iso] = { text: translation };
    }
    project.keys.push(key);
    keys.push(keyResource(project, key, new URLSearchParams({ include_translations: "1" })));
  }
  return send(res, 200, { project_id: project.id, keys, errors });
}

/**
 * Saves what it can and lists the keys it refused beside them, with a 200, as Lokalise does. `platforms`
 * and `key_name` replace what the key has.
 */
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
    key.platform = change.platforms?.[0] ?? key.platform;
    key.name = change.key_name ?? key.name;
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

// ---- Files and tasks ----------------------------------------------------------------------------

/** The scope Lokalise asks for on the calls behind a task for a file. */
function neededScope(method, path) {
  if (path.endsWith("/files/upload")) return "write_files";
  if (path.endsWith("/files/download")) return "read_files";
  if (path.includes("/processes/")) return "read_background_processes";
  return method === "POST" && path.endsWith("/tasks") ? "write_tasks" : null;
}

/** Reads an uploaded file into keys. A key the project has keeps its translations. */
function importFile(project, { data, filename, lang_iso: iso, distinguish_by_file: byFile }) {
  const strings = JSON.parse(Buffer.from(data, "base64").toString("utf8"));
  for (const [name, text] of Object.entries(strings)) {
    let key = project.keys.find(
      (item) => item.name === name && (!byFile || item.file === filename),
    );
    if (!key) {
      key = {
        id: nextId++,
        name,
        file: filename,
        platform: "web",
        plural: false,
        translations: {},
      };
      project.keys.push(key);
    }
    key.translations[iso] = { text };
  }
}

function startUpload(project, body, res) {
  const process = { process_id: randomUUID(), type: "file-import", status: "queued", message: "" };
  project.processes.push({ process, body });
  return send(res, 202, { project_id: project.id, process });
}

/** The first look finds an upload at work, and the second finds it over. */
function readProcess(project, id, res) {
  const upload = project.processes.find((item) => item.process.process_id === id);
  if (!upload) return lokaliseError(res, 404, "Not Found");
  if (upload.process.status === "queued") {
    upload.process.status = "running";
  } else if (upload.process.status === "running") {
    try {
      importFile(project, upload.body);
      upload.process.status = "finished";
    } catch {
      Object.assign(upload.process, { status: "failed", message: "The file is not valid JSON" });
    }
  }
  return send(res, 200, { project_id: project.id, process: upload.process });
}

/** A ZIP archive that stores its files without compression. */
function zip(files) {
  const parts = [];
  const directory = [];
  let offset = 0;
  for (const [name, text] of files) {
    const [nameBytes, data] = [Buffer.from(name), Buffer.from(text)];
    // From "version needed" to "extra field length", the same in both kinds of header.
    const common = Buffer.alloc(26);
    common.writeUInt16LE(20, 0);
    common.writeUInt32LE(crc32(data), 10);
    common.writeUInt32LE(data.length, 14);
    common.writeUInt32LE(data.length, 18);
    common.writeUInt16LE(nameBytes.length, 22);
    const place = Buffer.alloc(14);
    place.writeUInt32LE(offset, 10);
    const entry = Buffer.concat([Buffer.from("PK\x03\x04"), common, nameBytes, data]);
    parts.push(entry);
    directory.push(Buffer.from("PK\x01\x02"), Buffer.from([20, 0]), common, place, nameBytes);
    offset += entry.length;
  }
  const central = Buffer.concat(directory);
  const end = Buffer.alloc(18);
  end.writeUInt16LE(files.length, 4);
  end.writeUInt16LE(files.length, 6);
  end.writeUInt32LE(central.length, 8);
  end.writeUInt32LE(offset, 12);
  return Buffer.concat([...parts, central, Buffer.from("PK\x05\x06"), end]);
}

function downloadFiles(project, body, res) {
  const { filter_filenames: filenames, bundle_structure: structure = "%LANG_ISO%.%FORMAT%" } = body;
  const files = body.filter_langs.map((iso) => {
    const strings = project.keys
      .filter((key) => (!filenames || filenames.includes(key.file)) && key.translations[iso]?.text)
      .map((key) => [key.name, key.translations[iso].text]);
    const name = structure.replace("%LANG_ISO%", iso).replace("%FORMAT%", body.format ?? "json");
    return [name, JSON.stringify(Object.fromEntries(strings))];
  });
  const path = `/bundles/${randomUUID()}.zip`;
  bundles.set(path, zip(files));
  return send(res, 200, { project_id: project.id, bundle_url: `https://api.lokalise.com${path}` });
}

function taskResource(project, task) {
  const languages = task.languages.map(({ language_iso: iso, users = [] }) => {
    const keys = project.keys.filter((key) => task.keys.includes(key.id));
    const translated = keys.filter((key) => key.translations[iso]?.text).length;
    return {
      language_iso: iso,
      status: task.status,
      progress: keys.length === 0 ? 0 : Math.round((translated / keys.length) * 100),
      users: users.map((id) => ({ user_id: id })),
      keys: task.keys,
      keys_count: keys.length,
    };
  });
  const due = task.due_date ? Date.parse(`${task.due_date.replace(" ", "T")}Z`) / 1000 : null;
  return {
    task_id: task.id,
    title: task.title,
    description: task.description ?? "",
    status: task.status,
    task_type: "translation",
    due_date: task.due_date ? `${task.due_date} (Etc/UTC)` : null,
    due_date_timestamp: due,
    keys_count: task.keys.length,
    languages,
  };
}

function createTask(project, body, res) {
  const unknown = body.keys.some((id) => !project.keys.some((key) => key.id === id));
  if (!body.title || unknown) return lokaliseError(res, 400, "Invalid `keys` parameter");
  const task = { ...body, id: nextId++, status: "created" };
  project.tasks.push(task);
  return send(res, 200, { project_id: project.id, task: taskResource(project, task) });
}

// ---- Branches and glossaries --------------------------------------------------------------------

function branchResource({ id, name }) {
  return {
    branch_id: id,
    name,
    created_at: CHANGED_AT,
    created_at_timestamp: CHANGED_AT_TIMESTAMP,
    created_by: 1,
    created_by_email: "e2e@lokalise-mock.test",
  };
}

function createBranch(project, { name }, res) {
  if (!name || project.branches.some((branch) => branch.name === name)) {
    return lokaliseError(res, 400, "Invalid `name` parameter");
  }
  const copy = { ...project, id: `${project.id}:${name}`, keys: structuredClone(project.keys) };
  const branch = { id: nextId++, name, project: { ...copy, processes: [], branches: [] } };
  project.branches.push(branch);
  return send(res, 200, { project_id: project.id, branch: branchResource(branch) });
}

function deleteBranch(project, id, res) {
  const index = project.branches.findIndex((branch) => String(branch.id) === id);
  if (index < 0) return lokaliseError(res, 404, "Not Found");
  project.branches.splice(index, 1);
  return send(res, 200, { project_id: project.id, branch_deleted: true });
}

function addGlossaryTerms(project, { terms }, res) {
  const added = terms.map((term) => ({
    ...term,
    id: nextId++,
    tags: term.tags ?? [],
    translations: (term.translations ?? []).map((translation) => ({ id: nextId++, ...translation })),
    createdAt: CHANGED_AT,
    updatedAt: CHANGED_AT,
  }));
  project.glossary.push(...added);
  return send(res, 200, { data: added, errors: [] });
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
    case "POST /keys":
      return createKeys(project, body, res);
    case "PUT /keys":
      return updateKeys(project, body, res);
    case "POST /files/upload":
      return startUpload(project, body, res);
    case "POST /files/download":
      return downloadFiles(project, body, res);
    case "POST /tasks":
      return createTask(project, body, res);
    case "GET /tasks": {
      const statuses = query.get("filter_statuses")?.split(",");
      const tasks = project.tasks.filter((task) => !statuses || statuses.includes(task.status));
      const resources = tasks.map((task) => taskResource(project, task));
      return sendPage(res, resources, query, "tasks", inProject);
    }
    case "GET /screenshots":
      return sendPage(res, [], query, path.slice(1), inProject);
    case "GET /glossary-terms":
      return send(res, 200, {
        data: project.glossary,
        meta: { count: project.glossary.length, limit: 500, cursor: null },
      });
    case "POST /glossary-terms":
      return addGlossaryTerms(project, body, res);
    case "GET /branches":
      return sendPage(res, project.branches.map(branchResource), query, "branches", inProject);
    case "POST /branches":
      return createBranch(project, body, res);
  }

  const branchId = method === "DELETE" && path.match(/^\/branches\/(\d+)$/)?.[1];
  if (branchId) return deleteBranch(project, branchId, res);

  const [, kind, id] = (method === "GET" && path.match(/^\/(processes|tasks)\/([^/]+)$/)) || [];
  if (kind === "processes") return readProcess(project, id, res);
  if (kind === "tasks") {
    const task = project.tasks.find((item) => String(item.id) === id);
    if (!task) return lokaliseError(res, 404, "Not Found");
    return send(res, 200, { ...inProject, task: taskResource(project, task) });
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
  const bundle = req.method === "GET" && bundles.get(url.pathname);
  if (bundle) {
    // The address is the secret, so Lokalise asks for no token.
    res.writeHead(200, { "content-type": "application/zip" });
    return res.end(bundle);
  }
  if (!url.pathname.startsWith(`${API_PREFIX}/`)) return noRoute(req.method, url.pathname, res);

  const token = (req.headers.authorization ?? "").replace(/^Bearer\s+/i, "");
  const used = grants.get(token);
  // A person's own API token comes in a header of its own.
  const apiToken = req.headers["x-api-token"];
  const account = apiToken
    ? [...accounts.values()].find((item) => item.apiToken === apiToken)
    : used?.kind === "access" && accounts.get(used.accountId);
  if (!account) return lokaliseError(res, 401, "Invalid `X-Api-Token` header");

  const path = url.pathname.slice(API_PREFIX.length);
  const request = { method: req.method, path, query: Object.fromEntries(url.searchParams) };
  account.requests.push(request);
  const body = await readJson(req);
  if (req.method !== "GET") request.body = body;
  if (account.mode === "revoked") return lokaliseError(res, 401, "Invalid `X-Api-Token` header");
  if (account.mode === "fail") return lokaliseError(res, 503, "Service Unavailable");

  const scope = neededScope(req.method, path);
  if (scope && !apiToken && !used.scopes?.split(/[ +]/).includes(scope)) {
    return lokaliseError(res, 403, `Token does not have the ${scope} scope`);
  }

  if (path === "/projects" && req.method === "GET") {
    return sendPage(res, account.projects.map(projectResource), url.searchParams, "projects");
  }
  const match = path.match(/^\/projects\/([^/]+)(\/.*)?$/);
  if (!match) return noRoute(req.method, path, res);
  const id = decodeURIComponent(match[1]);
  const [projectId, branchName] = id.split(":");
  const main = account.projects.find((item) => item.id === projectId);
  const project = branchName
    ? main?.branches.find((branch) => branch.name === branchName)?.project
    : main;
  if (!project) return lokaliseError(res, 404, "Not Found");
  return routeProject(account, project, req.method, match[2] ?? "", url.searchParams, body, res);
}

// ---- Test controls ------------------------------------------------------------------------------

async function handleControl(req, res) {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (url.pathname === "/health") return send(res, 200, { ok: true });
  if (url.pathname === "/oauth2/auth") return authorize(url, res);

  const match = url.pathname.match(
    /^\/accounts\/([^/]+)(?:\/(mode|translations|projects|requests|tasks\/\d+))?$/,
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
      apiToken: body.apiToken,
      accessTokenSeconds: body.accessTokenSeconds ?? 3600,
      projects: (body.projects ?? []).map((project) => ({
        ...project,
        comments: [],
        processes: [],
        branches: [],
        glossary: project.glossary ?? [],
        tasks: project.tasks ?? [],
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
  if (call.startsWith("PUT tasks/")) {
    const taskId = Number(call.split("/")[1]);
    const task = account.projects.flatMap((item) => item.tasks).find((item) => item.id === taskId);
    if (!task) return send(res, 404, { error: "unknown_task" });
    task.status = (await readJson(req)).status;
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
