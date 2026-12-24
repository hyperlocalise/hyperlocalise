// Stands in for Sanity with the calls that apps/hyperlocalise-web/src/lib/sanity and go-svc make to its
// Management API and its Content Lake (https://www.sanity.io/docs/http-reference). It is written from that
// documentation, and has not been compared with a real project.
//
// - docker/mock-gateway-e2e answers at https://api.sanity.io and https://harbour1.api.sanity.io, and
//   passes each call on to port 4261. Sanity gives every project a host of its own, and the gateway needs
//   its hosts in advance, so every test has the project "harbour1" with the dataset "production".
// - What the project holds depends on the token, so tests never see each other's. Any other token gets
//   401.
// - Queries run through groq-js, Sanity's own GROQ library, over the documents of the "published" or the
//   "drafts" perspective.
// - A mutation call saves all of its documents or none. It refuses to create a document that exists, and
//   a reference to a missing document unless the reference is weak.
// - Tests use the control API on plain HTTP port 4260:
//     PUT    /tokens/{token}                      load a project: { documents: [{ _id, _type, … }] }
//     PUT    /tokens/{token}/mode                 { "mode": "normal" | "expired" | "busy" | "failing",
//                                                 "times": 2, "after": 1 }
//     GET    /tokens/{token}/documents            { <id>: document } as they are now, drafts included
//     PATCH  /tokens/{token}/documents/{id}       fields that an editor changed or a new document
//     DELETE /tokens/{token}/documents/{id}
//     POST   /tokens/{token}/documents/{id}/publish   puts the draft in place of the document
//   "expired": every call answers 401. "busy": the next `times` calls answer 429. "failing": after
//   `after` more mutation calls, the next `times` answer 500. Both are normal again after that.
// - Any other call gets 404 and a log line.
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";

import { evaluate, parse } from "groq-js";

const API_PORT = 4261;
const CONTROL_PORT = 4260;
const MANAGEMENT_HOST = "api.sanity.io";
const PROJECT = "harbour1";
const DATASET = "production";
const MODES = new Set(["normal", "expired", "busy", "failing"]);
const DRAFT = "drafts.";

/** token -> { documents, mode, times, after }. Documents are by id. */
const tokens = new Map();

/** An answer other than 200, thrown from anywhere in a handler. */
class HttpError extends Error {}
const refuse = (status, message) => Object.assign(new HttpError(message), { status });
const notFound = () => refuse(404, "Not Found");

function send(res, status, body) {
  if (body === undefined) {
    res.writeHead(status);
    return res.end();
  }
  res.writeHead(status, { "content-type": "application/json" });
  return res.end(JSON.stringify(body));
}

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString("utf8");
  return text ? JSON.parse(text) : {};
}

function found(map, id) {
  const value = map.get(id);
  if (!value) throw notFound();
  return value;
}

// ---- The Content Lake ---------------------------------------------------------------------------

const publishedId = (id) => id.replace(DRAFT, "");

/** Saves a whole document. Sanity's times are in whole seconds. */
function save(documents, document) {
  const now = new Date().toISOString().replace(/\.\d+Z$/, "Z");
  const saved = {
    ...document,
    _createdAt: document._createdAt ?? documents.get(document._id)?._createdAt ?? now,
    _updatedAt: now,
    _rev: randomUUID(),
  };
  documents.set(saved._id, saved);
  return saved;
}

/** The documents that a query sees. A draft takes the place, and the id, of its document. */
function inPerspective(documents, perspective) {
  const published = [...documents.values()].filter(({ _id }) => !_id.startsWith(DRAFT));
  if (perspective === "published") return published;
  if (perspective !== "drafts" && perspective !== "previewDrafts") {
    throw refuse(400, `This stand-in does not know the perspective ${perspective}`);
  }
  const visible = new Map(
    [...published, ...[...documents.values()].filter(({ _id }) => _id.startsWith(DRAFT))].map(
      (document) => [
        publishedId(document._id),
        { ...document, _id: publishedId(document._id), _originalId: document._id },
      ],
    ),
  );
  return [...visible.values()];
}

async function runQuery(documents, params) {
  const variables = Object.fromEntries(
    [...params]
      .filter(([name]) => name.startsWith("$"))
      .map(([name, value]) => [name.slice(1), JSON.parse(value)]),
  );
  const query = params.get("query");
  const dataset = inPerspective(documents, params.get("perspective") ?? "published");
  let tree;
  try {
    tree = parse(query, { params: variables });
  } catch (error) {
    throw refuse(400, `The query cannot be read: ${error.message}`);
  }
  const value = await evaluate(tree, { dataset, params: variables });
  return { query, ms: 1, result: await value.get() };
}

/** The ids that a document refers to and cannot do without. */
function strongReferences(value) {
  if (value === null || typeof value !== "object") return [];
  if (typeof value._ref === "string") return value._weak ? [] : [value._ref];
  return Object.values(value).flatMap(strongReferences);
}

