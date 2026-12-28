// Stands in for the Customer.io App API (https://docs.customer.io/integrations/api/app) with the calls
// that apps/hyperlocalise-web/src/lib/customer-io and go-svc make. It is written from that
// documentation, from Customer.io's own Go client, and from the recorded answers in
// src/lib/customer-io/*.real-api.fixture.ts. It has not been compared with a real account.
//
// - docker/mock-gateway-e2e answers at the real https://api.customer.io and https://api-eu.customer.io
//   and passes each call on to port 4331. A workspace is in one region, and the other one refuses its
//   key with 401.
// - Each App API key reaches a workspace of its own, so tests never see each other's. A workspace that
//   no test filled is empty.
// - Newsletters come in pages of two.
// - A message is only saved in a language that it already has. Marketers add languages in Customer.io.
// - A message with a Design Studio email refuses to be saved. The email is saved instead, in any
//   language that the caller adds first. It keeps languages in small letters.
// - Tests use the control API on plain HTTP port 4330:
//     PUT   /workspaces/{key}                 { "region": "us" | "eu", "campaigns": [resource],
//                                               "broadcasts": [...], "newsletters": [...],
//                                               "transactional": [...], "studio": [email] }
//                                             A resource is { id, name, messages: [message] }, a message
//                                             { id, name, type, <text>, languages: { "fr-FR": <text> } },
//                                             an email { id, name, <text>, languages }. The text is any
//                                             of subject, preheader_text, title and body. A message with
//                                             `managed` belongs to a Design Studio email.
//     PUT   /workspaces/{key}/mode            { "mode": "normal" | "expired" | "busy" | "failing",
//                                               "times": 3, "after": 1, "path": "/v1/campaigns/2" }
//     GET   /workspaces/{key}                 { messages: { <message id>: { <language>: <text> } },
//                                               studio: { <email id>: ... } }; "" is the default language
//     PATCH /workspaces/{key}/messages/{id}   what a marketer saves: { <language>: <text> }
//     PATCH /workspaces/{key}/studio/{id}     the same for an email
//   "expired": every call answers 401. "busy": the next `times` calls answer 429. "failing": after
//   `after` more saves, the next `times` saves answer 500, or with `path`, the next `times` calls whose
//   path starts with it. Both are normal again after that.
// - Any other call gets 404 and a log line.
import { createServer } from "node:http";

const API_PORT = 4331;
const CONTROL_PORT = 4330;
const PAGE_SIZE = 2;
const HOSTS = { us: "api.customer.io", eu: "api-eu.customer.io" };
const MODES = new Set(["normal", "expired", "busy", "failing"]);
const TEXT_FIELDS = ["subject", "preheader_text", "title", "body"];
/** What lists call their items, and what a resource calls its messages, one and many. */
const KINDS = {
  campaigns: { list: "campaigns", many: "actions", one: "action" },
  broadcasts: { list: "broadcasts", many: "actions", one: "action" },
  newsletters: { list: "newsletters", many: "contents", one: "content" },
  transactional: { list: "messages", many: "contents", one: "content" },
};

/** key -> { region, resources: { <kind>: Map }, studio: Map, mode, times, after, path } */
const workspaces = new Map();

/** An answer other than 200, thrown from anywhere in a handler. */
class HttpError extends Error {}
const refuse = (status, message) => Object.assign(new HttpError(message), { status });
const notFound = () => refuse(404, "Not in the Customer.io mock.");
const now = () => Math.floor(Date.now() / 1000);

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
  if (value === undefined) throw notFound();
  return value;
}

// ---- Workspaces ---------------------------------------------------------------------------------

/** What a message or an email says in one language. */
function newText(values) {
  const known = TEXT_FIELDS.flatMap((field) => (field in values ? [[field, values[field]]] : []));
  return { ...Object.fromEntries(known), updated: now() };
}

/** `texts` is by language. "" is the default one. */
function newTexts({ languages = {}, ...values }) {
  return new Map([
    ["", newText(values)],
    ...Object.entries(languages).map(([language, text]) => [language, newText(text)]),
  ]);
}

function newMessage(message) {
  const { id, name = "", type, managed = false } = message;
  return { id: `${id}`, name, type, managed, texts: newTexts(message) };
}

function loadWorkspace(key, filled = {}) {
  const byId = (items) => new Map(items.map((item) => [item.id, item]));
  const resources = Object.fromEntries(
    Object.keys(KINDS).map((kind) => [
      kind,
      byId(
        (filled[kind] ?? []).map(({ id, name, messages }) => ({
          id: `${id}`,
          name,
          messages: byId(messages.map(newMessage)),
        })),
      ),
    ]),
  );
  const studio = byId(
    (filled.studio ?? []).map((email) => ({
      id: email.id,
      name: email.name,
      texts: newTexts(email),
    })),
  );
  const workspace = { region: filled.region ?? "us", resources, studio, mode: "normal" };
  workspaces.set(key, workspace);
  return workspace;
}

