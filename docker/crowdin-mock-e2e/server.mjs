// Stands in for the Crowdin API v2 (https://support.crowdin.com/developer/api/v2/) with the calls
// behind live Crowdin projects and glossaries:
// - Glossaries, concepts and terms. The web app lists glossaries; go-svc reads one
//   glossary, its concepts and their terms. go-svc also exports a glossary as TBX to import it: it
//   starts an export, asks for its status, and downloads the file from a link of its own.
// - Translation memories: the list, one memory, its segments, and its export as TMX, which works like
//   a glossary's.
// - What the hl command line does with `hl crowdin`: it uploads JSON source files into branches and
//   directories, imports translated files, and downloads files with their translations. It also
//   makes and removes branches, makes glossaries and memories, and imports TBX and TMX files. A file
//   goes to a storage first, and an import takes the storage's id.
// - Projects with their members, branches, directories, files, strings, translations, approvals,
//   comments and progress. The content editor also writes: it adds, changes and removes
//   translations, removes approvals, hides strings and adds comments.
// - Tasks, which are TMS jobs in the app. It changes a task's title, description, deadline and
//   assignees. A workflow also creates them.
// - Pre-translations, which a workflow starts: they translate the strings without a translation in
//   the chosen files and languages, as "[fr] text", and approve nothing. One is finished after its
//   status has been asked for as often as the project's `preTranslationPolls` says, or once.
// A write changes the token's data, so the next read shows it.
// - The profile of the token's owner, which the app reads when a person connects.
// - The OAuth sign-in (https://support.crowdin.com/developer/authorizing-oauth-apps/): the page where
//   a person agrees, and the tokens for the code it hands out.
//
// - The API is at https://api.crowdin-mock.test/api/v2 inside the stack. docker/mock-gateway-e2e
//   answers there, at the real https://api.crowdin.com, and at Crowdin's OAuth server
//   https://accounts.crowdin.com, and passes each call on to port 4051.
// - Each Crowdin connection is a personal access token. Everything the API answers comes from the
//   data a test loaded for that token, so tests never see each other's projects or glossaries. An
//   unknown token gets 401, as Crowdin does. A connection with an `oauthApp` also takes the access
//   tokens that app was given.
// - Tests use the control API on plain HTTP port 4050:
//     PUT    /connections/{token}           load { projects, glossaries, memories, userId, user,
//                                         oauthApp }, back to "normal".
//                                         `userId` is the member whose token it is: their own
//                                         tasks are the ones that name them as an assignee.
//                                         `user` is their profile: { id, username, email, fullName }.
//                                         `oauthApp` is { clientId, clientSecret, accessTokenSeconds }.
//                                         A project may hold members, branches, directories,
//                                         files, strings, translations, approvals, comments and
//                                         tasks, each a flat list
//     PUT    /connections/{token}/mode      { "mode": "normal" | "empty" | "fail" | "unauthorized" |
//                                           "read-only" | "export-fail" | "export-forbidden" }
//     PUT    /connections/{token}/tasks     { ids, status }: people in Crowdin move these tasks on
//     PUT    /connections/{token}/translations
//                                           { projectId, path, languageId, texts, approved }: people
//                                           in Crowdin translate strings of a file, by identifier
//     GET    /connections/{token}/projects  the projects as Crowdin holds them now
//     GET    /connections/{token}/requests  every API request made with the token, oldest first,
//                                           with the body of each write
//     DELETE /connections/{token}           forget the token
//   The browser is outside the stack, so tests send the sign-in page to
//   http://localhost:4050/oauth/authorize with `account` added, the connection's token. It agrees at
//   once.
//   "empty": the account has no glossaries. "fail": every API call answers 503, as in an outage.
//   "unauthorized": every call answers 401, as once a token has expired. "read-only": every write
//   answers 403, as for an account that may only look.
//   "export-fail": glossary and memory exports start but end as failed. "export-forbidden": starting
//   an export answers 403, as for a token without that permission. Everything else works.
// - A call that is not listed here, such as any change to a term, gets 404 and is logged and
//   recorded, so a test can see that nothing tried to change Crowdin.
// - Strings are filtered by the few CroQL conditions in `croqlCondition`. Any other gets 400.
// - There are no labels, screenshots or task comments: listing them answers an empty list.
import { createHash, randomUUID } from "node:crypto";
import { createServer } from "node:http";

const API_PORT = 4051;
const CONTROL_PORT = 4050;
const API_PREFIX = "/api/v2";
const CREATED_AT = "2026-12-01T00:00:00+00:00";
const MODES = new Set([
  "normal",
  "empty",
  "fail",
  "unauthorized",
  "read-only",
  "export-fail",
  "export-forbidden",
]);
/** What a task can be, and what the app may ask the list of tasks for. */
const TASK_STATUSES = new Set(["todo", "in_progress", "review", "done", "closed"]);
/** The setting each way to pre-translate needs. A translation memory needs none. */
const PRE_TRANSLATION_METHODS = { tm: null, mt: "engineId", ai: "aiPromptId" };
/** Where exported files are downloaded, on the API's host but outside the API. */
const DOWNLOAD_PREFIX = "/downloads/";

/**
 * The languages hl looks up locales in. Crowdin knows hundreds; these are the ones tests use. A
 * language of a project that isn't here has its id as its locale.
 */
const LOCALES = { en: "en-US", fr: "fr-FR", de: "de-DE", es: "es-ES", ja: "ja-JP" };

/**
 * token -> { projects, glossaries, memories, userId, user, oauthApp, exports, imports, storages,
 * mode, requests }
 */
const connections = new Map();

/** Codes and tokens the OAuth server handed out -> { token, kind, redirectUri, challenge }. */
const grants = new Map();

/** Download id -> the exported file. The id is the only secret, as in Crowdin's signed links. */
const downloads = new Map();

/** Ids of the translations and comments the app adds. Far above the ids tests choose. */
let nextId = 1_000_000_000;

function send(res, status, body) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(body === undefined ? "" : JSON.stringify(body));
}

