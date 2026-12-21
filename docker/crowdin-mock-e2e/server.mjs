// Stands in for the Crowdin API v2 (https://support.crowdin.com/developer/api/v2/) with the reads
// behind live Crowdin glossaries: projects, glossaries, concepts and terms. The web app lists
// projects and glossaries; go-svc reads one glossary, its concepts and their terms.
//
// - The API is at https://api.crowdin-mock.test/api/v2 inside the stack. Docker lets a container's
//   own user listen on 443, and the base URL a test saves has no port.
// - Each Crowdin connection is a personal access token. Everything the API answers comes from the
//   data a test loaded for that token, so tests never see each other's projects or glossaries. An
//   unknown token gets 401, as Crowdin does.
// - Tests use the control API on plain HTTP port 4050:
//     PUT    /connections/{token}           load { projects, glossaries }, back to "normal"
//     PUT    /connections/{token}/mode      { "mode": "normal" | "empty" | "fail" }
//     GET    /connections/{token}/requests  every API request made with the token, oldest first
//     DELETE /connections/{token}           forget the token
//   "empty": the account has no glossaries. "fail": every API call answers 503, as in an outage.
// - The mock is read-only. A write, or a call that is not listed here, gets 404 and is logged and
//   recorded, so a test can see that nothing tried to change Crowdin.
import { copyFileSync, readFileSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import { createServer as createHttpsServer } from "node:https";

const API_PORT = 443;
const CONTROL_PORT = 4050;
const API_PREFIX = "/api/v2";
const CERT_DIR = "/app/certs";
const MODES = new Set(["normal", "empty", "fail"]);

/** token -> { projects, glossaries, mode, requests } */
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

function routeApi(connection, method, path, query, res) {
  if (connection.mode === "fail") {
    return crowdinError(res, 503, "Service Unavailable");
  }
  if (method !== "GET") {
    console.log(`crowdin-mock: refused ${method} ${path}`);
    return crowdinError(res, 404, "The e2e Crowdin mock is read-only");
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

function handleApi(req, res) {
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
  connection.requests.push({
    method: req.method,
    path,
    query: Object.fromEntries(url.searchParams),
    at: new Date().toISOString(),
  });
  // A body is never read: the mock is read-only.
  req.resume();
  return routeApi(connection, req.method ?? "GET", path, url.searchParams, res);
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
      projects: body.projects ?? [],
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
