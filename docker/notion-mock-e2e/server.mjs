// Stands in for the Notion API (https://developers.notion.com/reference/intro) with the calls that
// internal/notion makes:
//   POST /v1/search                                  pages by title, last edited first
//   GET  /v1/pages/{id}                              a page's title, address and whether it is in the trash
//   GET  /v1/pages/{id}/markdown?markdown_version=v2 a page's content
// It is written from Notion's documentation, and has not been compared with a real workspace.
//
// - docker/mock-gateway-e2e answers at the real https://api.notion.com and passes each call on to port
//   4491.
// - A connection reaches only the pages of its own account, so tests never see each other's. The
//   WorkOS emulator makes the access token, so a test gives it here after it connected the account.
// - Tests use the control API on plain HTTP port 4490. An account is what one person shared with the
//   app; `id` is any name a test chooses:
//     PUT    /accounts/{id}               { token, pages: [page] }, back to "normal"
//     PUT    /accounts/{id}/mode          { "mode": "normal" | "fail" | "revoked" }
//     PUT    /accounts/{id}/pages/{page}  add a page, or change the fields given, as a person in Notion
//     DELETE /accounts/{id}/pages/{page}  deleted for good, or no longer shared with the app
//     GET    /accounts/{id}/requests      every API request of the account, oldest first
//   "fail": every API call answers 503. "revoked": the person took the app's access away in Notion, so
//   its token is refused.
// - A page is { id, title, markdown, icon?, parentId?, trashed?, incomplete? }, with `id` as a UUID and
//   `markdown` in Notion's own flavor. `parentId` is the page it is in. `incomplete`: Notion cut the
//   page and names a block that can't be read either.
// - As in Notion, a page's content names its subpages, and what is in a trashed page is in the trash.
// - Any other call gets an error and a log line.
import { createServer } from "node:http";

const API_PORT = 4491;
const CONTROL_PORT = 4490;
const API_VERSION = "2026-12-01";
const MODES = new Set(["normal", "fail", "revoked"]);

/** id -> { token, pages: Map, mode, requests } */
const accounts = new Map();

class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.body = { object: "error", status, code, message };
  }
}

const notFound = () =>
  new HttpError(
    404,
    "object_not_found",
    "Could not find page. Make sure the relevant pages and databases are shared with your integration.",
  );

function send(res, status, body) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(body === undefined ? undefined : JSON.stringify(body));
}

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString("utf8");
  return text ? JSON.parse(text) : {};
}

/** Ids work with and without dashes. */
const plainId = (id) => id.replaceAll("-", "").toLowerCase();

/** Times that always grow, so that two changes in one millisecond differ. */
let lastChange = 0;

function changeTime() {
  lastChange = Math.max(Date.now(), lastChange + 1);
  return new Date(lastChange).toISOString();
}

function putPage(account, id, fields) {
  const existing = account.pages.get(plainId(id));
  const page = { title: "", markdown: "", ...existing, ...fields, id, lastEdited: changeTime() };
  account.pages.set(plainId(id), page);
  return page;
}

function isTrashed(account, page) {
  if (page.trashed) return true;
  const parent = page.parentId && account.pages.get(plainId(page.parentId));
  return parent ? isTrashed(account, parent) : false;
}

function addressOf({ id, title }) {
  const name = title.replaceAll(/[^A-Za-z0-9]+/g, "-").replaceAll(/^-|-$/g, "");
  return `https://www.notion.so/${name ? `${name}-` : ""}${plainId(id)}`;
}

function resource(account, page) {
  return {
    object: "page",
    id: page.id,
    url: addressOf(page),
    last_edited_time: page.lastEdited,
    in_trash: isTrashed(account, page),
    icon: page.icon ? { type: "emoji", emoji: page.icon } : null,
    parent: page.parentId
      ? { type: "page_id", page_id: page.parentId }
      : { type: "workspace", workspace: true },
    properties: {
      title: {
        id: "title",
        type: "title",
        title: page.title ? [{ type: "text", plain_text: page.title }] : [],
      },
    },
  };
}

function search(account, { query = "", page_size: size = 100, start_cursor: cursor = "0" }) {
  const found = [...account.pages.values()]
    .filter((page) => !isTrashed(account, page))
    .filter((page) => page.title.toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => b.lastEdited.localeCompare(a.lastEdited));
  const start = Number(cursor);
  const end = start + size;
  return {
    object: "list",
    results: found.slice(start, end).map((page) => resource(account, page)),
    has_more: end < found.length,
    next_cursor: end < found.length ? String(end) : null,
  };
}

