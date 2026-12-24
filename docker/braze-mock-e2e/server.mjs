// Stands in for the Braze REST API (https://www.braze.com/docs/api/home) with the calls that
// apps/hyperlocalise-web/src/lib/braze and go-svc make. It is written from that documentation, and has
// not been compared with a real account.
//
// - docker/mock-gateway-e2e answers at https://rest.iad-03.braze.com and passes each call on to port
//   4351.
// - Each API key reaches an account of its own, so tests never see each other's. A key that no test
//   loaded gets 401.
// - Campaigns and Canvases are listed two at a time. Lists of templates and Content Blocks refuse an
//   offset of 0, as Braze does.
// - /info answers 200 with only a message for an id that is not there, and 400 for a template made in
//   the drag-and-drop editor.
// - Translations are written to a campaign or Canvas only while it is a draft, or has a draft next to
//   what is live. There, tests load that draft's texts.
// - Tests use the control API on plain HTTP port 4350:
//     PUT    /accounts/{key}                { "templates": [{ id, name, subject, preheader, body, ... }],
//                                             "blocks": [{ id, name, content }],
//                                             "campaigns": [{ id, name, draft, messages }],
//                                             "canvases": [{ id, name, draft, steps }] }
//                                             messages: { <id>: { name, source: { <text id>: text },
//                                                         locales: { <locale key>: { <text id>: text } } } }
//     GET    /accounts/{key}                the same, as it is now
//     PUT    /accounts/{key}/mode           { "mode": "normal" | "expired" | "busy" | "failing",
//                                             "times": 3, "after": 1, "denied": ["/content_blocks/list"] }
//     PATCH  /accounts/{key}/{list}/{id}    what a marketer saves, over the item's fields
//     DELETE /accounts/{key}/{list}/{id}
//   "expired": every call answers 401, and so does each path in `denied`. "busy": the next `times`
//   calls answer 429. "failing": after `after` more saves, the next `times` saves answer 500. Both are
//   normal again after that.
// - Any other call gets 404 and a log line.
import { createServer } from "node:http";

const API_PORT = 4351;
const CONTROL_PORT = 4350;
const CREATED_AT = "2026-12-01T00:00:00.000Z";
const MODES = new Set(["normal", "expired", "busy", "failing"]);
/** Small, so that tests with a few campaigns need the next page. */
const PAGE_SIZE = 2;

/** API key -> { templates, blocks, campaigns, canvases, nextId, mode, times, after, denied }. */
const accounts = new Map();

/** An answer other than 200, thrown from anywhere in a handler. */
class HttpError extends Error {}
const refuse = (status, message) => Object.assign(new HttpError(message), { status });
const notFound = () => refuse(404, "Not in the Braze mock.");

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

function find(list, id) {
  return list.find((item) => item.id === id);
}

function loadAccount(key, { templates = [], blocks = [], campaigns = [], canvases = [] }) {
  const withDates = (item) => ({ created_at: CREATED_AT, updated_at: CREATED_AT, ...item });
  accounts.set(key, {
    templates: templates.map(withDates),
    blocks: blocks.map(withDates),
    campaigns: campaigns.map(withDates),
    canvases: canvases.map(withDates),
    nextId: 9001,
    mode: "normal",
    times: 0,
    after: 0,
    denied: [],
  });
}

// ---- Templates and Content Blocks ---------------------------------------------------------------

function listPage(items, params) {
  if (params.has("offset") && Number(params.get("offset")) <= 0) {
    throw refuse(400, "Offset must be greater than 0.");
  }
  const after = params.get("modified_after");
  const offset = Number(params.get("offset") ?? 0);
  const limit = Number(params.get("limit") ?? 100);
  const listed = after ? items.filter((item) => item.updated_at > after) : items;
  return listed.slice(offset, offset + limit);
}

const showTemplate = ({ id, name, dragAndDrop: _dragAndDrop, ...template }) => ({
  email_template_id: id,
  template_name: name,
  ...template,
});

const showBlock = ({ id, name, updated_at, ...block }) => ({
  content_block_id: id,
  name,
  content_type: "html",
  last_edited: updated_at,
  ...block,
});

function summary({ email_template_id, template_name, content_block_id, name, ...item }) {
  const { created_at, updated_at, last_edited, tags = [] } = item;
  return email_template_id
    ? { email_template_id, template_name, created_at, updated_at, tags }
    : { content_block_id, name, created_at, last_edited, tags };
}

function templateInfo({ templates }, id) {
  const template = find(templates, id);
  if (template?.dragAndDrop) {
    throw refuse(400, "Templates built using the drag-and-drop editor for email are not accepted.");
  }
  return template
    ? { ...showTemplate(template), message: "success" }
    : { message: `No email template with id '${id}' found` };
}