/** Each language of a message is an item of its own, with its own id. */
function showMessage({ id, name, type, texts }, language) {
  const position = [...texts.keys()].indexOf(language);
  return {
    // Customer.io writes some ids as numbers.
    id: Number(position === 0 ? id : `${id}${position}`),
    deduplicate_id: `${id}:${language}`,
    name,
    layout: "",
    type,
    language,
    sending_state: "draft",
    ...texts.get(language),
  };
}

function showStudioEmail({ id, name, texts }, language = "") {
  const { subject = "", preheader_text = "", body = "", updated } = found(texts, language);
  return {
    ...(language ? { language, language_group_id: id } : { id, name }),
    is_linked: true,
    is_template: false,
    available_languages: [...texts.keys()].filter(Boolean),
    content: { amp: "", html: body, preheader_text, subject, text: "" },
    updated,
  };
}

// ---- What the app calls -------------------------------------------------------------------------

/** The workspace that the call's key reaches. */
function authorize(req) {
  const [, key] = /^Bearer (\S+)$/.exec(req.headers.authorization ?? "") ?? [];
  const workspace = key && (workspaces.get(key) ?? loadWorkspace(key));
  const reachable = workspace && req.headers.host === HOSTS[workspace.region];
  if (!reachable || workspace.mode === "expired") throw refuse(401, "Unauthorized request");
  if (workspace.mode === "busy") {
    spend(workspace);
    throw refuse(429, "Too many requests");
  }
  if (workspace.mode === "failing") {
    const { path } = workspace;
    if (path ? req.url.startsWith(path) : req.method !== "GET") {
      if (workspace.after <= 0) {
        spend(workspace);
        throw refuse(500, "Something went wrong");
      }
      workspace.after -= 1;
    }
  }
  return workspace;
}

function spend(workspace) {
  workspace.times -= 1;
  if (workspace.times <= 0) workspace.mode = "normal";
}

function listResources(workspace, kind, searchParams) {
  const items = [...workspace.resources[kind].values()].map(({ id, name, messages }) => ({
    id: Number(id),
    name,
    updated: now(),
    [KINDS[kind].many]: [...messages.values()].map((message) => ({
      id: Number(message.id),
      type: message.type,
    })),
  }));
  if (kind !== "newsletters") return { [KINDS[kind].list]: items };
  const start = Number(searchParams.get("start") || 0);
  const end = start + PAGE_SIZE;
  return { newsletters: items.slice(start, end), next: end < items.length ? `${end}` : null };
}

/** Newsletters and transactional messages have one message in each language, or an A/B test. */
function messageOf(resource, id) {
  if (id !== undefined) return found(resource.messages, id);
  if (resource.messages.size !== 1) throw refuse(400, "This message has an A/B test.");
  return [...resource.messages.values()][0];
}

async function handleMessages(req, res, workspace, { kind, id, messageId, language }) {
  const { many, one } = KINDS[kind];
  const resource = found(workspace.resources[kind], id);
  if (language === undefined) {
    if (req.method !== "GET") throw notFound();
    if (messageId !== undefined) {
      return send(res, 200, { [one]: showMessage(found(resource.messages, messageId), "") });
    }
    const messages = [...resource.messages.values()];
    return send(res, 200, {
      [many]: messages.flatMap((message) =>
        [...message.texts.keys()].map((entry) => showMessage(message, entry)),
      ),
    });
  }
  const message = messageOf(resource, messageId);
  if (!message.texts.has(language)) throw refuse(404, "language not found");
  if (req.method === "PUT") {
    const { type: _type, ...text } = await readJson(req);
    const unknown = Object.keys(text).filter((field) => !TEXT_FIELDS.includes(field));
    if (unknown.length > 0) throw refuse(400, `Unknown fields: ${unknown}`);
    if (message.managed) throw refuse(400, "Cannot update content managed by Design Studio");
    message.texts.set(language, { ...message.texts.get(language), ...newText(text) });
  } else if (req.method !== "GET") {
    throw notFound();
  }
  return send(res, 200, { [one]: showMessage(message, language) });
}