function content(account, page) {
  const subpages = [...account.pages.values()]
    .filter(({ parentId }) => parentId && plainId(parentId) === plainId(page.id))
    .filter((subpage) => !isTrashed(account, subpage))
    .map((subpage) => `<page url="${addressOf(subpage)}">${subpage.title}</page>`);
  return {
    object: "page_markdown",
    id: page.id,
    markdown: [page.markdown, ...subpages].filter(Boolean).join("\n\n"),
    truncated: Boolean(page.incomplete),
    unknown_block_ids: page.incomplete ? ["00000000-0000-4000-8000-000000000000"] : [],
  };
}

function answerApi(account, method, url, body) {
  if (method === "POST" && url.pathname === "/v1/search") {
    return search(account, body);
  }
  const [, id, markdown] = /^\/v1\/pages\/([^/]+)(\/markdown)?$/.exec(url.pathname) ?? [];
  if (method !== "GET" || !id) {
    console.error(`notion-mock: no answer for ${method} ${url.pathname}`);
    throw new HttpError(400, "invalid_request_url", "Invalid request URL.");
  }
  const page = account.pages.get(plainId(id));
  if (!page) throw notFound();
  if (!markdown) return resource(account, page);
  if (url.searchParams.get("markdown_version") !== "v2") {
    throw new HttpError(400, "validation_error", "this stand-in only knows markdown_version=v2");
  }
  return content(account, page);
}

async function handleApi(req, res) {
  const url = new URL(req.url, "http://notion");
  if (url.pathname === "/health") return send(res, 200, {});
  const token = (req.headers.authorization ?? "").replace(/^Bearer /, "");
  const account = [...accounts.values()].find((entry) => entry.token === token);
  if (!account || account.mode === "revoked") {
    throw new HttpError(401, "unauthorized", "API token is invalid.");
  }
  const body = await readJson(req);
  account.requests.push({ method: req.method, path: url.pathname, body });
  if (account.mode === "fail") {
    throw new HttpError(503, "service_unavailable", "Notion is unavailable, please try again later.");
  }
  if (req.headers["notion-version"] !== API_VERSION) {
    throw new HttpError(400, "missing_version", `Notion-Version should be ${API_VERSION}.`);
  }
  return send(res, 200, answerApi(account, req.method, url, body));
}

async function handleControl(req, res) {
  const { pathname } = new URL(req.url, "http://control");
  if (pathname === "/health") return send(res, 200, {});
  const [collection, id, part, pageId] = pathname.split("/").filter(Boolean).map(decodeURIComponent);
  if (collection !== "accounts" || !id) return send(res, 404, { error: "unknown control" });
  const route = `${req.method} ${part ?? ""}`;
  if (route === "PUT ") {
    const { token, pages = [] } = await readJson(req);
    const account = { token, pages: new Map(), mode: "normal", requests: [] };
    for (const page of pages) putPage(account, page.id, page);
    accounts.set(id, account);
    return send(res, 204);
  }
  const account = accounts.get(id);
  if (!account) return send(res, 404, { error: "unknown account" });
  if (route === "GET requests") return send(res, 200, { requests: account.requests });
  if (route === "PUT mode") {
    const { mode } = await readJson(req);
    if (!MODES.has(mode)) return send(res, 400, { error: "unknown mode" });
    account.mode = mode;
    return send(res, 204);
  }
  if (route === "PUT pages" && pageId) {
    putPage(account, pageId, await readJson(req));
    return send(res, 204);
  }
  if (route === "DELETE pages" && pageId) {
    account.pages.delete(plainId(pageId));
    return send(res, 204);
  }
  return send(res, 404, { error: "unknown control" });
}

function serve(port, handle) {
  createServer((req, res) => {
    handle(req, res).catch((error) => {
      if (error instanceof HttpError) return send(res, error.status, error.body);
      console.error("notion-mock:", error);
      return send(res, 500, { error: String(error) });
    });
  }).listen(port, () => console.log(`notion-mock: port ${port}`));
}

serve(API_PORT, handleApi);
serve(CONTROL_PORT, handleControl);
