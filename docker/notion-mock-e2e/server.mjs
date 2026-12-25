// Stands in for the Notion API (https://developers.notion.com/reference/intro) with the calls that
// internal/notion and the web app's src/lib/notion make:
//   POST  /v1/search                                  pages or data sources by title, last edited first
//   GET   /v1/databases/{id}                          the data sources of a database
//   GET   /v1/data_sources/{id}                       a table and its columns
//   POST  /v1/data_sources/{id}/query                 its rows
//   POST  /v1/pages                                   an empty page in a page, or a row
//   GET   /v1/pages/{id}                              a page's title, address and whether it is in the trash
//   PATCH /v1/pages/{id}                              its title and columns
//   GET   /v1/pages/{id}/markdown?markdown_version=v2 a page's content
//   PATCH /v1/pages/{id}/markdown                     replaces it, or parts of it
//   GET   /v1/blocks/{id}/children                    its paragraphs, each a block of its own
//   PATCH /v1/blocks/{id}/children                    puts an uploaded file after a block
//   DELETE /v1/blocks/{id}
//   POST  /v1/file_uploads, /v1/file_uploads/{id}/send
// and the files themselves at https://prod-files-secure.s3.us-west-2.amazonaws.com, whose addresses are
// signed anew each time a page is read.
// It is written from Notion's documentation, and has not been compared with a real workspace.
//
// - docker/mock-gateway-e2e answers at the real addresses and passes each call on to port 4491.
// - A connection reaches only the pages of its own account, so tests never see each other's. The
//   WorkOS emulator makes the access token, so a test gives it here after it connected the account.
// - Tests use the control API on plain HTTP port 4490. An account is what one person shared with the
//   app; `id` is any name a test chooses:
//     PUT    /accounts/{id}               { token, pages: [page], databases?: [database],
//                                           files?: { path: text } }, back to "normal"
//     PUT    /accounts/{id}/mode          { "mode": "normal" | "fail" | "revoked" }
//     PUT    /accounts/{id}/pages/{page}  add a page, or change the fields given, as a person in Notion
//     DELETE /accounts/{id}/pages/{page}  deleted for good, or no longer shared with the app
//     GET    /accounts/{id}/pages         all pages as they are now
//     GET    /accounts/{id}/requests      every API request of the account, oldest first
//   "fail": every API call answers 503. "revoked": the person took the app's access away in Notion, so
//   its token is refused.
// - A page is { id, title, markdown, icon?, parentId?, trashed?, incomplete? }, with `id` as a UUID and
//   `markdown` in Notion's own flavor. `parentId` is the page it is in. `incomplete`: Notion cut the
//   page and names a block that can't be read either. A row has `databaseId`, and `values`: text by the
//   name of the column.
// - A database is { id, title, columns }, with `columns` as { name: type }: "title", "rich_text" or
//   "select". Its only data source has another id, as in Notion.
// - As in Notion, a page's content names its subpages, and what is in a trashed page is in the trash.
//   Content that would delete a subpage is refused, and bold text comes back as **bold** however it was
//   written.
// - Any other call gets an error and a log line.
import { createHash, randomUUID } from "node:crypto";
import { createServer } from "node:http";

const API_PORT = 4491;
const CONTROL_PORT = 4490;
const API_VERSION = "2026-12-01";
const FILES_HOST = "prod-files-secure.s3.us-west-2.amazonaws.com";
const FILE_ADDRESS = /https:\/\/prod-files-secure\.s3\.us-west-2\.amazonaws\.com\/[^\s")?]+/g;
const MODES = new Set(["normal", "fail", "revoked"]);

/** id -> { token, pages: Map, databases: [], blocks: Map, mode, requests } */
const accounts = new Map();

/** What Notion stores, by path: { type, content }. An upload has no address before it is on a page. */
const files = new Map();
const uploads = new Map();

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

const invalid = (message) => new HttpError(400, "validation_error", message);

function send(res, status, body) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(body === undefined ? undefined : JSON.stringify(body));
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks);
}