function crowdinError(res, status, message) {
  send(res, status, { error: { code: status, message } });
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

function grant(token, kind, extra = {}) {
  const value = `crowdin-${kind}-${randomUUID()}`;
  grants.set(value, { token, kind, ...extra });
  return value;
}

/** The page where a person agrees. It sends them back with a code, or with why it can't. */
function authorize(query, res) {
  const token = query.get("account");
  const app = connections.get(token)?.oauthApp;
  const redirectUri = query.get("redirect_uri");
  if (!app || !redirectUri || query.get("response_type") !== "code") {
    return send(res, 400, { error: "invalid_request" });
  }
  const back = new URL(redirectUri);
  back.searchParams.set("state", query.get("state") ?? "");
  if (query.get("client_id") !== app.clientId) {
    back.searchParams.set("error", "invalid_client");
  } else {
    const challenge = query.get("code_challenge");
    back.searchParams.set("code", grant(token, "code", { redirectUri, challenge }));
  }
  res.writeHead(302, { location: back.toString() });
  return res.end();
}

async function handleToken(req, res) {
  const body = await readJson(req);
  const refresh = body.grant_type === "refresh_token";
  const used = grants.get(refresh ? body.refresh_token : body.code);
  const connection = used && connections.get(used.token);
  if (!connection?.oauthApp || used.kind !== (refresh ? "refresh" : "code")) {
    return send(res, 400, { error: "invalid_grant" });
  }
  connection.requests.push({
    method: req.method,
    path: "/oauth/token",
    query: {},
    body: { grant_type: body.grant_type },
  });
  const { clientId, clientSecret, accessTokenSeconds = 7200 } = connection.oauthApp;
  if (body.client_id !== clientId || body.client_secret !== clientSecret) {
    return send(res, 401, { error: "invalid_client" });
  }
  if (!refresh) {
    // A code works once, only for the address it was made for, and only for who asked for it.
    grants.delete(body.code);
    const challenge = createHash("sha256")
      .update(body.code_verifier ?? "")
      .digest("base64url");
    if (body.redirect_uri !== used.redirectUri || challenge !== used.challenge) {
      return send(res, 400, { error: "invalid_grant" });
    }
  }
  return send(res, 200, {
    token_type: "bearer",
    expires_in: accessTokenSeconds,
    access_token: grant(used.token, "access", {
      expiresAt: Date.now() + accessTokenSeconds * 1000,
    }),
    refresh_token: grant(used.token, "refresh"),
  });
}

/** The connection behind an API token: a personal access token, or a live one an app was given. */
function connectionOf(bearer) {
  const used = grants.get(bearer);
  if (used?.kind === "access" && used.expiresAt > Date.now()) return connections.get(used.token);
  return connections.get(bearer);
}

// ---- Crowdin data -------------------------------------------------------------------------------

function list(items) {
  return { data: items.map((data) => ({ data })), pagination: { offset: 0, limit: items.length } };
}

function page(items, query, defaultLimit) {
  const limit = Number(query.get("limit") ?? defaultLimit);
  const offset = Number(query.get("offset") ?? 0);
  const slice = items.slice(offset, offset + limit);
  return { data: slice.map((data) => ({ data })), pagination: { offset, limit } };
}

function languageResource(id) {
  return { id, name: id, locale: LOCALES[id] ?? id, twoLettersCode: id.slice(0, 2) };
}

function projectResource(project) {
  return {
    id: project.id,
    identifier: project.identifier ?? `project-${project.id}`,
    name: project.name,
    description: project.description ?? "",
    sourceLanguageId: project.sourceLanguageId ?? "en",
    targetLanguageIds: project.targetLanguageIds ?? [],
    targetLanguages: (project.targetLanguageIds ?? []).map(languageResource),
    webUrl: `https://crowdin-mock.test/project/${project.id}`,
    isSuspended: false,
    logo: null,
    lastActivity: project.lastActivity ?? "2026-12-01T00:00:00+00:00",
    createdAt: "2026-12-01T00:00:00+00:00",
    updatedAt: "2026-12-01T00:00:00+00:00",
  };
}

function glossaryResource(glossary) {
  return {
    id: glossary.id,
    name: glossary.name,
    description: glossary.description ?? null,
    groupId: 0,
    userId: 1,
    languageId: glossary.languageId,
    languageIds: glossary.languageIds ?? [glossary.languageId],
    terms: (glossary.terms ?? []).length,
    projectIds: glossary.projectIds ?? [],
    defaultProjectIds: glossary.defaultProjectIds ?? [],
    webUrl: `https://crowdin-mock.test/resources/glossaries/${glossary.id}`,
    createdAt: glossary.createdAt ?? "2026-12-01T00:00:00+00:00",
  };
}

function memoryResource(memory) {
  return {
    id: memory.id,
    groupId: 0,
    userId: 1,
    name: memory.name,
    languageId: memory.languageId,
    languageIds: memory.languageIds,
    segmentsCount: (memory.segments ?? []).length,
    defaultProjectIds: [],
    projectIds: memory.projectIds ?? [],
    webUrl: `https://crowdin-mock.test/resources/translation-memories/${memory.id}`,
    createdAt: CREATED_AT,
  };
}

function conceptResource(concept) {
  return {
    id: concept.id,
    userId: 1,
    glossaryId: concept.glossaryId,
    subject: concept.subject ?? "",
    definition: concept.definition ?? "",
    translatable: concept.translatable ?? true,
    note: concept.note ?? "",
    url: concept.url ?? "",
    figure: concept.figure ?? "",
    languagesDetails: [],
    createdAt: concept.createdAt ?? "2026-12-01T00:00:00+00:00",
    updatedAt: concept.updatedAt ?? "2026-12-01T00:00:00+00:00",
  };
}

function termResource(term) {
  return {
    id: term.id,
    userId: 1,
    glossaryId: term.glossaryId,
    languageId: term.languageId,
    text: term.text,
    description: term.description ?? "",
    partOfSpeech: term.partOfSpeech ?? "",
    status: term.status ?? "preferred",
    type: term.type ?? "",
    gender: term.gender ?? "",
    note: term.note ?? "",
    url: term.url ?? "",
    conceptId: term.conceptId,
    lemma: term.lemma ?? "",
    createdAt: term.createdAt ?? "2026-12-01T00:00:00+00:00",
    updatedAt: term.updatedAt ?? "2026-12-01T00:00:00+00:00",
  };
}

function branchResource(branch, project) {
  return { id: branch.id, projectId: project.id, name: branch.name, title: branch.title ?? null };
}

/** The full path of a file or directory: its branch, its parent directories, then its name. */
function pathOf(item, project) {
  const names = [item.name];
  let parentId = item.directoryId;
  while (parentId) {
    const parent = project.directories.find((directory) => directory.id === parentId);
    if (!parent) break;
    names.unshift(parent.name);
    parentId = parent.directoryId;
  }
  const branch = project.branches.find((candidate) => candidate.id === item.branchId);
  if (branch) names.unshift(branch.name);
  return `/${names.join("/")}`;
}

function directoryResource(directory, project) {
  return {
    id: directory.id,
    projectId: project.id,
    branchId: directory.branchId ?? null,
    directoryId: directory.directoryId ?? null,
    name: directory.name,
    title: directory.title ?? null,
    exportPattern: null,
    path: pathOf(directory, project),
  };
}

function fileResource(file, project) {
  return {
    id: file.id,
    projectId: project.id,
    branchId: file.branchId ?? null,
    directoryId: file.directoryId ?? null,
    name: file.name,
    title: file.title ?? null,
    type: file.type ?? "json",
    path: pathOf(file, project),
    status: "active",
    revisionId: file.revisionId ?? 1,
  };
}

function stringResource(string, project) {
  const file = project.files.find((item) => item.id === string.fileId);
  return {
    id: string.id,
    projectId: project.id,
    fileId: string.fileId,
    branchId: file?.branchId ?? null,
    directoryId: file?.directoryId ?? null,
    identifier: string.identifier,
    text: string.text,
    type: "text",
    context: string.context ?? null,
    isHidden: string.isHidden ?? false,
    labelIds: [],
  };
}

function translationResource(translation) {
  return {
    id: translation.id,
    stringId: translation.stringId,
    languageId: translation.languageId,
    text: translation.text,
    createdAt: translation.createdAt,
  };
}

function approvalResource(approval, project) {
  const translation = project.translations.find((item) => item.id === approval.translationId);
  return {
    id: approval.id,
    translationId: approval.translationId,
    stringId: translation.stringId,
    languageId: translation.languageId,
    createdAt: "2026-12-01T00:00:00+00:00",
  };
}

function isApproved(project, translation) {
  return project.approvals.some((approval) => approval.translationId === translation.id);
}

/** The translation Crowdin shows for a string: an approved one first, else the newest. */
function currentTranslation(project, stringId, languageId) {
  const candidates = project.translations
    .filter((item) => item.stringId === stringId && item.languageId === languageId)
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt) || right.id - left.id);
  return candidates.find((item) => isApproved(project, item)) ?? candidates[0];
}

function progressResource(project, strings, languageId) {
  // Crowdin leaves hidden strings out of progress.
  const counted = strings.filter((string) => !string.isHidden);
  const translated = counted.filter((string) => currentTranslation(project, string.id, languageId));
  const approved = translated.filter((string) =>
    isApproved(project, currentTranslation(project, string.id, languageId)),
  );
  const words = (items) =>
    items.reduce((sum, string) => sum + string.text.split(/\s+/).filter(Boolean).length, 0);
  const total = words(counted);
  const percent = (items) => (total === 0 ? 0 : Math.floor((words(items) / total) * 100));
  return {
    words: { total, translated: words(translated), approved: words(approved) },
    phrases: {
      total: counted.length,
      translated: translated.length,
      approved: approved.length,
    },
    translationProgress: percent(translated),
    approvalProgress: percent(approved),
  };
}

function memberResource(member) {
  return {
    id: member.id,
    username: member.username,
    fullName: member.fullName ?? member.username,
    avatarUrl: null,
    role: member.role ?? "translator",
  };
}

function taskResource(task, project) {
  const languageId = task.targetLanguageId;
  return {
    id: task.id,
    projectId: project.id,
    type: task.type ?? 0,
    status: task.status,
    title: task.title,
    description: task.description ?? "",
    sourceLanguageId: project.sourceLanguageId ?? "en",
    targetLanguageId: languageId,
    languageId,
    targetLanguages: [{ id: languageId, name: languageId }],
    fileIds: task.fileIds ?? [],
    assignees: (task.assignees ?? []).map(({ id, username }) => ({ id, username })),
    deadline: task.deadline ?? null,
    webUrl: taskWebUrl(project, task),
    createdAt: task.createdAt ?? CREATED_AT,
    updatedAt: task.updatedAt ?? task.createdAt ?? CREATED_AT,
    startedAt: null,
    resolvedAt: null,
  };
}

