// Stands in for the HubSpot API (https://developers.hubspot.com/docs/api-reference/marketing-marketing-emails-v3/guide)
// with the calls that apps/hyperlocalise-web/src/lib/hubspot and go-svc make for marketing emails. It is
// written from that documentation, and has not been compared with a real account.
//
// - docker/mock-gateway-e2e answers at the real https://api.hubapi.com and passes each call on to
//   port 4061. It records the calls and their tokens, so a test reads them there.
// - Each access token reaches an account of its own, so tests never see each other's. An account that no
//   test filled holds one email, "Harbour welcome". A call without a token gets 401.
// - Emails are listed two at a time. A list leaves the content out.
// - A clone is a new, unpublished email. Saving the draft of a published email leaves the published
//   text alone, and GET /marketing/v3/emails/{id} keeps answering with that text.
// - No account has blog posts or forms.
// - Tests use the control API on plain HTTP port 4062:
//     PUT    /accounts/{token}               { "emails": [{ id, name, language, subject, content, ... }] }
//     PUT    /accounts/{token}/mode          { "mode": "normal" | "expired" | "busy" | "failing",
//                                              "times": 3, "after": 1 }
//     GET    /accounts/{token}/emails        { <id>: email } as they are now
//     PATCH  /accounts/{token}/emails/{id}   what a marketer saves: name, subject, preview, or widgets,
//                                              which is { <widget id>: html }
//     DELETE /accounts/{token}/emails/{id}
//   "expired": every call answers 401. "busy": the next `times` calls answer 429. "failing": after
//   `after` more saves, the next `times` saves answer 500. Both are normal again after that.
// - Any other call gets 404 and a log line.
import { createServer } from "node:http";

const API_PORT = 4061;
const CONTROL_PORT = 4062;
const UPDATED_AT = "2026-12-01T00:00:00.000Z";
const MODES = new Set(["normal", "expired", "busy", "failing"]);
/** Small, so that tests with a few emails need the next page. */
const PAGE_SIZE = 2;

/** src/e2e/helpers/pipes-fixture.ts in the web app repeats this email's id, name and language. */
const HARBOUR_EMAIL = {
  id: "7001",
  name: "Harbour welcome",
  language: "en",
  subject: "Welcome aboard the harbour ferry",
  content: {
    widgets: {
      greeting: { id: "greeting", body: { html: "<p>Your first crossing is free.</p>" } },
    },
  },
};

/** token -> { emails, nextId, mode, times, after }. Emails are by id. */
const accounts = new Map();

/** An answer other than 200, thrown from anywhere in a handler. */
class HttpError extends Error {}
const refuse = (status, category, message) =>
  Object.assign(new HttpError(message), { status, category });
const notFound = () => refuse(404, "OBJECT_NOT_FOUND", "Not in the HubSpot mock.");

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

function loadAccount(token, emails) {
  const loaded = emails.map((email) => [
    email.id,
    {
      state: "DRAFT",
      type: "BATCH_EMAIL",
      isPublished: false,
      createdAt: UPDATED_AT,
      updatedAt: UPDATED_AT,
      ...email,
    },
  ]);
  const account = {
    emails: new Map(loaded),
    nextId: 9001,
    mode: "normal",
    times: 0,
    after: 0,
  };
  accounts.set(token, account);
  return account;
}

/** The email as a list shows it, without its content. */
function emailSummary({ content: _content, draft: _draft, ...summary }) {
  return summary;
}

function showEmail({ draft: _draft, ...email }) {
  return email;
}

function listEmails({ emails }, params) {
  const all = [...emails.values()];
  const start = Number(params.get("after") ?? 0);
  const end = start + PAGE_SIZE;
  return {
    total: all.length,
    results: all.slice(start, end).map(emailSummary),
    ...(end < all.length ? { paging: { next: { after: `${end}` } } } : {}),
  };
}

function cloneEmail(account, { id, cloneName, language }) {
  const source = found(account.emails, String(id));
  const now = new Date().toISOString();
  const clone = {
    ...structuredClone(showEmail(source)),
    id: `${account.nextId}`,
    name: cloneName ?? `${source.name} (Clone)`,
    language: language ?? source.language,
    clonedFrom: source.id,
    state: "DRAFT",
    isPublished: false,
    createdAt: now,
    updatedAt: now,
  };
  account.nextId += 1;
  account.emails.set(clone.id, clone);
  return clone;
}

function saveDraft(email, { name, subject, language, content = {} }) {
  const current = email.draft ?? email;
  const saved = {
    name: name ?? current.name,
    subject: subject ?? current.subject,
    language: language ?? current.language,
    content: { ...current.content, ...content },
  };
  if (email.isPublished) {
    email.draft = saved;
  } else {
    Object.assign(email, saved);
  }
  email.updatedAt = new Date().toISOString();
  return { ...showEmail(email), ...saved };
}