async function readJson(req) {
  const text = (await readBody(req)).toString("utf8");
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

const richText = (text) => (text ? [{ type: "text", plain_text: text }] : []);
const plainText = (parts) => parts.map((part) => part.plain_text ?? part.text.content).join("");

/** An id that stays the same and is not the one it is made from. */
function derivedId(id, name) {
  const hash = createHash("sha256").update(`${plainId(id)} ${name}`).digest("hex");
  return [8, 4, 4, 4, 12].reduce(
    ({ parts, at }, length) => ({ parts: [...parts, hash.slice(at, at + length)], at: at + length }),
    { parts: [], at: 0 },
  ).parts.join("-");
}

const dataSourceId = (database) => derivedId(database.id, "data source");
/** Notion's ids of columns hold percent signs. */
const columnId = (name) =>
  `%3A${createHash("sha256").update(name).digest("hex").slice(0, 4)}`;

function findDatabase(account, id) {
  const found = account.databases.find((database) =>
    [database.id, dataSourceId(database)].some((known) => plainId(known) === plainId(id)),
  );
  if (!found) throw notFound();
  return found;
}

function findPage(account, id) {
  const page = account.pages.get(plainId(id));
  if (!page) throw notFound();
  return page;
}

function columnValue(type, text) {
  if (type === "select") return { type, select: text ? { name: text } : null };
  return { type, [type]: richText(text) };
}

/** `asked`: ids of columns. Notion sends no other but the title. */
function rowProperties(database, page, asked) {
  return Object.fromEntries(
    Object.entries(database.columns)
      .filter(([name, type]) => type === "title" || asked.includes(columnId(name)))
      .map(([name, type]) => {
        const text = type === "title" ? page.title : page.values?.[name];
        return [name, { id: type === "title" ? "title" : columnId(name), ...columnValue(type, text) }];
      }),
  );
}

function parentOf(database, page) {
  if (database) return { type: "data_source_id", data_source_id: dataSourceId(database) };
  if (page.parentId) return { type: "page_id", page_id: page.parentId };
  return { type: "workspace", workspace: true };
}

function resource(account, page, asked = []) {
  const database = page.databaseId ? findDatabase(account, page.databaseId) : null;
  return {
    object: "page",
    id: page.id,
    url: addressOf(page),
    last_edited_time: page.lastEdited,
    in_trash: isTrashed(account, page),
    icon: page.icon ? { type: "emoji", emoji: page.icon } : null,
    parent: parentOf(database, page),
    properties: database
      ? rowProperties(database, page, asked)
      : { title: { id: "title", type: "title", title: richText(page.title) } },
  };
}

function dataSource(database) {
  return {
    object: "data_source",
    id: dataSourceId(database),
    url: addressOf(database),
    last_edited_time: new Date(0).toISOString(),
    in_trash: false,
    icon: null,
    title: richText(database.title),
    properties: Object.fromEntries(
      Object.entries(database.columns).map(([name, type]) => [
        name,
        {
          id: type === "title" ? "title" : columnId(name),
          type,
          [type]: type === "select" ? { options: [] } : {},
        },
      ]),
    ),
  };
}

function listOf(results, { page_size: size = 100, start_cursor: cursor = "0" }) {
  const start = Number(cursor);
  const end = start + size;
  return {
    object: "list",
    results: results.slice(start, end),
    has_more: end < results.length,
    next_cursor: end < results.length ? String(end) : null,
  };
}

function search(account, body) {
  const matches = ({ title }) => title.toLowerCase().includes((body.query ?? "").toLowerCase());
  if (body.filter?.value === "data_source") {
    return listOf(account.databases.filter(matches).map(dataSource), body);
  }
  const found = [...account.pages.values()]
    .filter((page) => !isTrashed(account, page) && matches(page))
    .sort((a, b) => b.lastEdited.localeCompare(a.lastEdited));
  return listOf(
    found.map((page) => resource(account, page)),
    body,
  );
}

function subpages(account, page) {
  return [...account.pages.values()]
    .filter(({ parentId }) => parentId && plainId(parentId) === plainId(page.id))
    .filter((subpage) => !isTrashed(account, subpage));
}

let signatures = 0;

function content(account, page) {
  const inside = subpages(account, page).map(
    (subpage) => `<page url="${addressOf(subpage)}">${subpage.title}</page>`,
  );
  return {
    object: "page_markdown",
    id: page.id,
    markdown: [page.markdown, ...inside]
      .filter(Boolean)
      .join("\n\n")
      .replaceAll(FILE_ADDRESS, (address) => {
        signatures += 1;
        return `${address}?X-Amz-Signature=${signatures}`;
      }),
    truncated: Boolean(page.incomplete),
    unknown_block_ids: page.incomplete ? ["00000000-0000-4000-8000-000000000000"] : [],
  };
}

/** Content as Notion gives it back. Its subpages are pages of their own here. */
function storedMarkdown(markdown) {
  return markdown
    .replaceAll(/<\/?b>/g, "**")
    .replaceAll(/<\/?i>/g, "*")
    .replaceAll(/<page url="[^"]*">[^<]*<\/page>/g, "")
    .replaceAll(/(https:\/\/prod-files-secure[^\s")?]+)\?[^\s")]*/g, "$1")
    .trim();
}

function changeContent(account, page, body) {
  const { markdown } = content(account, page);
  let next;
  if (body.type === "replace_content") {
    next = body.replace_content.new_str;
  } else if (body.type === "update_content") {
    next = markdown;
    for (const { old_str: from, new_str: to } of body.update_content.content_updates) {
      const times = next.split(from).length - 1;
      if (times !== 1) throw invalid(`old_str was found ${times} times in the page: ${from}`);
      next = next.replace(from, () => to);
    }
  } else {
    throw invalid("this stand-in only knows replace_content and update_content");
  }
  const lost = subpages(account, page).filter((subpage) => !next.includes(addressOf(subpage)));
  if (lost.length > 0) {
    throw invalid(`This would delete the child page "${lost[0].title}". Set allow_deleting_content.`);
  }
  const moved = [...next.matchAll(/<page url="([^"]*)">/g)].filter(
    ([, url]) => !subpages(account, page).some((subpage) => addressOf(subpage) === url),
  );
  if (moved.length > 0) throw invalid("this stand-in does not move pages");
  putPage(account, page.id, { ...page, markdown: storedMarkdown(next) });
  return content(account, findPage(account, page.id));
}