function taskWebUrl(project, task) {
  return `https://crowdin-mock.test/project/${project.id}/tasks/${task.id}`;
}

function commentResource(comment, project) {
  return {
    id: comment.id,
    text: comment.text,
    userId: 1,
    stringId: comment.stringId,
    languageId: comment.languageId,
    type: comment.type ?? "comment",
    issueType: comment.issueType ?? null,
    issueStatus: comment.type === "issue" ? "unresolved" : null,
    user: { id: 1, username: "e2e-crowdin", fullName: "E2E Crowdin" },
    resolver: null,
    resolvedAt: null,
    createdAt: comment.createdAt ?? CREATED_AT,
    projectId: project.id,
  };
}

function hasUnresolvedIssue(project, string) {
  return project.comments.some((item) => item.stringId === string.id && item.type === "issue");
}

// ---- CroQL --------------------------------------------------------------------------------------

/** Splits on `separator` outside parentheses and quotes. */
function splitTopLevel(text, separator) {
  const parts = [];
  let depth = 0;
  let quoted = false;
  let start = 0;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === "\\") index += 1;
      else if (char === '"') quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === "(") depth += 1;
    else if (char === ")") depth -= 1;
    else if (depth === 0 && text.startsWith(separator, index)) {
      parts.push(text.slice(start, index));
      index += separator.length - 1;
      start = index + 1;
    }
  }
  return [...parts, text.slice(start)];
}

/** A test for one CroQL condition the app sends for strings, or null for one not known here. */
function croqlCondition(project, condition) {
  if (condition === "is hidden") return (string) => Boolean(string.isHidden);
  if (condition === "not is hidden") return (string) => !string.isHidden;

  let match = condition.match(/^id of file = (\d+)$/);
  if (match) {
    const fileId = Number(match[1]);
    return (string) => string.fileId === fileId;
  }

  match = condition.match(/^(identifier|text) contains "((?:[^"\\]|\\.)*)"$/);
  if (match) {
    const field = match[1];
    const needle = match[2].replace(/\\(.)/g, "$1").toLowerCase();
    return (string) => string[field].toLowerCase().includes(needle);
  }

  match = condition.match(
    /^count of languages summary where \(language = @language:"([^"]+)"((?: and (?:not )?is (?:translated|approved))+)\) (= 0|> 0)$/,
  );
  if (match) {
    const [, languageId, states, comparison] = match;
    const wanted = states.split(" and ").slice(1);
    return (string) => {
      const translation = currentTranslation(project, string.id, languageId);
      const holds = {
        "is translated": Boolean(translation),
        "is approved": Boolean(translation && isApproved(project, translation)),
      };
      const all = wanted.every((state) =>
        state.startsWith("not ") ? !holds[state.slice(4)] : holds[state],
      );
      return comparison === "> 0" ? all : !all;
    };
  }

  match = condition.match(/^count of comments( where \(has unresolved issue\))? (= 0|> 0)$/);
  if (match) {
    const [, onlyIssues, comparison] = match;
    return (string) => {
      const found = onlyIssues
        ? hasUnresolvedIssue(project, string)
        : project.comments.some((item) => item.stringId === string.id);
      return comparison === "> 0" ? found : !found;
    };
  }

  if (condition.startsWith("(") && condition.endsWith(")")) {
    const tests = splitTopLevel(condition.slice(1, -1), " or ").map((part) =>
      croqlCondition(project, part),
    );
    return tests.includes(null) ? null : (string) => tests.some((test) => test(string));
  }
  return null;
}

/** The strings a CroQL query matches, or null when it holds a condition not known here. */
function filterByCroql(project, strings, croql) {
  const tests = splitTopLevel(croql, " and ").map((part) => croqlCondition(project, part));
  if (tests.includes(null)) return null;
  return strings.filter((string) => tests.every((test) => test(string)));
}

// ---- Project routes -----------------------------------------------------------------------------

function idParam(query, name) {
  const value = query.get(name);
  return value === null ? undefined : Number(value);
}

function listStrings(project, query, res) {
  const fileId = idParam(query, "fileId");
  const croql = query.get("croql");
  let strings = project.strings;
  if (query.has("taskId")) {
    console.log("crowdin-mock: strings by taskId are not supported");
    return crowdinError(res, 400, "The e2e Crowdin mock does not filter strings by task");
  }
  if (fileId !== undefined) strings = strings.filter((string) => string.fileId === fileId);
  if (croql) {
    strings = filterByCroql(project, strings, croql);
    if (!strings) {
      console.log(`crowdin-mock: unknown CroQL: ${croql}`);
      return crowdinError(res, 400, "The e2e Crowdin mock does not know this CroQL");
    }
  }
  return send(
    res,
    200,
    page(
      strings.map((string) => stringResource(string, project)),
      query,
      25,
    ),
  );
}

/** `[{ op: "replace", path: "/{stringId}/isHidden", value }]`, all of it or none. */
function patchStrings(project, operations, res) {
  if (!Array.isArray(operations)) return crowdinError(res, 400, "Expected a list of operations");
  const changes = [];
  for (const { op, path, value } of operations) {
    const match = path?.match(/^\/(\d+)\/isHidden$/);
    const string = match && project.strings.find((item) => String(item.id) === match[1]);
    if (op !== "replace" || !string || typeof value !== "boolean") {
      return crowdinError(res, 400, `Invalid operation: ${op} ${path}`);
    }
    changes.push([string, value]);
  }
  for (const [string, isHidden] of changes) string.isHidden = isHidden;
  return send(res, 200, list(changes.map(([string]) => stringResource(string, project))));
}

/** Why Crowdin would refuse this new translation, or null. */
function newTranslationProblem(project, input) {
  if (!project.strings.some((string) => string.id === input?.stringId)) return "Unknown stringId";
  if (!(project.targetLanguageIds ?? []).includes(input.languageId)) return "Unknown languageId";
  if (typeof input.text !== "string" || !input.text.trim()) return "text can't be empty";
  return null;
}

function addTranslation(project, { stringId, languageId, text }) {
  const translation = {
    id: nextId++,
    stringId,
    languageId,
    text,
    createdAt: new Date().toISOString(),
  };
  project.translations.push(translation);
  return translation;
}

function removeTranslation(project, id) {
  project.translations = project.translations.filter((item) => item.id !== id);
  project.approvals = project.approvals.filter((item) => item.translationId !== id);
}

/**
 * The batch the app sends: replace `/{id}` with `{ text }`, remove `/{id}`, or add `/-`. All of it
 * or none. The answer holds the translations it changed or added.
 */
function patchTranslations(project, operations, res) {
  if (!Array.isArray(operations)) return crowdinError(res, 400, "Expected a list of operations");
  const changes = [];
  for (const { op, path, value } of operations) {
    if (op === "add" && path === "/-") {
      const problem = newTranslationProblem(project, value);
      if (problem) return crowdinError(res, 400, problem);
      changes.push(() => addTranslation(project, value));
      continue;
    }
    const translation = project.translations.find((item) => `/${item.id}` === path);
    if (translation && op === "remove") {
      changes.push(() => removeTranslation(project, translation.id));
    } else if (translation && op === "replace" && value?.text?.trim()) {
      // The app replaces an approved translation with a remove and an add, never an edit.
      if (isApproved(project, translation)) {
        return crowdinError(res, 400, "An approved translation can't be edited");
      }
      changes.push(() => Object.assign(translation, { text: value.text }));
    } else {
      return crowdinError(res, 400, `Invalid operation: ${op} ${path}`);
    }
  }
  const changed = changes.map((change) => change()).filter(Boolean);
  return send(res, 200, list(changed.map(translationResource)));
}

function listApprovals(project, query, res) {
  const languageId = query.get("languageId");
  const fileId = idParam(query, "fileId");
  const stringId = idParam(query, "stringId");
  if (languageId && fileId === undefined && stringId === undefined) {
    return crowdinError(res, 400, "languageId needs fileId or stringId");
  }
  const inFile = (approval) =>
    project.strings.find((string) => string.id === approval.stringId)?.fileId === fileId;
  const approvals = project.approvals
    .map((approval) => approvalResource(approval, project))
    .filter((approval) => !languageId || approval.languageId === languageId)
    .filter((approval) => stringId === undefined || approval.stringId === stringId)
    .filter((approval) => fileId === undefined || inFile(approval));
  return send(res, 200, page(approvals, query, 25));
}

