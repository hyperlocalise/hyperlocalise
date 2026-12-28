// Stands in for the Loops API (https://loops.so/docs/api-reference) with the calls that
// apps/hyperlocalise-web/src/lib/loops and go-svc make. It is written from that documentation and from
// Loops' own npm package, and has not been compared with a real account.
//
// - docker/mock-gateway-e2e answers at the real https://app.loops.so and passes each call on to port
//   4311.
// - Each API key reaches a team of its own, so tests never see each other's. A team that no test filled
//   is empty. A call without a key gets 401.
// - Lists show ten items at most, and only take a page size from 10 to 50.
// - A new campaign or transactional email has an empty message. A message is saved only with its latest
//   revision, and only while it is a draft. What is saved must be well-formed LMX, with & and < written
//   as &amp; and &lt;.
// - A team without translations refuses languageCode. Others take two-letter codes.
// - Tests use the control API on plain HTTP port 4310:
//     PUT    /teams/{key}                { "translations": false, "themes": [], "components": [],
//                                          "transactional": [email], "campaigns": [email],
//                                          "workflows": [{ id, name, emails: { <node id>: email } }] }
//                                        An email is { id, name, sent, subject, previewText, lmx, ... }.
//     PUT    /teams/{key}/mode           { "mode": "normal" | "expired" | "busy" | "failing",
//                                          "times": 3, "after": 1 }
//     GET    /teams/{key}/emails         [email] as they are now, with their kind
//     PATCH  /teams/{key}/emails/{id}    what a marketer saves: name, or any field of the message
//     DELETE /teams/{key}/emails/{id}
//   "expired": every call answers 401. "busy": the next `times` calls answer 429. "failing": after
//   `after` more saves, the next `times` saves answer 500. Both are normal again after that.
// - Any other call gets 404 and a log line.
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";

const API_PORT = 4311;
const CONTROL_PORT = 4310;
const CREATED_AT = "2026-12-01T00:00:00.000Z";
const MODES = new Set(["normal", "expired", "busy", "failing"]);
const TEXT_FIELDS = ["subject", "previewText", "fromName", "fromEmail", "replyToEmail", "lmx"];
const OPTIONAL_FIELDS = [
  "ccEmail",
  "bccEmail",
  "languageCode",
  "contactPropertiesFallbacks",
  "eventPropertiesFallbacks",
  "dataVariablesFallbacks",
];
const MESSAGE_FIELDS = new Set([...TEXT_FIELDS, ...OPTIONAL_FIELDS, "emailFormat", "footerId"]);

/** key -> { translations, themes, components, emails, workflows, nextId, mode, times, after } */
const teams = new Map();

/** An answer other than 200, thrown from anywhere in a handler. */
class HttpError extends Error {}
const refuse = (status, message) => Object.assign(new HttpError(message), { status });
const notFound = () => refuse(404, "Not in the Loops mock.");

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

// ---- Emails -------------------------------------------------------------------------------------

/** An email with its one message. `sent` is a campaign that went out, or a published email. */
function newEmail(kind, { id, name, sent = false, workflowId, ...message }) {
  return {
    id,
    kind,
    name,
    sent,
    workflowId,
    updatedAt: CREATED_AT,
    message: {
      id: `msg-${id}`,
      emailFormat: "styled",
      contentRevisionId: randomUUID(),
      ...Object.fromEntries(TEXT_FIELDS.map((field) => [field, ""])),
      ...message,
    },
  };
}

function loadTeam(key, filled = {}) {
  const { transactional = [], campaigns = [], workflows = [] } = filled;
  const emails = [
    ...transactional.map((email) => newEmail("transactional", email)),
    ...campaigns.map((email) => newEmail("campaign", email)),
    ...workflows.flatMap(({ id: workflowId, emails: nodes }) =>
      Object.entries(nodes).map(([id, email]) => newEmail("workflow", { ...email, id, workflowId })),
    ),
  ];
  const team = {
    translations: filled.translations ?? true,
    themes: filled.themes ?? [],
    components: filled.components ?? [],
    workflows: new Map(workflows.map(({ id, name }) => [id, { id, name }])),
    emails: new Map(emails.map((email) => [email.id, email])),
    nextId: 9001,
    mode: "normal",
    times: 0,
    after: 0,
  };
  teams.set(key, team);
  return team;
}

function showTransactional({ id, name, sent, message, updatedAt }) {
  return {
    id,
    url: `https://app.loops.so/transactional/${id}`,
    name,
    draftEmailMessageId: sent ? null : message.id,
    publishedEmailMessageId: sent ? message.id : null,
    transactionalGroupId: null,
    createdAt: CREATED_AT,
    updatedAt,
    dataVariables: [],
  };
}