/** The title and column texts of a page, from the properties of a request. */
function fieldsOf(database, properties) {
  const fields = { values: {} };
  for (const [name, value] of Object.entries(properties)) {
    const type = database ? database.columns[name] : name === "title" ? "title" : undefined;
    if (!type) throw invalid(`${name} is not a property that exists.`);
    if (!(type in value)) throw invalid(`${name} is expected to be ${type}.`);
    const text = type === "select" ? (value.select?.name ?? "") : plainText(value[type]);
    if (type === "title") fields.title = text;
    else fields.values[name] = text;
  }
  return fields;
}

function createPage(account, { parent, properties, icon }) {
  const database = parent.data_source_id ? findDatabase(account, parent.data_source_id) : null;
  if (!database) findPage(account, parent.page_id);
  const page = putPage(account, randomUUID(), {
    ...(database ? { databaseId: database.id } : { parentId: parent.page_id }),
    ...(icon ? { icon: icon.emoji } : {}),
    ...fieldsOf(database, properties),
  });
  return resource(account, page);
}

function changeProperties(account, page, { properties }) {
  const database = page.databaseId ? findDatabase(account, page.databaseId) : null;
  const { values, ...title } = fieldsOf(database, properties);
  return resource(
    account,
    putPage(account, page.id, { ...title, values: { ...page.values, ...values } }),
  );
}

/** The blocks of a page: here each part between empty lines is one paragraph. */
function blocksOf(account, page) {
  return page.markdown
    .split(/\n{2,}/)
    .filter(Boolean)
    .map((text, at) => {
      const id = derivedId(page.id, `${at} ${text}`);
      account.blocks.set(plainId(id), { pageId: page.id, text });
      return {
        object: "block",
        id,
        type: "paragraph",
        has_children: false,
        paragraph: { rich_text: richText(text) },
      };
    });
}

/** Puts `next` in place of a block. */
function changeBlock(account, id, next) {
  const block = account.blocks.get(plainId(id));
  if (!block) throw notFound();
  const page = findPage(account, block.pageId);
  const parts = page.markdown.split(/\n{2,}/).filter(Boolean);
  const at = parts.indexOf(block.text);
  if (at < 0) throw notFound();
  parts.splice(at, 1, ...next(block.text));
  putPage(account, page.id, { markdown: parts.join("\n\n") });
  return { object: "block", id };
}

function appendFile(account, { position, children }) {
  return changeBlock(account, position.after_block.id, (text) => [
    text,
    ...children.map((child) => {
      const { file_upload: upload, caption } = child[child.type];
      const file = uploads.get(upload.id);
      if (!file?.content) throw invalid("The file upload is not uploaded yet.");
      const path = `/${upload.id}/${file.name}`;
      files.set(path, file);
      const address = `https://${FILES_HOST}${path}`;
      const name = plainText(caption);
      return child.type === "image"
        ? `![${name}](${address})`
        : `<${child.type} src="${address}">${name}</${child.type}>`;
    }),
  ]);
}

async function uploadFile(id, req, raw) {
  const upload = uploads.get(id);
  if (!upload) throw notFound();
  const form = await new Response(raw, {
    headers: { "content-type": req.headers["content-type"] },
  }).formData();
  const file = form.get("file");
  uploads.set(id, { ...upload, type: file.type, content: Buffer.from(await file.arrayBuffer()) });
  return { object: "file_upload", id, status: "uploaded" };
}