/** The current translation of each string in one language. */
function listLanguageTranslations(project, languageId, query, res) {
  const fileId = idParam(query, "fileId");
  const stringIds = query.get("stringIds")?.split(",").map(Number);
  const rows = project.strings
    .filter((string) => fileId === undefined || string.fileId === fileId)
    .filter((string) => !stringIds || stringIds.includes(string.id))
    .flatMap((string) => currentTranslation(project, string.id, languageId) ?? [])
    .map((translation) => ({
      stringId: translation.stringId,
      contentType: "text/plain",
      translationId: translation.id,
      text: translation.text,
      createdAt: translation.createdAt,
    }));
  return send(res, 200, page(rows, query, 25));
}

/** One row per target language, for the whole project or for one file. */
function listLanguagesProgress(project, strings, query, res) {
  const wanted = query.get("languageIds")?.split(",");
  const rows = (project.targetLanguageIds ?? [])
    .filter((languageId) => !wanted || wanted.includes(languageId))
    .map((languageId) => ({ languageId, ...progressResource(project, strings, languageId) }));
  return send(res, 200, page(rows, query, 25));
}

function listComments(project, query, res) {
  const stringId = idParam(query, "stringId");
  const languageId = query.get("targetLanguageId");
  const type = query.get("type");
  const comments = project.comments
    .filter((item) => stringId === undefined || item.stringId === stringId)
    .filter((item) => !languageId || item.languageId === languageId)
    .filter((item) => !type || (item.type ?? "comment") === type)
    .map((item) => commentResource(item, project));
  return send(res, 200, page(comments, query, 25));
}

function addComment(project, input, res) {
  if (!project.strings.some((string) => string.id === input?.stringId)) {
    return crowdinError(res, 400, "Unknown stringId");
  }
  if (typeof input.text !== "string" || !input.text.trim()) {
    return crowdinError(res, 400, "text can't be empty");
  }
  const comment = {
    id: nextId++,
    stringId: input.stringId,
    languageId: input.targetLanguageId,
    text: input.text,
    type: input.type,
    issueType: input.issueType,
    createdAt: new Date().toISOString(),
  };
  project.comments.push(comment);
  return send(res, 201, { data: commentResource(comment, project) });
}

/** Applies the JSON Patch the app sends. Returns false, changing nothing, for one Crowdin refuses. */
function patchTask(project, task, patches) {
  const changes = {};
  for (const { op, path, value } of Array.isArray(patches) ? patches : [{}]) {
    if (op !== "replace") return false;
    if (path === "/title" || path === "/description") {
      changes[path.slice(1)] = value;
    } else if (path === "/deadline" && !Number.isNaN(Date.parse(value))) {
      changes.deadline = value;
    } else if (path === "/assignees" && Array.isArray(value)) {
      const people = [...project.members, ...(task.assignees ?? [])];
      const assignees = value.map(({ id }) => people.find((person) => person.id === id));
      if (assignees.includes(undefined)) return false;
      changes.assignees = assignees;
    } else {
      return false;
    }
  }
  Object.assign(task, changes, { updatedAt: new Date().toISOString() });
  return true;
}

/** Why Crowdin would refuse work on these files in these languages, or null. */
function workProblem(project, { fileIds, languageIds }) {
  if (!Array.isArray(fileIds) || fileIds.length === 0) return "fileIds can't be empty";
  const file = fileIds.find((id) => !project.files.some((item) => item.id === id));
  if (file !== undefined) return `File ${file} not found`;
  if (!Array.isArray(languageIds) || languageIds.length === 0) return "languageIds can't be empty";
  const targets = project.targetLanguageIds ?? [];
  const language = languageIds.find((id) => !targets.includes(id));
  return language === undefined ? null : `Language ${language} is not a target of the project`;
}

function addTask(project, input, res) {
  const { title, languageId, type, fileIds, description, deadline } = input;
  const assignees = (input.assignees ?? []).map(({ id }) =>
    project.members.find((member) => member.id === id),
  );
  const problem =
    workProblem(project, { fileIds, languageIds: [languageId] }) ??
    (typeof title === "string" && title.trim() ? null : "title can't be empty") ??
    (type === 0 || type === 1 ? null : "Unknown type") ??
    (deadline && Number.isNaN(Date.parse(deadline)) ? "Invalid deadline" : null) ??
    (assignees.includes(undefined) ? "Unknown assignee" : null);
  if (problem) return crowdinError(res, 400, problem);
  const task = {
    id: nextId++,
    title,
    description,
    type,
    status: "todo",
    targetLanguageId: languageId,
    fileIds,
    assignees,
    deadline,
    createdAt: new Date().toISOString(),
  };
  project.tasks.push(task);
  return send(res, 201, { data: taskResource(task, project) });
}

function preTranslationResource({ id, status, attributes }) {
  return {
    identifier: id,
    status,
    progress: status === "finished" ? 100 : 0,
    attributes,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    startedAt: CREATED_AT,
    finishedAt: status === "finished" ? CREATED_AT : null,
  };
}

function startPreTranslation(project, input, res) {
  const setting = PRE_TRANSLATION_METHODS[input.method];
  const problem =
    workProblem(project, input) ??
    (setting === undefined ? "Unknown method" : null) ??
    (setting && !Number.isInteger(input[setting]) ? `${setting} can't be empty` : null);
  if (problem) return crowdinError(res, 400, problem);
  const item = {
    id: randomUUID(),
    status: "created",
    pollsLeft: project.preTranslationPolls ?? 1,
    attributes: input,
  };
  project.preTranslations.push(item);
  return send(res, 202, { data: preTranslationResource(item) });
}

function pollPreTranslation(project, item) {
  if (item.pollsLeft === 0) return;
  item.pollsLeft -= 1;
  item.status = item.pollsLeft === 0 ? "finished" : "inProgress";
  if (item.status !== "finished") return;
  const { fileIds, languageIds } = item.attributes;
  for (const string of project.strings.filter(({ fileId }) => fileIds.includes(fileId))) {
    for (const languageId of languageIds) {
      if (currentTranslation(project, string.id, languageId)) continue;
      addTranslation(project, {
        stringId: string.id,
        languageId,
        text: `[${languageId}] ${string.text}`,
      });
    }
  }
}

// ---- Files --------------------------------------------------------------------------------------

/**
 * A copy of parsed JSON with every text replaced by what `change` answers for its identifier, the
 * keys that lead to it joined with dots. A text it answers undefined for is left out.
 */
function mapTexts(value, change, keys = []) {
  if (typeof value === "string") return change(keys.join("."), value);
  if (Array.isArray(value)) {
    return value.map((item, index) => mapTexts(item, change, [...keys, index]));
  }
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      .map(([key, item]) => [key, mapTexts(item, change, [...keys, key])])
      .filter(([, item]) => item !== undefined),
  );
}

/** The texts of a JSON file by identifier, or null when the file isn't JSON. */
function textsOf(content) {
  const texts = new Map();
  try {
    mapTexts(JSON.parse(content), (identifier, text) => {
      texts.set(identifier, text);
    });
  } catch {
    return null;
  }
  return texts;
}

/** Makes the strings of a file those of its content. The ones that stay keep their translations. */
function setFileContent(project, file, content) {
  const texts = textsOf(content);
  file.content = content;
  const gone = project.strings.filter(
    (string) => string.fileId === file.id && !texts.has(string.identifier),
  );
  project.strings = project.strings.filter((string) => !gone.includes(string));
  for (const { id } of project.translations.filter(({ stringId }) =>
    gone.some((string) => string.id === stringId),
  )) {
    removeTranslation(project, id);
  }
  for (const [identifier, text] of texts) {
    const known = project.strings.find(
      (string) => string.fileId === file.id && string.identifier === identifier,
    );
    if (known) known.text = text;
    else project.strings.push({ id: nextId++, fileId: file.id, identifier, text });
  }
}

/** Adds a branch, directory or file, unless its place already has one with this name. */
function addPlace(project, collection, input, extra, resource, res) {
  const parent = project.directories.find((item) => item.id === input.directoryId);
  if (input.directoryId && !parent) return crowdinError(res, 400, "Unknown directoryId");
  if (input.branchId && !project.branches.some((item) => item.id === input.branchId)) {
    return crowdinError(res, 400, "Unknown branchId");
  }
  const place = { branchId: input.branchId ?? parent?.branchId, directoryId: input.directoryId };
  const taken = project[collection].some(
    (item) =>
      item.name === input.name &&
      (item.branchId ?? undefined) === place.branchId &&
      (item.directoryId ?? undefined) === place.directoryId,
  );
  if (!input.name) return crowdinError(res, 400, "name can't be empty");
  if (taken) return crowdinError(res, 409, `Name must be unique: ${input.name}`);
  const item = { id: nextId++, name: input.name, ...place, ...extra };
  project[collection].push(item);
  if (item.content !== undefined) setFileContent(project, item, item.content);
  return send(res, 201, { data: resource(item, project) });
}

