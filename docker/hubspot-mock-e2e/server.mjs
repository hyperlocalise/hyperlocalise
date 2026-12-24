// Stands in for the HubSpot API (https://developers.hubspot.com/docs/api-reference/marketing-marketing-emails-v3/guide)
// with the calls that apps/hyperlocalise-web/src/lib/hubspot and go-svc make for marketing emails, blog
// posts and forms. It is written from that documentation, and has not been compared with a real account.
//
// - docker/mock-gateway-e2e answers at the real https://api.hubapi.com and passes each call on to
//   port 4061. It records the calls and their tokens, so a test reads them there.
// - Each access token reaches an account of its own, so tests never see each other's. An account that no
//   test filled holds one email, "Harbour welcome". A call without a token gets 401.
// - Emails are listed two at a time. A list leaves the content out.
// - A clone is a new, unpublished email. Saving the draft of a published email leaves the published
//   text alone, and GET /marketing/v3/emails/{id} keeps answering with that text.
// - Blog posts work the same way: GET .../posts/{id} answers with the published text, and .../draft with
//   what the marketer sees. A post in another language needs a blog in that language, and there is one
//   post for each language. A new one is empty, except for its name.
// - The account has no design files, so posts have no template and no stylesheets.
// - Saving a form replaces the whole form.
// - Tests use the control API on plain HTTP port 4062:
//     PUT    /accounts/{token}               { "emails": [{ id, name, language, subject, content, ... }],
//                                              "posts": [{ id, name, language, contentGroupId, ... }],
//                                              "blogs": [{ id, language, translatedFromId }],
//                                              "forms": [{ id, name, configuration, fieldGroups, ... }] }
//     PUT    /accounts/{token}/mode          { "mode": "normal" | "expired" | "busy" | "failing",
//                                              "times": 3, "after": 1 }
//     GET    /accounts/{token}/emails        { <id>: email } as they are now
//     PATCH  /accounts/{token}/emails/{id}   what a marketer saves: name, subject, preview, or widgets,
//                                              which is { <widget id>: html }
//     DELETE /accounts/{token}/emails/{id}
//     GET    /accounts/{token}/posts         { <id>: post }. Also "forms".
//     PATCH  /accounts/{token}/posts/{id}    the fields that a marketer saves. A published post is
//                                              published again, unless the body has "draft": true. Also "forms".
//     DELETE /accounts/{token}/posts/{id}    Also "forms".
//   "expired": every call answers 401. "busy": the next `times` calls answer 429. "failing": after
//   `after` more saves, the next `times` saves answer 500. Both are normal again after that.
// - Any other call gets 404 and a log line.
import { createServer } from "node:http";

const API_PORT = 4061;
const CONTROL_PORT = 4062;
const UPDATED_AT = "2026-12-01T00:00:00.000Z";
const POSTS_PATH = "/cms/v3/blogs/posts";
const FORMS_PATH = "/marketing/forms/2026-09-beta";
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

/** token -> { emails, posts, blogs, forms, nextId, mode, times, after }. Emails, posts and forms are by id. */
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