async function handleStudio(req, res, workspace, [id, languages, language]) {
  if (id === undefined && req.method === "GET") {
    const emails = [...workspace.studio.values()].map((email) => {
      const { content: _content, available_languages, ...shown } = showStudioEmail(email);
      return { ...shown, has_translations: available_languages.length > 0 };
    });
    return send(res, 200, {
      emails,
      folders: [],
      meta: { pagination: { limit: 1000, page: 1, total: emails.length } },
    });
  }
  const email = found(workspace.studio, id);
  if (languages === undefined && req.method === "GET") {
    return send(res, 200, { email: showStudioEmail(email) });
  }
  if (languages !== "languages") throw notFound();
  if (language === undefined && req.method === "POST") {
    const { language: added = "" } = await readJson(req);
    const saved = added.toLowerCase();
    if (!saved || email.texts.has(saved)) throw refuse(422, "language is missing or taken");
    email.texts.set(saved, { ...email.texts.get(""), updated: now() });
    return send(res, 201, { email_translation: showStudioEmail(email, saved) });
  }
  if (!language || !email.texts.has(language)) throw refuse(404, "language not found");
  if (req.method === "GET") {
    return send(res, 200, { email_translation: showStudioEmail(email, language) });
  }
  if (req.method !== "PUT") throw notFound();
  const { subject, preheader_text, html } = (await readJson(req)).content;
  email.texts.set(language, newText({ subject, preheader_text, body: html }));
  return send(res, 204);
}

async function handleService(req, res) {
  const { pathname, searchParams } = new URL(req.url, "http://localhost");
  const workspace = authorize(req);
  const [, version, kind, ...rest] = pathname.split("/").map(decodeURIComponent);
  if (version !== "v1") throw notFound();
  if (kind === "design_studio" && rest[0] === "emails") {
    return handleStudio(req, res, workspace, rest.slice(1));
  }
  if (!Object.hasOwn(KINDS, kind)) throw notFound();
  const [id, ...path] = rest;
  if (id === undefined) {
    if (req.method !== "GET") throw notFound();
    return send(res, 200, listResources(workspace, kind, searchParams));
  }
  const { many } = KINDS[kind];
  const target = { kind, id };
  if (path[0] === many) target.messageId = path[1];
  // Only campaigns and broadcasts name the message before the language.
  const language = many === "actions" ? path.slice(2) : path;
  if (language[0] === "language" && language[1]) target.language = language[1];
  else if (path[0] !== many || path.length > 2) throw notFound();
  return handleMessages(req, res, workspace, target);
}

// ---- The test controls --------------------------------------------------------------------------

function messagesOf(workspace) {
  return new Map(
    Object.values(workspace.resources).flatMap((resources) =>
      [...resources.values()].flatMap(({ messages }) => [...messages]),
    ),
  );
}

function showTexts(items) {
  return Object.fromEntries(
    [...items].map(([id, { texts }]) => [
      id,
      Object.fromEntries(
        [...texts].map(([language, { updated: _updated, ...text }]) => [language, text]),
      ),
    ]),
  );
}

async function handleControl(req, res) {
  const { pathname } = new URL(req.url, "http://localhost");
  if (pathname === "/health") return send(res, 200, { ok: true });
  const [, root, key, kind, id] = pathname.split("/").map(decodeURIComponent);
  if (root !== "workspaces" || !key) throw notFound();
  if (!kind && req.method === "PUT") {
    loadWorkspace(key, await readJson(req));
    return send(res, 204);
  }
  const workspace = found(workspaces, key);
  if (!kind && req.method === "GET") {
    return send(res, 200, {
      messages: showTexts(messagesOf(workspace)),
      studio: showTexts(workspace.studio),
    });
  }
  if (kind === "mode" && req.method === "PUT") {
    const { mode, times = 1, after = 0, path = "" } = await readJson(req);
    if (!MODES.has(mode)) throw refuse(400, "mode");
    Object.assign(workspace, { mode, times, after, path });
    return send(res, 204);
  }
  if (req.method !== "PATCH" || !["messages", "studio"].includes(kind)) throw notFound();
  const { texts } = found(kind === "studio" ? workspace.studio : messagesOf(workspace), id);
  for (const [language, text] of Object.entries(await readJson(req))) {
    texts.set(language, { ...texts.get(language), ...newText(text) });
  }
  return send(res, 204);
}

function guard(handler) {
  return (req, res) => {
    handler(req, res).catch((error) => {
      if (error.status === 404) {
        console.error(`customer-io-mock: no answer for ${req.method} ${req.url}`);
      } else if (!(error instanceof HttpError)) {
        console.error("customer-io-mock:", error);
      }
      if (res.headersSent) return res.end();
      const { status, message } =
        error instanceof HttpError ? error : refuse(500, "Something went wrong");
      return send(res, status, { errors: [{ detail: message, status: `${status}` }] });
    });
  };
}

for (const [name, handler, port] of [
  ["Customer.io", handleService, API_PORT],
  ["controls", handleControl, CONTROL_PORT],
]) {
  createServer(guard(handler)).listen(port, "0.0.0.0", () =>
    console.log(`customer-io-mock: ${name} on port ${port}`),
  );
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => process.exit(0));
}