function removeBranch(project, branch) {
  const inBranch = (item) => item.branchId === branch.id;
  for (const file of project.files.filter(inBranch)) setFileContent(project, file, "{}");
  project.files = project.files.filter((item) => !inBranch(item));
  project.directories = project.directories.filter((item) => !inBranch(item));
  project.branches = project.branches.filter((item) => item !== branch);
}

/** The file as Crowdin builds it in one language. A text without a translation stays in English. */
function buildTranslation(project, file, input) {
  const onlyApproved = input.exportApprovedOnly || input.exportWithMinApprovalsCount > 0;
  const texts = new Map(
    project.strings
      .filter((string) => string.fileId === file.id)
      .map((string) => {
        const current = currentTranslation(project, string.id, input.targetLanguageId);
        const counts = current && (!onlyApproved || isApproved(project, current));
        return [string.identifier, counts ? current.text : undefined];
      }),
  );
  const built = mapTexts(
    JSON.parse(file.content),
    (identifier, text) =>
      texts.get(identifier) ?? (input.skipUntranslatedStrings ? undefined : text),
  );
  return `${JSON.stringify(built, null, 2)}\n`;
}

function sendDownloadLink(content, res) {
  const id = randomUUID();
  downloads.set(id, content);
  return send(res, 200, {
    data: {
      url: `https://api.crowdin-mock.test${DOWNLOAD_PREFIX}${id}`,
      expireIn: "2099-01-01T00:00:00+00:00",
    },
  });
}

/** Imports a translated file. As in Crowdin, a text equal to its source is not a translation. */
function importTranslations(project, input, content) {
  const texts = textsOf(content);
  const fileIds = input.fileIds ?? [input.fileId];
  for (const string of project.strings.filter(({ fileId }) => fileIds.includes(fileId))) {
    const text = texts.get(string.identifier);
    if (!text?.trim() || (text === string.text && !input.importEqSuggestions)) continue;
    for (const languageId of input.languageIds) {
      if (currentTranslation(project, string.id, languageId)?.text === text) continue;
      addTranslation(project, { stringId: string.id, languageId, text });
    }
  }
}

/**
 * Starts an import, which `apply` does once it is finished: the second time its status is asked for,
 * so whoever started it has to wait.
 */
function startImport(connection, scope, input, apply, res) {
  const item = { id: randomUUID(), scope, status: "created", pollsLeft: 2, attributes: input, apply };
  connection.imports.set(item.id, item);
  return send(res, 202, { data: preTranslationResource(item) });
}

function pollImport(connection, scope, id, res) {
  const item = connection.imports.get(id);
  if (item?.scope !== scope) return crowdinError(res, 404, "Import Not Found");
  if (item.pollsLeft > 0) {
    item.pollsLeft -= 1;
    item.status = item.pollsLeft === 0 ? "finished" : "inProgress";
    if (item.pollsLeft === 0) item.apply();
  }
  return send(res, 200, { data: preTranslationResource(item) });
}

/** Answers what hl does with branches, directories, files and translated files, else undefined. */
function routeFiles(connection, project, method, path, body) {
  const stored = connection.storages.get(body.storageId);
  const needsStorage = (handler) => (res) =>
    stored && textsOf(stored)
      ? handler(res)
      : crowdinError(res, 400, "The e2e Crowdin mock takes only stored JSON files");

  switch (`${method} ${path}`) {
    case "POST /branches":
      return (res) => addPlace(project, "branches", { name: body.name }, {}, branchResource, res);
    case "POST /directories":
      return (res) => addPlace(project, "directories", body, {}, directoryResource, res);
    case "POST /files":
      return needsStorage((res) =>
        addPlace(project, "files", body, { content: stored }, fileResource, res),
      );
    case "POST /translations/imports":
      return needsStorage((res) => {
        const fileIds = body.fileIds ?? [body.fileId];
        const problem = workProblem(project, { fileIds, languageIds: body.languageIds });
        if (problem) return crowdinError(res, 400, problem);
        const apply = () => importTranslations(project, body, stored);
        return startImport(connection, `projects/${project.id}`, body, apply, res);
      });
  }

  let match = path.match(/^\/translations\/imports\/([^/]+)$/);
  if (match && method === "GET") {
    return (res) => pollImport(connection, `projects/${project.id}`, match[1], res);
  }

  match = path.match(/^\/branches\/(\d+)$/);
  if (match && method === "DELETE") {
    const branch = project.branches.find((item) => String(item.id) === match[1]);
    return (res) => {
      if (!branch) return crowdinError(res, 404, "Branch Not Found");
      removeBranch(project, branch);
      res.writeHead(204);
      return res.end();
    };
  }

  match = path.match(/^\/(?:files|translations\/builds\/files)\/(\d+)(\/download)?$/);
  if (!match) return undefined;
  const file = project.files.find((item) => String(item.id) === match[1]);
  if (!file) return (res) => crowdinError(res, 404, "File Not Found");
  const isBuild = path.startsWith("/translations/");
  if (method === "PUT" && !isBuild && !match[2]) {
    return needsStorage((res) => {
      setFileContent(project, file, stored);
      file.revisionId = (file.revisionId ?? 1) + 1;
      return send(res, 200, { data: fileResource(file, project) });
    });
  }
  if (method === "GET" && match[2] && file.content) {
    return (res) => sendDownloadLink(file.content, res);
  }
  if (method === "POST" && isBuild && file.content) {
    const problem = workProblem(project, {
      fileIds: [file.id],
      languageIds: [body.targetLanguageId],
    });
    return (res) =>
      problem
        ? crowdinError(res, 400, problem)
        : sendDownloadLink(buildTranslation(project, file, body), res);
  }
  return undefined;
}