function answerApi(account, method, url, body) {
  const [, collection, id = "", part = ""] = url.pathname.split("/").filter(Boolean);
  const asked = url.searchParams.getAll("filter_properties");
  if (part === "markdown" && url.searchParams.get("markdown_version") !== "v2") {
    throw invalid("this stand-in only knows markdown_version=v2");
  }
  switch (`${method} ${collection}${id ? "/id" : ""}${part ? `/${part}` : ""}`) {
    case "POST search":
      return search(account, body);
    case "GET databases/id": {
      const database = findDatabase(account, id);
      if (plainId(database.id) !== plainId(id)) throw notFound();
      return {
        ...dataSource(database),
        object: "database",
        id: database.id,
        data_sources: [{ id: dataSourceId(database), name: database.title }],
      };
    }
    case "GET data_sources/id":
      return dataSource(findDatabase(account, id));
    case "POST data_sources/id/query": {
      const database = findDatabase(account, id);
      const rows = [...account.pages.values()].filter(
        (page) => page.databaseId === database.id && !page.trashed,
      );
      return listOf(
        rows.map((row) => resource(account, row, asked)),
        body,
      );
    }
    case "POST pages":
      return createPage(account, body);
    case "GET pages/id":
      return resource(account, findPage(account, id), asked);
    case "PATCH pages/id":
      return changeProperties(account, findPage(account, id), body);
    case "GET pages/id/markdown":
      return content(account, findPage(account, id));
    case "PATCH pages/id/markdown":
      return changeContent(account, findPage(account, id), body);
    case "GET blocks/id/children":
      return listOf(blocksOf(account, findPage(account, id)), {});
    case "PATCH blocks/id/children":
      return appendFile(account, body);
    case "DELETE blocks/id":
      return changeBlock(account, id, () => []);
    case "POST file_uploads": {
      const upload = randomUUID();
      uploads.set(upload, { name: body.filename });
      return { object: "file_upload", id: upload, status: "pending" };
    }
    default:
      console.error(`notion-mock: no answer for ${method} ${url.pathname}`);
      throw new HttpError(400, "invalid_request_url", "Invalid request URL.");
  }
}

/** A stored file. Its address is signed, and Amazon refuses a request that has a token as well. */
function sendFile(req, res, url) {
  const file = files.get(url.pathname);
  if (!file || !url.searchParams.has("X-Amz-Signature") || req.headers.authorization) {
    res.writeHead(403);
    return res.end();
  }
  res.writeHead(200, { "content-type": file.type, "content-length": file.content.length });
  return res.end(file.content);
}

async function handleApi(req, res) {
  const url = new URL(req.url, "http://notion");
  if (url.pathname === "/health") return send(res, 200, {});
  if (req.headers.host === FILES_HOST) return sendFile(req, res, url);
  const token = (req.headers.authorization ?? "").replace(/^Bearer /, "");
  const account = [...accounts.values()].find((entry) => entry.token === token);
  if (!account || account.mode === "revoked") {
    throw new HttpError(401, "unauthorized", "API token is invalid.");
  }
  const raw = await readBody(req);
  const sentFile = /^\/v1\/file_uploads\/([^/]+)\/send$/.exec(url.pathname)?.[1];
  const body = raw.length > 0 && !sentFile ? JSON.parse(raw.toString("utf8")) : {};
  account.requests.push({ method: req.method, path: url.pathname, body });
  if (account.mode === "fail") {
    throw new HttpError(503, "service_unavailable", "Notion is unavailable, please try again later.");
  }
  if (req.headers["notion-version"] !== API_VERSION) {
    throw new HttpError(400, "missing_version", `Notion-Version should be ${API_VERSION}.`);
  }
  return send(
    res,
    200,
    sentFile ? await uploadFile(sentFile, req, raw) : answerApi(account, req.method, url, body),
  );
}

async function handleControl(req, res) {
  const { pathname } = new URL(req.url, "http://control");
  if (pathname === "/health") return send(res, 200, {});
  const [collection, id, part, pageId] = pathname.split("/").filter(Boolean).map(decodeURIComponent);
  if (collection !== "accounts" || !id) return send(res, 404, { error: "unknown control" });
  const route = `${req.method} ${part ?? ""}`;
  if (route === "PUT ") {
    const { token, pages = [], databases = [], files: stored = {} } = await readJson(req);
    const account = {
      token,
      pages: new Map(),
      databases,
      blocks: new Map(),
      mode: "normal",
      requests: [],
    };
    for (const [path, text] of Object.entries(stored)) {
      files.set(path, { type: "image/png", content: Buffer.from(text) });
    }
    for (const page of pages) putPage(account, page.id, page);
    accounts.set(id, account);
    return send(res, 204);
  }
  const account = accounts.get(id);
  if (!account) return send(res, 404, { error: "unknown account" });
  if (route === "GET pages") return send(res, 200, { pages: [...account.pages.values()] });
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