function showCampaign({ id, name, sent, message, updatedAt }) {
  return {
    id,
    url: `https://app.loops.so/campaigns/${id}`,
    name,
    status: sent ? "Sent" : "Draft",
    emailMessageId: message.id,
    createdAt: CREATED_AT,
    updatedAt,
  };
}

function showWorkflow(team, { id, name }) {
  const nodes = [...team.emails.values()].filter(({ workflowId }) => workflowId === id);
  return {
    id,
    name,
    status: "Running",
    rootNodeId: "start",
    workflowRevisionId: null,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    nodes: {
      start: { typeName: "SignupTrigger", nextNodeIds: nodes.map((node) => node.id) },
      ...Object.fromEntries(
        nodes.map((node) => [
          node.id,
          { typeName: "SendEmailAction", nextNodeIds: [], emailMessageId: node.message.id },
        ]),
      ),
    },
  };
}

function page(items, params) {
  const size = Number(params.get("perPage") ?? 20);
  if (!(size >= 10 && size <= 50)) throw refuse(400, "perPage must be between 10 and 50.");
  const start = Number(params.get("cursor") ?? 0);
  // Fewer than asked for, so that a test with a few emails needs the next page.
  const end = start + 10;
  return {
    pagination: {
      totalResults: items.length,
      returnedResults: items.slice(start, end).length,
      perPage: size,
      totalPages: Math.ceil(items.length / 10),
      nextCursor: end < items.length ? `${end}` : null,
      nextPage: null,
    },
    data: items.slice(start, end),
  };
}

function createEmail(team, kind, { name }) {
  if (!name) throw refuse(400, "name is required.");
  const email = newEmail(kind, { id: `${team.nextId}`, name });
  team.nextId += 1;
  team.emails.set(email.id, email);
  return email;
}

