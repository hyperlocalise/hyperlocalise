// Stands in for the Crowdin API v2 (https://support.crowdin.com/developer/api/v2/) with the calls
// behind live Crowdin projects and glossaries:
// - Glossaries, concepts and terms, read-only. The web app lists glossaries; go-svc reads one
//   glossary, its concepts and their terms.
// - Projects with their members, branches, directories, files, strings, translations, approvals,
//   comments and progress. The content editor also writes: it adds, changes and removes
//   translations, removes approvals, hides strings and adds comments.
// - Tasks, which are TMS jobs in the app. It changes a task's title, description, deadline and
//   assignees.
// A write changes the token's data, so the next read shows it.
//
// - The API is at https://api.crowdin-mock.test/api/v2 inside the stack. Docker lets a container's
//   own user listen on 443, and the base URL a test saves has no port.
// - Each Crowdin connection is a personal access token. Everything the API answers comes from the
//   data a test loaded for that token, so tests never see each other's projects or glossaries. An
//   unknown token gets 401, as Crowdin does.
// - Tests use the control API on plain HTTP port 4050:
//     PUT    /connections/{token}           load { projects, glossaries }, back to "normal".
//                                         A project may hold members, branches, directories,
//                                         files, strings, translations, approvals, comments and
//                                         tasks, each a flat list
//     PUT    /connections/{token}/mode      { "mode": "normal" | "empty" | "fail" }
//     GET    /connections/{token}/projects  the projects as Crowdin holds them now
//     GET    /connections/{token}/requests  every API request made with the token, oldest first,
//                                           with the body of each write
//     DELETE /connections/{token}           forget the token
//   "empty": the account has no glossaries. "fail": every API call answers 503, as in an outage.
// - A call that is not listed here, such as any write to a glossary, gets 404 and is logged and
//   recorded, so a test can see that nothing tried to change Crowdin.
// - Strings are filtered by the few CroQL conditions in `croqlCondition`. Any other gets 400.
// - There are no labels, screenshots or task comments: listing them answers an empty list.
import { copyFileSync, readFileSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import { createServer as createHttpsServer } from "node:https";

const API_PORT = 443;
const CONTROL_PORT = 4050;
const API_PREFIX = "/api/v2";
const CERT_DIR = "/app/certs";
const CREATED_AT = "2026-12-01T00:00:00+00:00";
const MODES = new Set(["normal", "empty", "fail"]);

/** token -> { projects, glossaries, mode, requests } */
const connections = new Map();

/** Ids of the translations and comments the app adds. Far above the ids tests choose. */
let nextId = 1_000_000_000;

function send(res, status, body) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(body === undefined ? "" : JSON.stringify(body));
}

function crowdinError(res, status, message) {
  send(res, status, { error: { code: status, message } });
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

function projectResource(project) {
  return {
    id: project.id,
    identifier: project.identifier ?? `project-${project.id}`,
    name: project.name,
    description: project.description ?? "",
    sourceLanguageId: project.sourceLanguageId ?? "en",
    targetLanguageIds: project.targetLanguageIds ?? [],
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

/** Answers a call below `/projects/{id}`. `path` is the rest, such as `/files`. */
function routeProject(project, method, path, query, body, res) {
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
      return pageOf(project.branches, branchResource);
    case "GET /directories":
      return pageOf(project.directories.filter(inScope), directoryResource);
    case "GET /files":
      return pageOf(project.files.filter(inScope), fileResource);
    case "GET /members":
      return pageOf(project.members, memberResource);
    case "GET /tasks":
      return pageOf(
        [...project.tasks].sort((left, right) => right.id - left.id),
        taskResource,
      );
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

function routeApi(connection, method, path, query, body, res) {
  if (connection.mode === "fail") {
    return crowdinError(res, 503, "Service Unavailable");
  }

  const projectMatch = path.match(/^\/projects\/(\d+)(\/.*)?$/);
  if (projectMatch) {
    const project = connection.projects.find((item) => String(item.id) === projectMatch[1]);
    if (!project) return crowdinError(res, 404, "Project Not Found");
    return routeProject(project, method, projectMatch[2] ?? "", query, body, res);
  }

  // Everything below is read-only.
  if (method !== "GET") return noRoute(method, path, res);

  if (path === "/projects") {
    return send(res, 200, page(connection.projects.map(projectResource), query, 25));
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
  if (!url.pathname.startsWith(API_PREFIX)) {
    return crowdinError(res, 404, "Not Found");
  }
  const path = url.pathname.slice(API_PREFIX.length) || "/";
  const token = (req.headers.authorization ?? "").replace(/^Bearer\s+/i, "");
  const connection = connections.get(token);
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
  const body = await readJson(req);
  if (req.method !== "GET") request.body = body;
  return routeApi(connection, req.method ?? "GET", path, url.searchParams, body, res);
}

// ---- Test controls ------------------------------------------------------------------------------

async function handleControl(req, res) {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (url.pathname === "/health") return send(res, 200, { ok: true });

  const match = url.pathname.match(/^\/connections\/([^/]+)(?:\/(mode|projects|requests))?$/);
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
      })),
      glossaries: body.glossaries ?? [],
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

// The CA certificate goes to the shared volume, for web and go-svc to trust.
copyFileSync(`${CERT_DIR}/ca.pem`, "/ca/ca.pem");

createHttpsServer(
  {
    key: readFileSync(`${CERT_DIR}/server-key.pem`),
    cert: readFileSync(`${CERT_DIR}/server.pem`),
  },
  guard(handleApi),
).listen(API_PORT, () => console.log(`crowdin-mock: API on https://api.crowdin-mock.test`));

createHttpServer(guard(handleControl)).listen(CONTROL_PORT, () =>
  console.log(`crowdin-mock: controls on http://localhost:${CONTROL_PORT}`),
);