function blockInfo({ blocks }, id) {
  const block = find(blocks, id);
  return block
    ? { ...showBlock(block), message: "success" }
    : { message: `No content block with id '${id}' found` };
}

function create(account, list, fields) {
  const now = new Date().toISOString();
  const item = { id: `made-${account.nextId}`, ...fields, created_at: now, updated_at: now };
  account.nextId += 1;
  account[list].push(item);
  return item.id;
}

function createBlock(account, { name, ...fields }) {
  if (!/^[\w-]{1,100}$/.test(name)) throw refuse(400, "Content Block name is invalid.");
  if (account.blocks.some((block) => block.name === name)) {
    throw refuse(400, "Content Block name already exists.");
  }
  return create(account, "blocks", { name, ...fields });
}

function update(item, fields) {
  if (!item) throw refuse(400, "The id is invalid.");
  Object.assign(item, fields, { updated_at: new Date().toISOString() });
}

// ---- Campaigns and Canvases ---------------------------------------------------------------------

function listNumbered(items, params) {
  const start = Number(params.get("page") ?? 0) * PAGE_SIZE;
  return items
    .slice(start, start + PAGE_SIZE)
    .map(({ id, name, updated_at }) => ({ id, name, last_edited: updated_at }));
}

const showMessages = (messages) =>
  Object.fromEntries(
    Object.entries(messages).map(([id, { name }]) => [id, { name, channel: "email" }]),
  );

function showDetails(item) {
  if (!item) throw refuse(400, "The id is invalid.");
  const { id, name, draft = false, updated_at } = item;
  return { id, name, draft, archived: false, updated_at, message: "success" };
}

/** The message that a call about translations names, with the item that holds it. */
function findMessage(account, path, values) {
  const isCampaign = path.startsWith("/campaigns/");
  const item = isCampaign
    ? find(account.campaigns, values.campaign_id)
    : find(account.canvases, values.workflow_id);
  const { messages } = (isCampaign ? item : item?.steps.find(({ id }) => id === values.step_id)) ?? {
    messages: {},
  };
  const message = messages[values.message_variation_id];
  if (!message) throw refuse(400, "The message variation is invalid.");
  if (!message.locales) throw refuse(400, "This message does not have multi-language setup.");
  return { item, message };
}

const localeId = (key) => `locale-${key}`;
const showLocale = (key, texts, source) => ({
  translation_map: { ...source, ...texts },
  locale: { uuid: localeId(key), name: key, locale_key: key.toLowerCase() },
});

function readTranslations(account, path, values) {
  const { item, message } = findMessage(account, path, values);
  if (values.post_launch_draft_version === "true" && !item.postLaunchDraft) {
    throw refuse(404, "There is no draft version.");
  }
  if (path.endsWith("/source")) {
    return { translations: { translation_map: message.source }, message: "success" };
  }
  const translations = Object.entries(message.locales)
    .filter(([key]) => !values.locale_id || localeId(key) === values.locale_id)
    .map(([key, texts]) => showLocale(key, texts, message.source));
  return { translations, message: "success" };
}

function writeTranslations(account, path, body) {
  const { item, message } = findMessage(account, path, body);
  if (!item.draft && !item.postLaunchDraft) {
    throw refuse(400, "Translations can only be updated for a draft.");
  }
  const key = Object.keys(message.locales).find((locale) => localeId(locale) === body.locale_id);
  if (!key) throw refuse(400, "The locale is invalid.");
  if (Object.keys(body.translation_map).some((id) => !(id in message.source))) {
    throw refuse(400, "The provided translations yielded errors when parsing.");
  }
  message.locales[key] = body.translation_map;
}

// ---- What the app calls -------------------------------------------------------------------------

/** The account that the call's key reaches. */
function authorize(req, path) {
  const [, key] = /^Bearer (\S+)$/.exec(req.headers.authorization ?? "") ?? [];
  const account = accounts.get(key);
  if (!account || account.mode === "expired" || account.denied.includes(path)) {
    throw refuse(401, "Invalid API key");
  }
  if (account.mode === "busy") {
    spend(account);
    throw refuse(429, "Rate limit exceeded");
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
    throw refuse(500, "internal error");
  }
  account.after -= 1;
}