// ---- What the app calls -------------------------------------------------------------------------

/** The account that the call's token reaches. */
function authorize(req) {
  const [, token] = /^Bearer (\S+)$/.exec(req.headers.authorization ?? "") ?? [];
  const account = token && (accounts.get(token) ?? loadAccount(token, [HARBOUR_EMAIL]));
  if (!account || account.mode === "expired") {
    throw refuse(401, "INVALID_AUTHENTICATION", "Authentication credentials not found.");
  }
  if (account.mode === "busy") {
    spend(account);
    throw refuse(429, "RATE_LIMITS", "You have reached your secondly limit.");
  }
  return account;
}

function spend(account) {
  account.times -= 1;
  if (account.times <= 0) account.mode = "normal";
}

function countSave(account) {
  if (account.mode !== "failing") return;
  if (account.after <= 0) {
    spend(account);
    throw refuse(500, "INTERNAL_ERROR", "internal error");
  }
  account.after -= 1;
}

async function handleService(req, res) {
  const { pathname, searchParams } = new URL(req.url, "http://localhost");
  const account = authorize(req);
  // HubSpot's own client ends the address of a list with a slash.
  const path = pathname.replace(/\/$/, "");
  switch (`${req.method} ${path}`) {
    case "GET /marketing/v3/emails":
      return send(res, 200, listEmails(account, searchParams));
    case "POST /marketing/v3/emails/clone": {
      const body = await readJson(req);
      countSave(account);
      return send(res, 200, cloneEmail(account, body));
    }
    case "GET /cms/v3/blogs/posts":
      return send(res, 200, { total: 0, results: [] });
    case "GET /marketing/forms/2026-09-beta":
      return send(res, 200, { results: [] });
  }

  const [, id, draft] = path.match(/^\/marketing\/v3\/emails\/(\d+)(\/draft)?$/) ?? [];
  if (!id) throw notFound();
  const email = found(account.emails, id);
  if (req.method === "GET" && !draft) return send(res, 200, showEmail(email));
  if (req.method !== "PATCH" || !draft) throw notFound();
  const body = await readJson(req);
  countSave(account);
  return send(res, 200, saveDraft(email, body));
}

// ---- The test controls --------------------------------------------------------------------------

/** A marketer edits an email, a minute after everything else that happened to it. */
function editEmail(email, { name, subject, preview, widgets = {} }) {
  const content = structuredClone(email.content);
  if (preview !== undefined) content.widgets.preview_text.body.value = preview;
  for (const [id, html] of Object.entries(widgets)) {
    content.widgets[id] = { id, name: id, type: "module", body: { html } };
  }
  Object.assign(email, {
    name: name ?? email.name,
    subject: subject ?? email.subject,
    content,
    updatedAt: new Date(Date.now() + 60_000).toISOString(),
  });
}

async function handleControl(req, res) {
  const { pathname } = new URL(req.url, "http://localhost");
  if (pathname === "/health") return send(res, 200, { ok: true });
  const [, root, token, kind, id] = pathname.split("/").map(decodeURIComponent);
  if (root !== "accounts" || !token) throw notFound();
  if (!kind && req.method === "PUT") {
    loadAccount(token, (await readJson(req)).emails);
    return send(res, 204);
  }
  const account = found(accounts, token);
  if (kind === "mode" && req.method === "PUT") {
    const { mode, times = 1, after = 0 } = await readJson(req);
    if (!MODES.has(mode)) throw refuse(400, "VALIDATION_ERROR", "mode");
    Object.assign(account, { mode, times, after });
    return send(res, 204);
  }
  if (kind !== "emails") throw notFound();
  if (!id && req.method === "GET") return send(res, 200, Object.fromEntries(account.emails));
  const email = found(account.emails, id);
  if (req.method === "DELETE") {
    account.emails.delete(id);
    return send(res, 204);
  }
  if (req.method !== "PATCH") throw notFound();
  editEmail(email, await readJson(req));
  return send(res, 204);
}

function guard(handler) {
  return (req, res) => {
    handler(req, res).catch((error) => {
      if (error.status === 404) {
        console.error(`hubspot-mock: no answer for ${req.method} ${req.url}`);
      } else if (!(error instanceof HttpError)) {
        console.error("hubspot-mock:", error);
      }
      if (res.headersSent) return res.end();
      const { status, category, message } =
        error instanceof HttpError ? error : refuse(500, "INTERNAL_ERROR", "internal error");
      return send(res, status, { status: "error", category, message });
    });
  };
}

for (const [name, handler, port] of [
  ["HubSpot", handleService, API_PORT],
  ["controls", handleControl, CONTROL_PORT],
]) {
  createServer(guard(handler)).listen(port, "0.0.0.0", () =>
    console.log(`hubspot-mock: ${name} on port ${port}`),
  );
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => process.exit(0));
}