/** Throws unless the tags are balanced, and & only starts an entity. */
function checkLmx(lmx) {
  const open = [];
  const rest = lmx.replace(
    /<(\/?)([A-Z][A-Za-z0-9]*)((?:\s+[A-Za-z]+(?:="[^"<]*")?)*)\s*(\/?)>/g,
    (_tag, closes, name, _attributes, empty) => {
      if (closes ? open.pop() !== name : !empty && !open.push(name)) {
        throw refuse(422, `LMX does not compile: ${name}`);
      }
      return "";
    },
  );
  if (open.length > 0 || /<|&(?!(?:amp|lt|gt|quot|apos|#\d+);)/.test(rest)) {
    throw refuse(422, "LMX does not compile.");
  }
}

function saveMessage(team, email, { expectedRevisionId, ...changes }) {
  const { message } = email;
  if (email.sent || email.kind === "workflow") throw refuse(409, "This email is not a draft.");
  if (expectedRevisionId !== message.contentRevisionId) {
    throw refuse(409, "The email changed since this revision.");
  }
  const unknown = Object.keys(changes).filter((field) => !MESSAGE_FIELDS.has(field));
  if (unknown.length > 0) throw refuse(400, `Unknown fields: ${unknown}`);
  if (changes.languageCode !== undefined) {
    if (!team.translations) throw refuse(400, "Translations are not enabled for this team.");
    if (!/^[a-z]{2}$/.test(changes.languageCode)) throw refuse(400, "languageCode is not valid.");
  }
  if (changes.lmx !== undefined) checkLmx(changes.lmx);
  Object.assign(message, changes, { contentRevisionId: randomUUID() });
  email.updatedAt = new Date().toISOString();
  return message;
}

// ---- What the app calls -------------------------------------------------------------------------

/** The team that the call's key reaches. */
function authorize(req) {
  const [, key] = /^Bearer (\S+)$/.exec(req.headers.authorization ?? "") ?? [];
  const team = key && (teams.get(key) ?? loadTeam(key));
  if (!team || team.mode === "expired") throw refuse(401, "Invalid API key");
  if (team.mode === "busy") {
    spend(team);
    throw refuse(429, "Too many requests.");
  }
  return team;
}

function spend(team) {
  team.times -= 1;
  if (team.times <= 0) team.mode = "normal";
}

function countSave(team) {
  if (team.mode !== "failing") return;
  if (team.after <= 0) {
    spend(team);
    throw refuse(500, "Something went wrong.");
  }
  team.after -= 1;
}

async function handleService(req, res) {
  const { pathname, searchParams } = new URL(req.url, "http://localhost");
  const team = authorize(req);
  const all = [...team.emails.values()];
  const list = (kind, show) =>
    send(res, 200, page(all.filter((email) => email.kind === kind).map(show), searchParams));
  switch (`${req.method} ${pathname}`) {
    case "GET /api/v1/api-key":
      return send(res, 200, { success: true, teamName: "Harbour Ferries" });
    case "GET /api/v1/transactional-emails":
      return list("transactional", showTransactional);
    case "GET /api/v1/campaigns":
      return list("campaign", showCampaign);
    case "GET /api/v1/workflows":
      return send(
        res,
        200,
        page(
          [...team.workflows.values()].map((workflow) => showWorkflow(team, workflow)),
          searchParams,
        ),
      );
    case "GET /api/v1/themes":
      return send(res, 200, page(team.themes, searchParams));
    case "GET /api/v1/components":
      return send(res, 200, page(team.components, searchParams));
    case "POST /api/v1/transactional-emails": {
      const body = await readJson(req);
      countSave(team);
      return send(res, 201, showDraft(createEmail(team, "transactional", body)));
    }
    case "POST /api/v1/campaigns": {
      const body = await readJson(req);
      countSave(team);
      const email = createEmail(team, "campaign", body);
      return send(res, 201, {
        ...showCampaign(email),
        emailMessageContentRevisionId: email.message.contentRevisionId,
      });
    }
  }

  const [, kind, id, action] =
    pathname.match(/^\/api\/v1\/([a-z-]+)\/([\w-]+)(?:\/(draft))?$/) ?? [];
  const call = `${req.method} ${kind}${action ? `/${action}` : ""}`;
  if (call === "GET workflows") return send(res, 200, showWorkflow(team, found(team.workflows, id)));
  if (call === "GET campaigns") return send(res, 200, showCampaign(found(team.emails, id)));
  if (call === "POST transactional-emails/draft") {
    return send(res, 200, showDraft(found(team.emails, id)));
  }
  const email = kind === "email-messages" && all.find(({ message }) => message.id === id);
  if (!email) throw notFound();
  if (call === "GET email-messages") return send(res, 200, email.message);
  if (call !== "POST email-messages") throw notFound();
  const body = await readJson(req);
  countSave(team);
  return send(res, 200, saveMessage(team, email, body));
}

function showDraft(email) {
  return {
    ...showTransactional(email),
    draftEmailMessageId: email.message.id,
    draftEmailMessageContentRevisionId: email.message.contentRevisionId,
  };
}

// ---- The test controls --------------------------------------------------------------------------

function showEmail({ message, ...email }) {
  const { id: _id, contentRevisionId: _revision, ...texts } = message;
  return { ...texts, ...email };
}

async function handleControl(req, res) {
  const { pathname } = new URL(req.url, "http://localhost");
  if (pathname === "/health") return send(res, 200, { ok: true });
  const [, root, key, kind, id] = pathname.split("/").map(decodeURIComponent);
  if (root !== "teams" || !key) throw notFound();
  if (!kind && req.method === "PUT") {
    loadTeam(key, await readJson(req));
    return send(res, 204);
  }
  const team = found(teams, key);
  if (kind === "mode" && req.method === "PUT") {
    const { mode, times = 1, after = 0 } = await readJson(req);
    if (!MODES.has(mode)) throw refuse(400, "mode");
    Object.assign(team, { mode, times, after });
    return send(res, 204);
  }
  if (kind !== "emails") throw notFound();
  if (!id && req.method === "GET") {
    return send(res, 200, [...team.emails.values()].map(showEmail));
  }
  const email = found(team.emails, id);
  if (req.method === "DELETE") {
    team.emails.delete(id);
    return send(res, 204);
  }
  if (req.method !== "PATCH") throw notFound();
  const { name = email.name, ...changes } = await readJson(req);
  email.name = name;
  Object.assign(email.message, changes, { contentRevisionId: randomUUID() });
  return send(res, 204);
}

function guard(handler) {
  return (req, res) => {
    handler(req, res).catch((error) => {
      if (error.status === 404) {
        console.error(`loops-mock: no answer for ${req.method} ${req.url}`);
      } else if (!(error instanceof HttpError)) {
        console.error("loops-mock:", error);
      }
      if (res.headersSent) return res.end();
      const { status, message } =
        error instanceof HttpError ? error : refuse(500, "Something went wrong.");
      return send(res, status, { success: false, message });
    });
  };
}

for (const [name, handler, port] of [
  ["Loops", handleService, API_PORT],
  ["controls", handleControl, CONTROL_PORT],
]) {
  createServer(guard(handler)).listen(port, "0.0.0.0", () =>
    console.log(`loops-mock: ${name} on port ${port}`),
  );
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => process.exit(0));
}