/** Answers a call below `/projects/{id}`. `path` is the rest, such as `/files`. */
function routeProject(connection, project, method, path, query, body, res) {
  const answer = routeFiles(connection, project, method, path, body);
  if (answer) return answer(res);

  const call = `${method} ${path}`;
  const inScope = (item) =>
    ["branchId", "directoryId"].every(
      (name) => !query.has(name) || (item[name] ?? null) === idParam(query, name),
    );
  const pageOf = (items, resource) =>
    send(
      res,
      200,
      page(
        items.map((item) => resource(item, project)),
        query,
        25,
      ),
    );

  switch (call) {
    case "GET ":
      return send(res, 200, { data: projectResource(project) });
    case "GET /branches":
      return pageOf(
        project.branches.filter(({ name }) => name.includes(query.get("name") ?? "")),
        branchResource,
      );
    case "GET /directories":
      return pageOf(project.directories.filter(inScope), directoryResource);
    case "GET /files":
      return pageOf(project.files.filter(inScope), fileResource);
    case "GET /members":
      return pageOf(project.members, memberResource);
    case "GET /tasks": {
      const statuses = query.get("status")?.split(",");
      if (statuses?.some((status) => !TASK_STATUSES.has(status))) {
        return crowdinError(res, 400, "Unknown status");
      }
      return pageOf(
        project.tasks
          .filter((task) => !statuses || statuses.includes(task.status))
          .sort((left, right) => right.id - left.id),
        taskResource,
      );
    }
    case "POST /tasks":
      return addTask(project, body, res);
    case "POST /pre-translations":
      return startPreTranslation(project, body, res);
    case "GET /labels":
    case "GET /screenshots":
      return pageOf([], () => null);
    case "GET /comments":
      return listComments(project, query, res);
    case "POST /comments":
      return addComment(project, body, res);
    case "GET /strings":
      return listStrings(project, query, res);
    case "PATCH /strings":
      return patchStrings(project, body, res);
    case "GET /approvals":
      return listApprovals(project, query, res);
    case "GET /languages/progress":
      return listLanguagesProgress(project, project.strings, query, res);
    case "GET /translations": {
      const stringId = idParam(query, "stringId");
      const languageId = query.get("languageId");
      return pageOf(
        project.translations.filter(
          (item) => item.stringId === stringId && item.languageId === languageId,
        ),
        translationResource,
      );
    }
    case "POST /translations": {
      const problem = newTranslationProblem(project, body);
      if (problem) return crowdinError(res, 400, problem);
      return send(res, 201, { data: translationResource(addTranslation(project, body)) });
    }
    case "PATCH /translations":
      return patchTranslations(project, body, res);
  }

  let match = path.match(/^\/languages\/([^/]+)\/(translations|progress)$/);
  if (match && method === "GET") {
    const languageId = decodeURIComponent(match[1]);
    if (match[2] === "translations") {
      return listLanguageTranslations(project, languageId, query, res);
    }
    const rows = project.files.map((file) => ({
      fileId: file.id,
      ...progressResource(
        project,
        project.strings.filter((string) => string.fileId === file.id),
        languageId,
      ),
    }));
    return send(res, 200, page(rows, query, 25));
  }

  match = path.match(/^\/files\/(\d+)\/languages\/progress$/);
  if (match && method === "GET") {
    const fileId = Number(match[1]);
    if (!project.files.some((file) => file.id === fileId)) {
      return crowdinError(res, 404, "File Not Found");
    }
    const strings = project.strings.filter((string) => string.fileId === fileId);
    return listLanguagesProgress(project, strings, query, res);
  }

  match = path.match(/^\/pre-translations\/([^/]+)$/);
  if (match && method === "GET") {
    const item = project.preTranslations.find(({ id }) => id === match[1]);
    if (!item) return crowdinError(res, 404, "Pre-Translation Not Found");
    pollPreTranslation(project, item);
    return send(res, 200, { data: preTranslationResource(item) });
  }

  match = path.match(/^\/tasks\/(\d+)(\/comments)?$/);
  if (match) {
    const [, taskId, comments] = match;
    const task = project.tasks.find((item) => String(item.id) === taskId);
    if (!task) return crowdinError(res, 404, "Task Not Found");
    if (comments && method === "GET") return pageOf([], () => null);
    if (!comments && (method === "GET" || method === "PATCH")) {
      if (method === "PATCH" && !patchTask(project, task, body)) {
        return crowdinError(res, 400, "Invalid task patch");
      }
      return send(res, 200, { data: taskResource(task, project) });
    }
  }

  match = path.match(/^\/(strings|translations|approvals)\/(\d+)$/);
  if (match) {
    const [, collection, itemId] = match;
    const item = project[collection].find((entry) => String(entry.id) === itemId);
    const resource = { strings: stringResource, translations: translationResource }[collection];
    if (method === "GET" && resource) {
      return item
        ? send(res, 200, { data: resource(item, project) })
        : crowdinError(res, 404, "Not Found");
    }
    if (method === "DELETE" && collection !== "strings") {
      if (!item) return crowdinError(res, 404, "Not Found");
      if (collection === "translations") removeTranslation(project, item.id);
      else project.approvals = project.approvals.filter((entry) => entry !== item);
      res.writeHead(204);
      return res.end();
    }
  }

  return noRoute(method, `/projects/${project.id}${path}`, res);
}

// ---- Routes -------------------------------------------------------------------------------------

function noRoute(method, path, res) {
  console.log(`crowdin-mock: no route for ${method} ${path}`);
  return crowdinError(res, 404, "Not Found");
}

function sortGlossaries(glossaries, orderBy) {
  const sorted = [...glossaries];
  const byName = (left, right) => left.name.localeCompare(right.name);
  if (orderBy === "name asc") return sorted.sort(byName);
  if (orderBy === "name desc") return sorted.sort((left, right) => byName(right, left));
  // "createdAt desc,name", Crowdin's newest first.
  return sorted.sort(
    (left, right) =>
      String(right.createdAt ?? "").localeCompare(String(left.createdAt ?? "")) ||
      byName(left, right),
  );
}

function findGlossary(connection, id) {
  if (connection.mode === "empty") return undefined;
  return connection.glossaries.find((glossary) => String(glossary.id) === id);
}

// ---- Exports of glossaries and memories ---------------------------------------------------------

/** How Crowdin writes a term's status in TBX. */
const TBX_STATUSES = {
  preferred: "preferredTerm-admn-sts",
  admitted: "admittedTerm-admn-sts",
  "not recommended": "deprecatedTerm-admn-sts",
  obsolete: "supersededTerm-admn-sts",
};

