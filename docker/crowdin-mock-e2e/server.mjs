// Stands in for the Crowdin API v2 (https://support.crowdin.com/developer/api/v2/) with the calls
// behind live Crowdin glossaries (projects, glossaries, concepts and terms) and TMS jobs (tasks,
// members, files, strings, translations, approvals and comments).
//
// - The API is at https://api.crowdin-mock.test/api/v2 inside the stack. Docker lets a container's
//   own user listen on 443, and the base URL a test saves has no port.
// - Each Crowdin connection is a personal access token. Everything the API answers comes from the
//   data a test loaded for that token, so tests never see each other's projects or glossaries. An
//   unknown token gets 401, as Crowdin does.
// - Tests use the control API on plain HTTP port 4050:
//     PUT    /connections/{token}           load { projects, glossaries }, back to "normal"
//     PUT    /connections/{token}/mode      { "mode": "normal" | "empty" | "fail" }
//     GET    /connections/{token}/requests  every API request made with the token, oldest first,
//                                           with the body of each write
//     DELETE /connections/{token}           forget the token
//   "empty": the account has no glossaries. "fail": every API call answers 503, as in an outage.
// - Writes: a task's title, description, deadline and assignees, a string's translation and a
//   string's comment. They change the loaded data, so a later read shows them. Any other write, or
//   a call that is not listed here, gets 404 and is logged and recorded.
// - Strings can be filtered with the CroQL the content editor sends (see croqlMatcher). Any other
//   CroQL gets 400 and is logged.
import { copyFileSync, readFileSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import { createServer as createHttpsServer } from "node:https";

const API_PORT = 443;
const CONTROL_PORT = 4050;
const API_PREFIX = "/api/v2";
const CERT_DIR = "/app/certs";
const MODES = new Set(["normal", "empty", "fail"]);

/** token -> { projects, glossaries, mode, requests, nextId } */
const connections = new Map();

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

const CREATED_AT = "2026-12-01T00:00:00+00:00";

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

// ---- TMS jobs -----------------------------------------------------------------------------------

function memberResource(member) {
  return {
    id: member.id,
    username: member.username,
    fullName: member.fullName ?? member.username,
    avatarUrl: null,
    role: member.role ?? "translator",
  };
}

function taskResource(project, task) {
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

function fileResource(file) {
  return {
    id: file.id,
    branchId: null,
    directoryId: null,
    name: file.name,
    title: null,
    type: "json",
    path: `/${file.name}`,
    status: "active",
    revisionId: 1,
  };
}

function stringResource(project, string) {
  return {
    id: string.id,
    projectId: project.id,
    fileId: string.fileId,
    branchId: null,
    directoryId: null,
    identifier: string.identifier,
    text: string.text,
    type: "text",
    context: string.context ?? null,
    isHidden: false,
    labelIds: [],
  };
}

function translationResource(translation) {
  return {
    id: translation.id,
    text: translation.text,
    createdAt: translation.createdAt ?? CREATED_AT,
    stringId: translation.stringId,
    languageId: translation.languageId,
  };
}

function commentResource(project, comment) {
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

function progressResource(project, languageId, strings) {
  const total = strings.length;
  const translated = strings.filter((string) => isTranslated(project, string, languageId)).length;
  const approved = strings.filter((string) => isApproved(project, string, languageId)).length;
  const percent = (count) => (total === 0 ? 0 : Math.round((count / total) * 100));
  return {
    languageId,
    words: { total, translated, approved },
    phrases: { total, translated, approved },
    translationProgress: percent(translated),
    approvalProgress: percent(approved),
  };
}

function translationsOf(project, string, languageId) {
  return project.translations.filter(
    (item) => item.stringId === string.id && item.languageId === languageId,
  );
}

function isTranslated(project, string, languageId) {
  return translationsOf(project, string, languageId).length > 0;
}

function isApproved(project, string, languageId) {
  return translationsOf(project, string, languageId).some((item) => item.isApproved);
}

function hasUnresolvedIssue(project, string) {
  return project.comments.some((item) => item.stringId === string.id && item.type === "issue");
}

const LANGUAGE_SUMMARY =
  /^count of languages summary where \(language = @language:"([^"]+)" and (.+)\) (= 0|> 0)$/;

/** Whether a string is in this state in a language, or null for a state this mock does not know. */
function languageStateMatcher(project, languageId, state) {
  const translated = (string) => isTranslated(project, string, languageId);
  const approved = (string) => isApproved(project, string, languageId);
  switch (state) {
    case "is translated":
      return translated;
    case "is approved":
      return approved;
    case "is translated and not is approved":
      return (string) => translated(string) && !approved(string);
    default:
      return null;
  }
}

/** One condition of the CroQL the content editor sends, or null for one this mock does not know. */
function croqlCondition(project, condition) {
  const file = condition.match(/^id of file = (\d+)$/);
  if (file) return (string) => string.fileId === Number(file[1]);
  if (condition === "not is hidden") return () => true;
  if (condition === "is hidden") return () => false;
  if (condition === "count of comments where (has unresolved issue) = 0") {
    return (string) => !hasUnresolvedIssue(project, string);
  }

  const summary = condition.match(LANGUAGE_SUMMARY);
  if (!summary) return null;
  const [, languageId, state, count] = summary;
  const matches = languageStateMatcher(project, languageId, state);
  if (!matches) return null;
  return count === "= 0" ? (string) => !matches(string) : matches;
}

/** A filter for the conditions joined by "and" outside parentheses, or null when one is unknown. */
function croqlMatcher(project, croql) {
  const conditions = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < croql.length; index += 1) {
    if (croql[index] === "(") depth += 1;
    if (croql[index] === ")") depth -= 1;
    if (depth === 0 && croql.startsWith(" and ", index)) {
      conditions.push(croql.slice(start, index));
      start = index + " and ".length;
    }
  }
  conditions.push(croql.slice(start));
  const matchers = conditions.map((condition) => croqlCondition(project, condition));
  return matchers.includes(null) ? null : (string) => matchers.every((matches) => matches(string));
}

function sameId(value, id) {
  return value === null || String(id) === value;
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

function saveTranslation(connection, project, { stringId, languageId, text }) {
  const translation = {
    id: connection.nextId++,
    stringId,
    languageId,
    text,
    createdAt: new Date().toISOString(),
  };
  project.translations.push(translation);
  return translation;
}

/** Answers a call about one project. Returns false for a call this mock does not have. */
function routeProject({ connection, project, method, path, query, body, res }) {
  const call = `${method} ${path.replace(/\/\d+/g, "/:id")}`;
  const ids = [...path.matchAll(/\/(\d+)/g)].map((match) => Number(match[1]));
  const sendPage = (items) => send(res, 200, page(items, query, 25));

  switch (call) {
    case "GET ":
      return send(res, 200, { data: projectResource(project) });
    case "GET /members":
      return sendPage(project.members.map(memberResource));
    // The mock's files are all at the root of a project without branches.
    case "GET /branches":
    case "GET /directories":
    case "GET /labels":
    case "GET /screenshots":
      return sendPage([]);
    case "GET /files":
      return sendPage(project.files.map(fileResource));
    case "GET /languages/progress":
      return sendPage(
        (project.targetLanguageIds ?? []).map((id) =>
          progressResource(project, id, project.strings),
        ),
      );
    case "GET /files/:id/languages/progress": {
      const strings = project.strings.filter((string) => string.fileId === ids[0]);
      return sendPage(
        (project.targetLanguageIds ?? []).map((id) => progressResource(project, id, strings)),
      );
    }
    case "GET /tasks": {
      const newestFirst = [...project.tasks].sort((left, right) => right.id - left.id);
      return sendPage(newestFirst.map((task) => taskResource(project, task)));
    }
    case "GET /tasks/:id":
    case "PATCH /tasks/:id": {
      const task = project.tasks.find((item) => item.id === ids[0]);
      if (!task) return crowdinError(res, 404, "Task Not Found");
      if (method === "PATCH" && !patchTask(project, task, body)) {
        return crowdinError(res, 400, "Invalid task patch");
      }
      return send(res, 200, { data: taskResource(project, task) });
    }
    case "GET /tasks/:id/comments":
      return sendPage([]);
    case "GET /strings": {
      const croql = query.get("croql");
      const matches = croql ? croqlMatcher(project, croql) : () => true;
      if (!matches) {
        console.log(`crowdin-mock: unknown CroQL ${croql}`);
        return crowdinError(res, 400, "Unknown CroQL");
      }
      const strings = project.strings.filter(
        (string) => sameId(query.get("fileId"), string.fileId) && matches(string),
      );
      return sendPage(strings.map((string) => stringResource(project, string)));
    }
    case "GET /strings/:id": {
      const string = project.strings.find((item) => item.id === ids[0]);
      return string
        ? send(res, 200, { data: stringResource(project, string) })
        : crowdinError(res, 404, "String Not Found");
    }
    case "GET /translations":
      return sendPage(
        project.translations
          .filter(
            (item) =>
              sameId(query.get("stringId"), item.stringId) &&
              sameId(query.get("languageId"), item.languageId),
          )
          .map(translationResource),
      );
    case "POST /translations": {
      if (!project.strings.some((string) => string.id === body.stringId) || !body.text) {
        return crowdinError(res, 400, "Invalid translation");
      }
      const translation = saveTranslation(connection, project, body);
      return send(res, 201, { data: translationResource(translation) });
    }
    case "PATCH /translations": {
      // The app replaces one translation's text at a time.
      const [patch] = Array.isArray(body) ? body : [];
      const translation = project.translations.find((item) => `/${item.id}` === patch?.path);
      if (patch?.op !== "replace" || !translation || !patch.value?.text) {
        return crowdinError(res, 400, "Invalid translation patch");
      }
      translation.text = patch.value.text;
      return send(res, 200, { data: [{ data: translationResource(translation) }] });
    }
    case "GET /approvals": {
      const approvals = project.translations.filter((item) => {
        const string = project.strings.find((candidate) => candidate.id === item.stringId);
        return (
          item.isApproved &&
          sameId(query.get("stringId"), item.stringId) &&
          sameId(query.get("languageId"), item.languageId) &&
          sameId(query.get("fileId"), string?.fileId)
        );
      });
      return sendPage(
        approvals.map(({ id, stringId, languageId }) => ({
          id,
          translationId: id,
          stringId,
          languageId,
        })),
      );
    }
    case "GET /comments":
      return sendPage(
        project.comments
          .filter(
            (item) =>
              sameId(query.get("stringId"), item.stringId) &&
              sameId(query.get("targetLanguageId"), item.languageId) &&
              sameId(query.get("type"), item.type),
          )
          .map((item) => commentResource(project, item)),
      );
    case "POST /comments": {
      if (!project.strings.some((string) => string.id === body.stringId) || !body.text) {
        return crowdinError(res, 400, "Invalid comment");
      }
      const comment = {
        id: connection.nextId++,
        stringId: body.stringId,
        languageId: body.targetLanguageId,
        text: body.text,
        type: body.type,
        issueType: body.issueType,
        createdAt: new Date().toISOString(),
      };
      project.comments.push(comment);
      return send(res, 201, { data: commentResource(project, comment) });
    }
    default:
      break;
  }

  const byLanguage = path.match(/^\/languages\/([^/]+)\/(translations|progress)$/);
  if (method === "GET" && byLanguage) {
    const [, languageId, collection] = byLanguage;
    if (collection === "progress") {
      return sendPage(
        project.files.map((file) => ({
          ...progressResource(
            project,
            languageId,
            project.strings.filter((string) => string.fileId === file.id),
          ),
          fileId: file.id,
        })),
      );
    }
    const stringIds = query.get("stringIds")?.split(",");
    return sendPage(
      project.translations
        .filter(
          (item) =>
            item.languageId === languageId &&
            (!stringIds || stringIds.includes(String(item.stringId))),
        )
        .map((item) => ({
          stringId: item.stringId,
          contentType: "text/plain",
          translationId: item.id,
          text: item.text,
          createdAt: item.createdAt ?? CREATED_AT,
        })),
    );
  }

  return false;
}

function routeApi(connection, method, path, query, body, res) {
  if (connection.mode === "fail") {
    return crowdinError(res, 503, "Service Unavailable");
  }

  const inProject = path.match(/^\/projects\/(\d+)(\/.*)?$/);
  if (inProject) {
    const project = connection.projects.find((item) => String(item.id) === inProject[1]);
    if (!project) return crowdinError(res, 404, "Project Not Found");
    const answered = routeProject({
      connection,
      project,
      method,
      path: inProject[2] ?? "",
      query,
      body,
      res,
    });
    if (answered !== false) return answered;
  }

  if (method !== "GET") {
    console.log(`crowdin-mock: refused ${method} ${path}`);
    return crowdinError(res, 404, "The e2e Crowdin mock does not have this write");
  }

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

  console.log(`crowdin-mock: no route for ${method} ${path}`);
  return crowdinError(res, 404, "Not Found");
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
  const method = req.method ?? "GET";
  const body = await readJson(req);
  connection.requests.push({
    method,
    path,
    query: Object.fromEntries(url.searchParams),
    ...(method === "GET" ? {} : { body }),
    at: new Date().toISOString(),
  });
  return routeApi(connection, method, path, url.searchParams, body, res);
}

// ---- Test controls ------------------------------------------------------------------------------

async function handleControl(req, res) {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (url.pathname === "/health") return send(res, 200, { ok: true });

  const match = url.pathname.match(/^\/connections\/([^/]+)(?:\/(mode|requests))?$/);
  if (!match) return send(res, 404, { error: "not_found" });
  const token = decodeURIComponent(match[1]);
  const action = match[2];

  if (!action && req.method === "PUT") {
    const body = await readJson(req);
    connections.set(token, {
      projects: (body.projects ?? []).map((project) => ({
        members: [],
        files: [],
        strings: [],
        tasks: [],
        translations: [],
        comments: [],
        ...project,
      })),
      glossaries: body.glossaries ?? [],
      mode: "normal",
      requests: [],
      // Ids of what the app creates, above any a test loads.
      nextId: 900_000_000,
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