function answerGet(account, path, params) {
  switch (path) {
    case "/templates/email/list": {
      const templates = listPage(account.templates, params).map(showTemplate).map(summary);
      return { count: templates.length, templates, message: "success" };
    }
    case "/templates/email/info":
      return templateInfo(account, params.get("email_template_id"));
    case "/content_blocks/list": {
      const blocks = listPage(account.blocks, params).map(showBlock).map(summary);
      return { count: blocks.length, content_blocks: blocks, message: "success" };
    }
    case "/content_blocks/info":
      return blockInfo(account, params.get("content_block_id"));
    case "/campaigns/list":
      return { campaigns: listNumbered(account.campaigns, params), message: "success" };
    case "/canvas/list":
      return { canvases: listNumbered(account.canvases, params), message: "success" };
    case "/campaigns/details": {
      const campaign = find(account.campaigns, params.get("campaign_id"));
      return { ...showDetails(campaign), messages: showMessages(campaign.messages) };
    }
    case "/canvas/details": {
      const canvas = find(account.canvases, params.get("canvas_id"));
      const steps = showDetails(canvas) && canvas.steps;
      return {
        ...showDetails(canvas),
        steps: steps.map(({ id, name, messages }) => ({
          id,
          name,
          messages: showMessages(messages),
        })),
      };
    }
    case "/campaigns/translations":
    case "/campaigns/translations/source":
    case "/canvas/translations":
    case "/canvas/translations/source":
      return readTranslations(account, path, Object.fromEntries(params));
  }
  throw notFound();
}

function answerSave(account, call, path, body) {
  const { email_template_id, template_name, content_block_id, ...fields } = body;
  switch (call) {
    case "POST /templates/email/create":
      return {
        email_template_id: create(account, "templates", { name: template_name, ...fields }),
        message: "success",
      };
    case "POST /templates/email/update":
      update(find(account.templates, email_template_id), {
        ...fields,
        ...(template_name ? { name: template_name } : {}),
      });
      return { message: "success" };
    case "POST /content_blocks/create":
      return { content_block_id: createBlock(account, fields), message: "success" };
    case "POST /content_blocks/update":
      update(find(account.blocks, content_block_id), fields);
      return { message: "success" };
    case "PUT /campaigns/translations":
    case "PUT /canvas/translations":
      writeTranslations(account, path, body);
      return { message: "success" };
  }
  throw notFound();
}

async function handleService(req, res) {
  const { pathname: path, searchParams } = new URL(req.url, "http://localhost");
  const account = authorize(req, path);
  if (req.method === "GET") return send(res, 200, answerGet(account, path, searchParams));
  const body = await readJson(req);
  countSave(account);
  const answer = answerSave(account, `${req.method} ${path}`, path, body);
  return send(res, req.method === "POST" && path.endsWith("/create") ? 201 : 200, answer);
}

// ---- The test controls --------------------------------------------------------------------------

async function handleControl(req, res) {
  const { pathname } = new URL(req.url, "http://localhost");
  if (pathname === "/health") return send(res, 200, { ok: true });
  const [, root, key, kind, id] = pathname.split("/").map(decodeURIComponent);
  if (root !== "accounts" || !key) throw notFound();
  if (!kind && req.method === "PUT") {
    loadAccount(key, await readJson(req));
    return send(res, 204);
  }
  const account = accounts.get(key);
  if (!account) throw notFound();
  const { templates, blocks, campaigns, canvases } = account;
  const lists = { templates, blocks, campaigns, canvases };
  if (!kind && req.method === "GET") return send(res, 200, lists);
  if (kind === "mode" && req.method === "PUT") {
    const { mode = "normal", times = 1, after = 0, denied = [] } = await readJson(req);
    if (!MODES.has(mode)) throw refuse(400, "mode");
    Object.assign(account, { mode, times, after, denied });
    return send(res, 204);
  }
  const item = find(lists[kind] ?? [], id);
  if (!item) throw notFound();
  if (req.method === "DELETE") {
    account[kind] = lists[kind].filter((other) => other !== item);
    return send(res, 204);
  }
  if (req.method !== "PATCH") throw notFound();
  // A marketer edits it, a minute after everything else that happened to it.
  Object.assign(item, await readJson(req), {
    updated_at: new Date(Date.now() + 60_000).toISOString(),
  });
  return send(res, 204);
}

function guard(handler) {
  return (req, res) => {
    handler(req, res).catch((error) => {
      if (error.status === 404) {
        console.error(`braze-mock: no answer for ${req.method} ${req.url}`);
      } else if (!(error instanceof HttpError)) {
        console.error("braze-mock:", error);
      }
      if (res.headersSent) return res.end();
      const { status, message } =
        error instanceof HttpError ? error : refuse(500, "internal error");
      return send(res, status, { message });
    });
  };
}

for (const [name, handler, port] of [
  ["Braze", handleService, API_PORT],
  ["controls", handleControl, CONTROL_PORT],
]) {
  createServer(guard(handler)).listen(port, "0.0.0.0", () =>
    console.log(`braze-mock: ${name} on port ${port}`),
  );
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => process.exit(0));
}