function escapeXml(text) {
  return String(text).replace(/[<>&"]/g, (char) => `&#${char.charCodeAt(0)};`);
}

/** The TBX (version 3) file Crowdin exports. go-svc's testdata has a real one: crowdin-export.tbx. */
function glossaryTbx(glossary) {
  const terms = (glossary.terms ?? []).map((term) => termResource(term));
  const termSec = (term) => `
                    <termSec>
                        <term id="${term.id}">${escapeXml(term.text)}</term>${
                          term.partOfSpeech
                            ? `
                        <termNote type="partOfSpeech">${escapeXml(term.partOfSpeech)}</termNote>`
                            : ""
                        }
                        <termNote type="administrativeStatus">${TBX_STATUSES[term.status]}</termNote>
                    </termSec>`;
  const langSec = (languageId, inLanguage) => `
                <langSec xml:lang="${escapeXml(languageId)}">${inLanguage.map(termSec).join("")}
                </langSec>`;
  const conceptEntry = (concept) => {
    const own = terms.filter((term) => term.conceptId === concept.id);
    const languageIds = [...new Set(own.map((term) => term.languageId))];
    return `
            <conceptEntry id="${concept.id}">
                <descrip type="translatable">${concept.translatable ? "yes" : "no"}</descrip>
                <descrip type="subjectField">${escapeXml(concept.subject)}</descrip>
                <descrip type="definition">${escapeXml(concept.definition)}</descrip>${languageIds
                  .map((id) =>
                    langSec(
                      id,
                      own.filter((term) => term.languageId === id),
                    ),
                  )
                  .join("")}
            </conceptEntry>`;
  };
  return `<?xml version="1.0" encoding="UTF-8"?>
<tbx type="TBX-Basic" style="dca" xml:lang="${escapeXml(glossary.languageId)}" xmlns="urn:iso:std:iso:30042:ed-2">
    <tbxHeader>
        <fileDesc>
            <sourceDesc>
                <p>Crowdin glossary download</p>
            </sourceDesc>
        </fileDesc>
    </tbxHeader>
    <text>
        <body>${(glossary.concepts ?? []).map((concept) => conceptEntry(conceptResource(concept))).join("")}
        </body>
    </text>
</tbx>
`;
}

/** The TMX file Crowdin exports: one unit per segment, with every language it has a text in. */
function memoryTmx(memory) {
  const units = (memory.segments ?? []).map(
    (segment) => `
    <tu tuid="${segment.id}">${Object.entries(segment.texts)
      .map(
        ([languageId, text]) => `
      <tuv xml:lang="${escapeXml(languageId)}">
        <seg>${escapeXml(text)}</seg>
      </tuv>`,
      )
      .join("")}
    </tu>`,
  );
  return `<?xml version="1.0" encoding="UTF-8"?>
<tmx version="1.4">
  <header creationtool="Crowdin" creationtoolversion="1.0" segtype="sentence" o-tmf="Crowdin" adminlang="en" srclang="${escapeXml(memory.languageId)}" datatype="plaintext"/>
  <body>${units.join("")}
  </body>
</tmx>
`;
}

/** What can be exported, by its place in the API. */
const EXPORT_KINDS = {
  glossaries: { format: "tbx", write: glossaryTbx },
  tms: { format: "tmx", write: memoryTmx },
};

function exportResource(item) {
  return {
    identifier: item.id,
    status: item.status,
    progress: item.status === "finished" ? 100 : 0,
    attributes: { format: EXPORT_KINDS[item.kind].format },
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    startedAt: CREATED_AT,
    finishedAt: item.status === "finished" ? CREATED_AT : null,
  };
}

/**
 * Answers `/{kind}/{id}/exports` and below. `rest` is what follows, such as `/{id}/download`. An
 * export is ready the first time its status is asked for, or after the resource's `exportPolls`.
 */
function routeExports(connection, kind, resource, method, rest, body, res) {
  const { format, write } = EXPORT_KINDS[kind];
  if (!rest && method === "POST") {
    if (connection.mode === "export-forbidden") {
      return crowdinError(res, 403, "Endpoint isn't available for your account");
    }
    if (body.format !== format) {
      return crowdinError(res, 400, `The e2e Crowdin mock exports only ${format.toUpperCase()}`);
    }
    const item = {
      id: randomUUID(),
      kind,
      resourceId: resource.id,
      status: "created",
      pollsLeft: resource.exportPolls ?? 1,
    };
    connection.exports.set(item.id, item);
    return send(res, 202, { data: exportResource(item) });
  }

  const match = rest.match(/^\/([^/]+)(\/download)?$/);
  if (!match || method !== "GET") {
    return noRoute(method, `/${kind}/${resource.id}/exports${rest}`, res);
  }
  const item = connection.exports.get(match[1]);
  if (item?.kind !== kind || item.resourceId !== resource.id) {
    return crowdinError(res, 404, "Export Not Found");
  }
  if (!match[2]) {
    // An export is never ready at once, so the app has to ask for its status.
    if (item.pollsLeft > 0) {
      item.pollsLeft -= 1;
      const ended = connection.mode === "export-fail" ? "failed" : "finished";
      item.status = item.pollsLeft === 0 ? ended : "inProgress";
    }
    return send(res, 200, { data: exportResource(item) });
  }
  if (item.status !== "finished") return crowdinError(res, 404, "Export Not Found");
  return sendDownloadLink(write(resource), res);
}

// ---- Imports of glossaries and memories ---------------------------------------------------------

function unescapeXml(text) {
  const named = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };
  return text.replace(/&(?:#(\d+)|(\w+));/g, (whole, code, name) =>
    code ? String.fromCodePoint(Number(code)) : (named[name] ?? whole),
  );
}

/** The elements with this tag in an XML file, as [their opening tag, what is inside]. */
function elements(xml, tag) {
  return [...xml.matchAll(new RegExp(`(<${tag}\\b[^>]*>)([\\s\\S]*?)</${tag}>`, "g"))].map((match) =>
    match.slice(1),
  );
}

function languageOf(openingTag) {
  return openingTag.match(/xml:lang="([^"]+)"/)?.[1];
}

/** Adds the terms of a TBX file, version 2 or 3: one concept for each of its entries. */
function importTbx(glossary, tbx) {
  glossary.concepts ??= [];
  glossary.terms ??= [];
  const statuses = Object.fromEntries(
    Object.entries(TBX_STATUSES).map(([status, written]) => [written, status]),
  );
  for (const [, entry] of [...elements(tbx, "termEntry"), ...elements(tbx, "conceptEntry")]) {
    const concept = { id: nextId++ };
    glossary.concepts.push(concept);
    for (const [language, section] of [...elements(entry, "langSet"), ...elements(entry, "langSec")]) {
      for (const [, term] of elements(section, "term")) {
        const written = section.match(/type="administrativeStatus">([^<]+)</)?.[1];
        glossary.terms.push({
          id: nextId++,
          conceptId: concept.id,
          languageId: languageOf(language),
          text: unescapeXml(term),
          status: statuses[written],
        });
      }
    }
  }
}

/** Adds the units of a TMX file to a memory. */
function importTmx(memory, tmx) {
  memory.segments ??= [];
  for (const [, unit] of elements(tmx, "tu")) {
    const texts = elements(unit, "tuv").map(([opening, variant]) => [
      languageOf(opening),
      unescapeXml(elements(variant, "seg")[0][1]),
    ]);
    memory.segments.push({ id: nextId++, texts: Object.fromEntries(texts) });
  }
}

const IMPORT_KINDS = {
  glossaries: { root: "<tbx", martif: "<martif", apply: importTbx },
  tms: { root: "<tmx", apply: importTmx },
};

/** Answers `/{kind}/{id}/imports` and below. */
function routeImports(connection, kind, resource, method, importId, body, res) {
  const scope = `${kind}/${resource.id}`;
  if (importId) return pollImport(connection, scope, importId, res);
  if (method !== "POST") return noRoute(method, `/${scope}/imports`, res);
  const { root, martif, apply } = IMPORT_KINDS[kind];
  const content = connection.storages.get(body.storageId);
  if (!content?.includes(root) && !content?.includes(martif ?? root)) {
    return crowdinError(res, 400, `Expected the storage of a ${root}> file`);
  }
  return startImport(connection, scope, body, () => apply(resource, content), res);
}

/** Adds an empty glossary or memory. */
function addLibrary(connection, collection, input, resource, res) {
  if (!input.name || !input.languageId) {
    return crowdinError(res, 400, "name and languageId can't be empty");
  }
  const item = { id: nextId++, name: input.name, languageId: input.languageId };
  connection[collection].push({ ...item, languageIds: [input.languageId], concepts: [], terms: [] });
  return send(res, 201, { data: resource(connection[collection].at(-1)) });
}

function segmentResource(segment) {
  return {
    id: segment.id,
    records: Object.entries(segment.texts).map(([languageId, text], index) => ({
      id: segment.id * 10 + index,
      languageId,
      text,
      usageCount: 0,
      createdBy: 1,
      updatedBy: 1,
      createdAt: CREATED_AT,
      updatedAt: CREATED_AT,
    })),
  };
}

/** Sends an exported file. Like a signed storage link, it refuses a request with an API token. */
function sendDownload(req, id, res) {
  const file = downloads.get(id);
  if (req.method !== "GET" || !file) return crowdinError(res, 404, "Not Found");
  if (req.headers.authorization) {
    return crowdinError(res, 400, "A download link takes no Authorization header");
  }
  res.writeHead(200, { "content-type": "application/octet-stream" });
  return res.end(file);
}

function routeApi(connection, method, path, query, body, res) {
  if (connection.mode === "fail") {
    return crowdinError(res, 503, "Service Unavailable");
  }
  if (connection.mode === "unauthorized") {
    return crowdinError(res, 401, "Unauthorized");
  }
  if (connection.mode === "read-only" && method !== "GET") {
    return crowdinError(res, 403, "Forbidden");
  }

  const projectMatch = path.match(/^\/projects\/(\d+)(\/.*)?$/);
  if (projectMatch) {
    const project = connection.projects.find((item) => String(item.id) === projectMatch[1]);
    if (!project) return crowdinError(res, 404, "Project Not Found");
    return routeProject(connection, project, method, projectMatch[2] ?? "", query, body, res);
  }

  const exportsMatch = path.match(/^\/(glossaries|tms)\/(\d+)\/exports(\/.*)?$/);
  if (exportsMatch) {
    const [, kind, id, rest = ""] = exportsMatch;
    const resource =
      kind === "tms"
        ? connection.memories.find((memory) => String(memory.id) === id)
        : findGlossary(connection, id);
    if (!resource) {
      return crowdinError(res, 404, kind === "tms" ? "TM Not Found" : "Glossary Not Found");
    }
    return routeExports(connection, kind, resource, method, rest, body, res);
  }

  const importsMatch = path.match(/^\/(glossaries|tms)\/(\d+)\/imports(?:\/([^/]+))?$/);
  if (importsMatch) {
    const [, kind, id, importId] = importsMatch;
    const resources = kind === "tms" ? connection.memories : connection.glossaries;
    const resource = resources.find((item) => String(item.id) === id);
    if (!resource) return crowdinError(res, 404, "Not Found");
    return routeImports(connection, kind, resource, method, importId, body, res);
  }

  if (method === "POST" && path === "/glossaries") {
    return addLibrary(connection, "glossaries", body, glossaryResource, res);
  }
  if (method === "POST" && path === "/tms") {
    return addLibrary(connection, "memories", body, memoryResource, res);
  }
  if (method === "POST" && path === "/storages") {
    const id = nextId++;
    connection.storages.set(id, body.content);
    return send(res, 201, { data: { id, fileName: body.fileName } });
  }

  // Everything below is read-only.
  if (method !== "GET") return noRoute(method, path, res);

  if (path === "/languages") {
    return send(res, 200, page(Object.keys(LOCALES).map(languageResource), query, 25));
  }

  const segmentsMatch = path.match(/^\/tms\/(\d+)\/segments$/);
  if (segmentsMatch) {
    const memory = connection.memories.find((item) => String(item.id) === segmentsMatch[1]);
    if (!memory) return crowdinError(res, 404, "TM Not Found");
    return send(res, 200, page((memory.segments ?? []).map(segmentResource), query, 25));
  }

  if (path === "/user") {
    return connection.user
      ? send(res, 200, { data: { avatarUrl: "", createdAt: CREATED_AT, ...connection.user } })
      : noRoute(method, path, res);
  }

  if (path === "/projects") {
    return send(res, 200, page(connection.projects.map(projectResource), query, 25));
  }

  if (path === "/user/tasks") {
    const tasks = connection.projects
      .filter((project) => (query.get("projectId") ?? String(project.id)) === String(project.id))
      .flatMap((project) =>
        project.tasks
          .filter((task) => (task.assignees ?? []).some(({ id }) => id === connection.userId))
          .map((task) => ({ ...taskResource(task, project), isArchived: false })),
      )
      .sort((left, right) => right.id - left.id);
    return send(res, 200, page(tasks, query, 25));
  }

  if (path === "/glossaries") {
    let glossaries = connection.mode === "empty" ? [] : connection.glossaries;
    const filter = query.get("filter")?.toLowerCase();
    if (filter) {
      glossaries = glossaries.filter((glossary) => glossary.name.toLowerCase().includes(filter));
    }
    const sorted = sortGlossaries(glossaries, query.get("orderBy") ?? "");
    return send(res, 200, page(sorted.map(glossaryResource), query, 25));
  }

  const memoryMatch = path.match(/^\/tms(?:\/(\d+))?$/);
  if (memoryMatch) {
    if (!memoryMatch[1]) {
      return send(res, 200, page(connection.memories.map(memoryResource), query, 25));
    }
    const memory = connection.memories.find((item) => String(item.id) === memoryMatch[1]);
    return memory
      ? send(res, 200, { data: memoryResource(memory) })
      : crowdinError(res, 404, "TM Not Found");
  }

  const match = path.match(/^\/glossaries\/(\d+)(?:\/(concepts|terms)(?:\/(\d+))?)?$/);
  if (match) {
    const [, glossaryId, collection, itemId] = match;
    const glossary = findGlossary(connection, glossaryId);
    if (!glossary) return crowdinError(res, 404, "Glossary Not Found");
    if (!collection) return send(res, 200, { data: glossaryResource(glossary) });

    const owned = (item) => ({ ...item, glossaryId: glossary.id });
    if (collection === "concepts") {
      const concepts = (glossary.concepts ?? []).map(owned);
      if (!itemId) return send(res, 200, page(concepts.map(conceptResource), query, 25));
      const concept = concepts.find((item) => String(item.id) === itemId);
      return concept
        ? send(res, 200, { data: conceptResource(concept) })
        : crowdinError(res, 404, "Concept Not Found");
    }

    let terms = (glossary.terms ?? []).map(owned);
    if (!itemId) {
      const conceptId = query.get("conceptId");
      const languageId = query.get("languageId");
      if (conceptId) terms = terms.filter((term) => String(term.conceptId) === conceptId);
      if (languageId) terms = terms.filter((term) => term.languageId === languageId);
      return send(res, 200, page(terms.map(termResource), query, 25));
    }
    const term = terms.find((item) => String(item.id) === itemId);
    return term
      ? send(res, 200, { data: termResource(term) })
      : crowdinError(res, 404, "Term Not Found");
  }

  return noRoute(method, path, res);
}

async function handleApi(req, res) {
  const url = new URL(req.url ?? "/", "https://api.crowdin-mock.test");
  if (url.pathname.startsWith(DOWNLOAD_PREFIX)) {
    return sendDownload(req, url.pathname.slice(DOWNLOAD_PREFIX.length), res);
  }
  if (url.pathname === "/oauth/token" && req.method === "POST") return handleToken(req, res);
  if (!url.pathname.startsWith(API_PREFIX)) {
    return crowdinError(res, 404, "Not Found");
  }
  const path = url.pathname.slice(API_PREFIX.length) || "/";
  const token = (req.headers.authorization ?? "").replace(/^Bearer\s+/i, "");
  const connection = connectionOf(token);
  if (!connection) {
    return crowdinError(res, 401, "Unauthorized");
  }
  const request = {
    method: req.method,
    path,
    query: Object.fromEntries(url.searchParams),
    at: new Date().toISOString(),
  };
  connection.requests.push(request);
  // A storage takes the file itself, with its name in a header.
  const body =
    path === "/storages" && req.method === "POST"
      ? { fileName: req.headers["crowdin-api-filename"], content: await readText(req) }
      : await readJson(req);
  if (req.method !== "GET") request.body = body;
  return routeApi(connection, req.method ?? "GET", path, url.searchParams, body, res);
}

// ---- Test controls ------------------------------------------------------------------------------

async function handleControl(req, res) {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (url.pathname === "/health") return send(res, 200, { ok: true });
  if (url.pathname === "/oauth/authorize") return authorize(url.searchParams, res);

  const match = url.pathname.match(/^\/connections\/([^/]+)(?:\/(mode|projects|requests|tasks|translations))?$/);
  if (!match) return send(res, 404, { error: "not_found" });
  const token = decodeURIComponent(match[1]);
  const action = match[2];

  if (!action && req.method === "PUT") {
    const body = await readJson(req);
    connections.set(token, {
      projects: (body.projects ?? []).map((project) => ({
        ...project,
        branches: project.branches ?? [],
        directories: project.directories ?? [],
        files: project.files ?? [],
        strings: project.strings ?? [],
        translations: (project.translations ?? []).map((translation) => ({
          ...translation,
          createdAt: translation.createdAt ?? "2026-12-01T00:00:00+00:00",
        })),
        approvals: project.approvals ?? [],
        members: project.members ?? [],
        comments: project.comments ?? [],
        tasks: project.tasks ?? [],
        preTranslations: [],
      })),
      glossaries: body.glossaries ?? [],
      memories: body.memories ?? [],
      userId: body.userId ?? null,
      user: body.user ?? null,
      oauthApp: body.oauthApp ?? null,
      exports: new Map(),
      imports: new Map(),
      storages: new Map(),
      mode: "normal",
      requests: [],
    });
    return send(res, 204);
  }
  if (!action && req.method === "DELETE") {
    connections.delete(token);
    return send(res, 204);
  }

  const connection = connections.get(token);
  if (!connection) return send(res, 404, { error: "unknown_connection" });

  if (action === "mode" && req.method === "PUT") {
    const { mode } = await readJson(req);
    if (!MODES.has(mode)) return send(res, 400, { error: "invalid_mode" });
    connection.mode = mode;
    return send(res, 204);
  }
  if (action === "tasks" && req.method === "PUT") {
    const { ids, status } = await readJson(req);
    const tasks = connection.projects.flatMap((project) =>
      project.tasks.filter((task) => ids?.includes(task.id)),
    );
    if (!TASK_STATUSES.has(status) || tasks.length === 0 || tasks.length !== ids.length) {
      return send(res, 400, { error: "invalid_tasks" });
    }
    for (const task of tasks) Object.assign(task, { status, updatedAt: new Date().toISOString() });
    return send(res, 204);
  }
  if (action === "translations" && req.method === "PUT") {
    const { projectId, path, languageId, texts, approved } = await readJson(req);
    const project = connection.projects.find((item) => item.id === projectId);
    const file = project?.files.find((item) => pathOf(item, project) === path);
    const strings = Object.keys(texts ?? {}).map((identifier) =>
      project?.strings.find(
        (string) => string.fileId === file?.id && string.identifier === identifier,
      ),
    );
    if (strings.length === 0 || strings.includes(undefined)) {
      return send(res, 400, { error: "invalid_translations" });
    }
    for (const string of strings) {
      const text = texts[string.identifier];
      const { id } = addTranslation(project, { stringId: string.id, languageId, text });
      if (approved) project.approvals.push({ id: nextId++, translationId: id });
    }
    return send(res, 204);
  }
  if (action === "projects" && req.method === "GET") {
    return send(res, 200, { projects: connection.projects });
  }
  if (action === "requests" && req.method === "GET") {
    return send(res, 200, { requests: connection.requests });
  }
  return send(res, 405, { error: "method_not_allowed" });
}

function guard(handler) {
  return (req, res) => {
    Promise.resolve(handler(req, res)).catch((error) => {
      console.error("crowdin-mock:", error);
      if (!res.headersSent) send(res, 400, { error: "bad_request" });
    });
  };
}

createServer(guard(handleApi)).listen(API_PORT, () =>
  console.log(`crowdin-mock: API on port ${API_PORT}`),
);

createServer(guard(handleControl)).listen(CONTROL_PORT, () =>
  console.log(`crowdin-mock: controls on http://localhost:${CONTROL_PORT}`),
);