function loadAccount(token, { emails = [], posts = [], blogs = [], forms = [] }) {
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
    posts: new Map(posts.map((post) => [post.id, { ...EMPTY_POST, ...post }])),
    blogs,
    forms: new Map(
      forms.map((form) => [form.id, { createdAt: UPDATED_AT, updatedAt: UPDATED_AT, ...form }]),
    ),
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

function listItems(items, params, summary) {
  const all = [...items.values()];
  const start = Number(params.get("after") ?? 0);
  const end = start + PAGE_SIZE;
  return {
    total: all.length,
    results: all.slice(start, end).map(summary),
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

// ---- Blog posts ---------------------------------------------------------------------------------

const EMPTY_POST = {
  state: "DRAFT",
  isPublished: false,
  translatedFromId: "",
  htmlTitle: "",
  metaDescription: "",
  featuredImageAltText: "",
  postBody: "",
  postSummary: "",
  rssBody: "",
  rssSummary: "",
  widgets: {},
  layoutSections: {},
  widgetContainers: {},
  created: UPDATED_AT,
  updated: UPDATED_AT,
};

function publishedPost({ draft: _draft, ...post }) {
  return post;
}

function draftPost(post) {
  return { ...publishedPost(post), ...post.draft };
}

function createPost(account, body) {
  const { name, slug, language, contentGroupId, translatedFromId } = body;
  const blog = account.blogs.find(({ id }) => id === contentGroupId);
  if (!blog || !found(account.posts, translatedFromId)) {
    throw refuse(400, "VALIDATION_ERROR", "contentGroupId");
  }
  const twin = [...account.posts.values()].find(
    (post) => post.translatedFromId === translatedFromId && post.language === language,
  );
  if (twin) {
    throw refuse(409, "CONFLICT", `There is already a variation with id: ${twin.id}`);
  }
  const now = new Date().toISOString();
  const post = {
    ...structuredClone(EMPTY_POST),
    id: `${account.nextId}`,
    name,
    slug,
    language,
    contentGroupId,
    translatedFromId,
    created: now,
    updated: now,
  };
  account.nextId += 1;
  account.posts.set(post.id, post);
  return post;
}

function savePostDraft(post, fields) {
  if (post.isPublished) {
    post.draft = { ...post.draft, ...fields };
  } else {
    Object.assign(post, fields);
  }
  post.updated = new Date().toISOString();
  return draftPost(post);
}

async function handlePost(req, res, account, id, isDraft) {
  const post = found(account.posts, id);
  if (req.method === "GET") return send(res, 200, isDraft ? draftPost(post) : publishedPost(post));
  if (req.method !== "PATCH" || !isDraft) throw notFound();
  const body = await readJson(req);
  countSave(account);
  return send(res, 200, savePostDraft(post, body));
}

// ---- Forms --------------------------------------------------------------------------------------

function saveForm(account, id, definition) {
  const now = new Date().toISOString();
  const form = { ...definition, id, createdAt: definition.createdAt ?? now, updatedAt: now };
  account.forms.set(id, form);
  return form;
}

function createForm(account, definition) {
  const id = `form-${account.nextId}`;
  account.nextId += 1;
  return saveForm(account, id, definition);
}

async function handleForm(req, res, account, id) {
  const form = found(account.forms, id);
  if (req.method === "GET") return send(res, 200, form);
  if (req.method !== "PUT") throw notFound();
  const body = await readJson(req);
  countSave(account);
  return send(res, 200, saveForm(account, id, body));
}

// ---- What the app calls -------------------------------------------------------------------------

/** The account that the call's token reaches. */
function authorize(req) {
  const [, token] = /^Bearer (\S+)$/.exec(req.headers.authorization ?? "") ?? [];
  const account = token && (accounts.get(token) ?? loadAccount(token, { emails: [HARBOUR_EMAIL] }));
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
      return send(res, 200, listItems(account.emails, searchParams, emailSummary));
    case "POST /marketing/v3/emails/clone": {
      const body = await readJson(req);
      countSave(account);
      return send(res, 200, cloneEmail(account, body));
    }
    case `GET ${POSTS_PATH}`:
      return send(res, 200, listItems(account.posts, searchParams, publishedPost));
    case `POST ${POSTS_PATH}`: {
      const body = await readJson(req);
      countSave(account);
      return send(res, 201, createPost(account, body));
    }
    case "GET /cms/v3/blog-settings/settings":
      return send(res, 200, { total: account.blogs.length, results: account.blogs });
    case `GET ${FORMS_PATH}`:
      return send(
        res,
        200,
        listItems(account.forms, searchParams, (form) => form),
      );
    case `POST ${FORMS_PATH}`: {
      const body = await readJson(req);
      countSave(account);
      return send(res, 201, createForm(account, body));
    }
  }

  if (path.startsWith(`${POSTS_PATH}/`)) {
    const [postId, suffix, ...more] = path.slice(POSTS_PATH.length + 1).split("/");
    if (more.length > 0 || (suffix && suffix !== "draft")) throw notFound();
    return handlePost(req, res, account, postId, Boolean(suffix));
  }
  if (path.startsWith(`${FORMS_PATH}/`)) {
    return handleForm(req, res, account, path.slice(FORMS_PATH.length + 1));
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

const inAMinute = () => new Date(Date.now() + 60_000).toISOString();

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
    updatedAt: inAMinute(),
  });
}

/** A minute after everything else, like the edits of an email. */
function editPost(post, { draft: isDraft, ...fields }) {
  savePostDraft(post, fields);
  post.updated = inAMinute();
  if (post.isPublished && !isDraft) {
    Object.assign(post, post.draft);
    delete post.draft;
  }
}

async function handleControl(req, res) {
  const { pathname } = new URL(req.url, "http://localhost");
  if (pathname === "/health") return send(res, 200, { ok: true });
  const [, root, token, kind, id] = pathname.split("/").map(decodeURIComponent);
  if (root !== "accounts" || !token) throw notFound();
  if (!kind && req.method === "PUT") {
    loadAccount(token, await readJson(req));
    return send(res, 204);
  }
  const account = found(accounts, token);
  if (kind === "mode" && req.method === "PUT") {
    const { mode, times = 1, after = 0 } = await readJson(req);
    if (!MODES.has(mode)) throw refuse(400, "VALIDATION_ERROR", "mode");
    Object.assign(account, { mode, times, after });
    return send(res, 204);
  }
  if (kind !== "emails" && kind !== "posts" && kind !== "forms") throw notFound();
  const items = account[kind];
  if (!id && req.method === "GET") return send(res, 200, Object.fromEntries(items));
  const item = found(items, id);
  if (req.method === "DELETE") {
    items.delete(id);
    return send(res, 204);
  }
  if (req.method !== "PATCH") throw notFound();
  const change = await readJson(req);
  if (kind === "emails") {
    editEmail(item, change);
  } else if (kind === "posts") {
    editPost(item, change);
  } else {
    saveForm(account, id, { ...item, ...change }).updatedAt = inAMinute();
  }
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