function mutate(account, { mutations }) {
  const documents = new Map(account.documents);
  const results = mutations.map((mutation) => {
    const [[operation, document]] = Object.entries(mutation);
    if (operation !== "create" && operation !== "createOrReplace") {
      throw refuse(400, `This stand-in does not know the mutation ${operation}`);
    }
    if (typeof document._type !== "string") throw refuse(400, "A document needs a _type");
    const id = document._id ?? randomUUID();
    const exists = documents.has(id);
    if (operation === "create" && exists) throw refuse(409, `Document ${id} already exists`);
    const saved = save(documents, { ...document, _id: id });
    return { id, operation: exists ? "update" : "create", document: saved };
  });
  for (const { id, document } of results) {
    const missing = strongReferences(document).find((reference) => !documents.has(reference));
    if (missing) throw refuse(409, `Document ${id} refers to ${missing}, which does not exist`);
  }
  account.documents = documents;
  return { transactionId: randomUUID(), results };
}

// ---- What the app calls -------------------------------------------------------------------------

/** What the call's token reaches. */
function authorize(req) {
  const account = tokens.get(req.headers.authorization?.replace(/^Bearer /, ""));
  if (!account || account.mode === "expired") {
    throw refuse(401, "Unauthorized - Session not found");
  }
  if (account.mode === "busy") {
    spend(account);
    throw refuse(429, "Too Many Requests");
  }
  return account;
}

function spend(account) {
  account.times -= 1;
  if (account.times <= 0) account.mode = "normal";
}

async function handleService(req, res) {
  const { pathname, searchParams } = new URL(req.url, "http://localhost");
  const account = authorize(req);
  const [, version, ...path] = pathname.split("/").map(decodeURIComponent);
  if (!/^v\d{4}-\d{2}-\d{2}$/.test(version)) throw notFound();
  const call = `${req.method} ${path.join("/")}`;

  if (req.headers.host === MANAGEMENT_HOST) {
    if (call === "GET projects") {
      return send(res, 200, [{ id: PROJECT, displayName: "Harbour", isDisabledByUser: false }]);
    }
    if (call === `GET projects/${PROJECT}/datasets`) {
      return send(res, 200, [{ name: DATASET, aclMode: "private" }]);
    }
    throw notFound();
  }
  if (req.headers.host !== `${PROJECT}.${MANAGEMENT_HOST}`) throw notFound();
  if (call === `GET data/query/${DATASET}`) {
    return send(res, 200, await runQuery(account.documents, searchParams));
  }
  if (call !== `POST data/mutate/${DATASET}`) throw notFound();
  if (account.mode === "failing") {
    if (account.after <= 0) {
      spend(account);
      throw refuse(500, "Internal Server Error");
    }
    account.after -= 1;
  }
  return send(res, 200, mutate(account, await readJson(req)));
}

// ---- The test controls --------------------------------------------------------------------------

async function handleControl(req, res) {
  const { pathname } = new URL(req.url, "http://localhost");
  if (pathname === "/health") return send(res, 200, { ok: true });
  const [, root, token, kind, id, action] = pathname.split("/").map(decodeURIComponent);
  if (root !== "tokens") throw notFound();

  if (!kind && req.method === "PUT") {
    const documents = new Map();
    for (const document of (await readJson(req)).documents) save(documents, document);
    tokens.set(token, { documents, mode: "normal", times: 0, after: 0 });
    return send(res, 204);
  }
  const account = found(tokens, token);
  if (kind === "mode" && req.method === "PUT") {
    const { mode, times = 1, after = 0 } = await readJson(req);
    if (!MODES.has(mode)) throw refuse(400, "mode");
    Object.assign(account, { mode, times, after });
    return send(res, 204);
  }
  if (kind !== "documents") throw notFound();
  const { documents } = account;
  if (!id && req.method === "GET") return send(res, 200, Object.fromEntries(documents));
  if (req.method === "PATCH") {
    save(documents, { ...documents.get(id), ...(await readJson(req)), _id: id });
    return send(res, 204);
  }
  if (action === "publish" && req.method === "POST") {
    save(documents, { ...found(documents, DRAFT + id), _id: id });
    documents.delete(DRAFT + id);
    return send(res, 204);
  }
  if (action || req.method !== "DELETE") throw notFound();
  found(documents, id);
  documents.delete(id);
  return send(res, 204);
}

function guard(handler) {
  return (req, res) => {
    handler(req, res).catch((error) => {
      if (error.status === 404) {
        console.error(`sanity-mock: no answer for ${req.method} ${req.url}`);
      } else if (!(error instanceof HttpError)) {
        console.error("sanity-mock:", error);
      }
      if (res.headersSent) return res.end();
      const { status, message } =
        error instanceof HttpError ? error : refuse(500, "Internal Server Error");
      return send(res, status, { statusCode: status, error: message, message });
    });
  };
}

for (const [name, handler, port] of [
  ["Sanity", handleService, API_PORT],
  ["controls", handleControl, CONTROL_PORT],
]) {
  createServer(guard(handler)).listen(port, "0.0.0.0", () =>
    console.log(`sanity-mock: ${name} on port ${port}`),
  );
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => process.exit(0));
}
