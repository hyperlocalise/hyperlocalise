// Stands in for Intercom with the calls that apps/hyperlocalise-web/src/lib/intercom and go-svc make to
// its REST API (https://developers.intercom.com/docs/references/rest-api/api.intercom.io/articles). It is
// written from that documentation, and has not been compared with a real workspace.
//
// - docker/mock-gateway-e2e answers at https://api.intercom.io, https://api.eu.intercom.io and
//   https://api.au.intercom.io, and passes each call on to port 4271. A workspace is in one of these
//   regions, and the other two refuse its token.
// - A token reaches a workspace with one Help Center, so tests never see each other's. Any other token
//   gets 401.
// - An article has text in several languages, each published or a draft. Saving a published language as a
//   draft takes it offline. Only the "Preview" version of the API can keep a draft next to the published
//   text, at /articles/{id}/draft.
// - `updated_at` of an article is about its default language, and articles are listed by it. A list leaves
//   `body_markdown` out.
// - Intercom keeps an article in a format of its own, so the Markdown it gives back can differ from what
//   it got. Here it always ends with a line break.
// - Tests use the control API on plain HTTP port 4270:
//     PUT    /workspaces/{token}                 { region, locales, collections: [{ id, name }],
//                                                  articles: [{ id, parent_ids, contents }] }
//     PUT    /workspaces/{token}/mode            { "mode": "normal" | "expired" | "busy" | "failing",
//                                                  "times": 3, "after": 1 }
//     GET    /workspaces/{token}/articles        { <id>: article } as they are now
//     PATCH  /workspaces/{token}/articles/{id}/{locale}   what an editor saves: title, description,
//                                                  body_markdown or state
//     POST   /workspaces/{token}/articles/{id}/{locale}/publish   puts the draft online
//     DELETE /workspaces/{token}/articles/{id}
//   `contents` is { <locale>: { title, description, body_markdown, state, draft } }. The first of
//   `locales` is the default language.
//   "expired": every call answers 401. "busy": the next `times` calls answer 429. "failing": after `after`
//   more saves, the next `times` saves answer 500. Both are normal again after that.
// - Any other call gets 404 and a log line.
import { createServer } from "node:http";

const API_PORT = 4271;
const CONTROL_PORT = 4270;
const REGION_HOSTS = {
  us: "api.intercom.io",
  eu: "api.eu.intercom.io",
  au: "api.au.intercom.io",
};
const HELP_CENTER = { id: "77", name: "Harbour Help" };
const VERSIONS = new Set(["2.16", "Preview"]);
const MODES = new Set(["normal", "expired", "busy", "failing"]);
/** Small, so that tests with a few articles need the next page. */
const SEARCH_PAGE_SIZE = 2;

/** token -> { region, locales, collections, articles, mode, times, after }. Articles are by id. */
const workspaces = new Map();

/** An answer other than 200, thrown from anywhere in a handler. */
class HttpError extends Error {}
const refuse = (status, message) => Object.assign(new HttpError(message), { status });
const notFound = () => refuse(404, "Resource Not Found");

function send(res, status, body, headers = {}) {
  if (body === undefined) {
    res.writeHead(status);
    return res.end();
  }
  res.writeHead(status, { "content-type": "application/json", ...headers });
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

const now = () => Math.floor(Date.now() / 1000);

// ---- Articles -----------------------------------------------------------------------------------

/** The text of one language, as Intercom keeps it. */
function readText({ title = "", description = "", body_markdown: markdown = "" }) {
  return { title, description, body_markdown: `${markdown.trimEnd()}\n` };
}

function showContent({ draft, ...content }, withDraft) {
  const shown = withDraft && draft ? { ...content, ...draft } : content;
  return {
    type: "article_content",
    ...shown,
    body: `<p>${shown.body_markdown.trim().replaceAll("&", "&amp;").replaceAll("<", "&lt;")}</p>`,
    author_id: 1,
  };
}

function showArticle(workspace, article, { withDraft = false } = {}) {
  const [defaultLocale] = workspace.locales;
  const contents = Object.fromEntries(
    Object.entries(article.contents).map(([locale, content]) => [
      locale,
      showContent(content, withDraft),
    ]),
  );
  return {
    ...contents[defaultLocale],
    type: "article",
    id: article.id,
    parent_ids: article.parent_ids,
    parent_id: article.parent_ids[0] ?? null,
    parent_type: article.parent_ids.length > 0 ? "collection" : null,
    default_locale: defaultLocale,
    translated_content: { type: "article_translated_content", ...contents },
  };
}

function showListItem(workspace, article) {
  const { body_markdown: _left, translated_content: translated, ...item } = showArticle(
    workspace,
    article,
  );
  const contents = Object.entries(translated).map(([locale, content]) => {
    if (locale === "type") return [locale, content];
    const { body_markdown: _markdown, ...rest } = content;
    return [locale, rest];
  });
  return { ...item, translated_content: Object.fromEntries(contents) };
}

/** Newest first, by when the default language changed. */
function sortedArticles(workspace) {
  const time = ({ contents }) => contents[workspace.locales[0]].updated_at;
  return [...workspace.articles.values()].sort((left, right) => time(right) - time(left));
}

function translatedContents(workspace, body) {
  const { type: _type, ...contents } = body.translated_content ?? {};
  for (const [locale, content] of Object.entries(contents)) {
    if (!workspace.locales.includes(locale)) {
      throw refuse(422, `The Help Center does not have the language ${locale}`);
    }
    if (content.body !== undefined && content.body_markdown !== undefined) {
      throw refuse(422, "body and body_markdown are mutually exclusive - please provide only one");
    }
    if (content.body_markdown === undefined) {
      throw refuse(422, "This stand-in reads body_markdown only");
    }
  }
  return Object.entries(contents);
}

function updateArticle(workspace, article, body) {
  for (const [locale, content] of translatedContents(workspace, body)) {
    const { state = "draft" } = article.contents[locale] ?? {};
    article.contents[locale] = {
      ...readText(content),
      state: content.state ?? state,
      updated_at: now(),
    };
  }
}

function stageDraft(workspace, article, body) {
  const [defaultLocale] = workspace.locales;
  if (article.contents[defaultLocale].state !== "published") {
    throw refuse(422, "The article must be published before a draft can be staged");
  }
  const contents = translatedContents(workspace, body);
  const missing = contents.find(([locale]) => article.contents[locale]?.state !== "published");
  if (missing) throw refuse(422, `A draft cannot be staged for ${missing[0]}: it is not published`);
  for (const [locale, content] of contents) {
    article.contents[locale].draft = readText(content);
  }
}

// ---- What the app calls -------------------------------------------------------------------------

/** The workspace that the call's token reaches. */
function authorize(req) {
  const token = req.headers.authorization?.replace(/^Bearer /, "");
  const workspace = workspaces.get(token);
  if (
    !workspace ||
    workspace.mode === "expired" ||
    req.headers.host !== REGION_HOSTS[workspace.region]
  ) {
    throw refuse(401, "Access Token Invalid");
  }
  if (workspace.mode === "busy") {
    spend(workspace);
    throw refuse(429, "Exceeded rate limit");
  }
  return workspace;
}

function spend(workspace) {
  workspace.times -= 1;
  if (workspace.times <= 0) workspace.mode = "normal";
}

function countSave(workspace) {
  if (workspace.mode !== "failing") return;
  if (workspace.after <= 0) {
    spend(workspace);
    throw refuse(500, "Server error");
  }
  workspace.after -= 1;
}

function searchArticles(workspace, params) {
  if (params.get("help_center_id") !== HELP_CENTER.id) throw notFound();
  const state = params.get("state") ?? "published";
  const matching = sortedArticles(workspace)
    .map((article) => showArticle(workspace, article))
    .filter((article) => state === "all" || article.state === state);
  const start = Number(params.get("starting_after") ?? 0);
  const end = start + SEARCH_PAGE_SIZE;
  return {
    type: "list",
    total_count: matching.length,
    data: { articles: matching.slice(start, end), highlights: [] },
    pages: {
      type: "pages",
      per_page: SEARCH_PAGE_SIZE,
      next: end < matching.length ? { per_page: SEARCH_PAGE_SIZE, starting_after: `${end}` } : null,
    },
  };
}

/** Everything is on the first page. */
function listPage(params, items) {
  const page = Number(params.get("page") ?? 1);
  return {
    type: "list",
    data: page === 1 ? items : [],
    total_count: items.length,
    pages: { type: "pages", page, total_pages: 1, next: null },
  };
}

async function handleService(req, res) {
  const { pathname, searchParams } = new URL(req.url, "http://localhost");
  const workspace = authorize(req);
  const version = req.headers["intercom-version"];
  if (!VERSIONS.has(version)) throw refuse(400, `This stand-in does not know version ${version}`);
  const { locales, collections, articles } = workspace;

  switch (`${req.method} ${pathname}`) {
    case "GET /me":
      return send(res, 200, { type: "admin", id: "1", app: { name: "Harbour" } });
    case "GET /help_center/help_centers":
      return send(
        res,
        200,
        listPage(searchParams, [
          {
            type: "help_center",
            id: HELP_CENTER.id,
            display_name: HELP_CENTER.name,
            default_locale: locales[0],
            locales,
          },
        ]),
      );
    case "GET /help_center/collections":
      return send(
        res,
        200,
        listPage(
          searchParams,
          collections.map(({ id, name }) => ({
            type: "collection",
            id,
            name,
            help_center_id: Number(HELP_CENTER.id),
            default_locale: locales[0],
          })),
        ),
      );
    case "GET /articles":
      return send(
        res,
        200,
        listPage(
          searchParams,
          sortedArticles(workspace).map((article) => showListItem(workspace, article)),
        ),
      );
    case "GET /articles/search":
      return send(res, 200, searchArticles(workspace, searchParams));
  }

  const [, id, draft] = pathname.match(/^\/articles\/(\d+)(\/draft)?$/) ?? [];
  if (!id || !["GET", "PUT"].includes(req.method)) throw notFound();
  if (draft && version !== "Preview") throw notFound();
  const article = found(articles, id);
  if (req.method === "PUT") {
    const body = await readJson(req);
    countSave(workspace);
    (draft ? stageDraft : updateArticle)(workspace, article, body);
  }
  return send(res, 200, showArticle(workspace, article, { withDraft: Boolean(draft) }));
}

// ---- The test controls --------------------------------------------------------------------------

async function handleControl(req, res) {
  const { pathname } = new URL(req.url, "http://localhost");
  if (pathname === "/health") return send(res, 200, { ok: true });
  const [, root, token, kind, id, locale, action] = pathname.split("/").map(decodeURIComponent);
  if (root !== "workspaces") throw notFound();

  if (!kind && req.method === "PUT") {
    const { region = "us", locales, collections, articles } = await readJson(req);
    const loaded = articles.map(({ id: articleId, parent_ids, contents }) => [
      articleId,
      {
        id: articleId,
        parent_ids,
        contents: Object.fromEntries(
          Object.entries(contents).map(([language, content]) => [
            language,
            {
              ...readText(content),
              state: content.state ?? "published",
              updated_at: content.updated_at ?? now(),
            },
          ]),
        ),
      },
    ]);
    workspaces.set(token, {
      region,
      locales,
      collections,
      articles: new Map(loaded),
      mode: "normal",
      times: 0,
      after: 0,
    });
    return send(res, 204);
  }
  const workspace = found(workspaces, token);
  if (kind === "mode" && req.method === "PUT") {
    const { mode, times = 1, after = 0 } = await readJson(req);
    if (!MODES.has(mode)) throw refuse(400, "mode");
    Object.assign(workspace, { mode, times, after });
    return send(res, 204);
  }
  if (kind !== "articles") throw notFound();
  if (!id && req.method === "GET") return send(res, 200, Object.fromEntries(workspace.articles));
  const { contents } = found(workspace.articles, id);
  if (!locale && req.method === "DELETE") {
    workspace.articles.delete(id);
    return send(res, 204);
  }
  if (action === "publish" && req.method === "POST") {
    const { draft, ...content } = contents[locale];
    contents[locale] = { ...content, ...draft, state: "published", updated_at: now() };
    return send(res, 204);
  }
  if (!locale || action || req.method !== "PATCH") throw notFound();
  const content = { state: "published", ...contents[locale], ...(await readJson(req)) };
  contents[locale] = { ...content, ...readText(content), updated_at: now() };
  return send(res, 204);
}

function guard(handler) {
  return (req, res) => {
    handler(req, res).catch((error) => {
      if (error.status === 404) {
        console.error(`intercom-mock: no answer for ${req.method} ${req.url}`);
      } else if (!(error instanceof HttpError)) {
        console.error("intercom-mock:", error);
      }
      if (res.headersSent) return res.end();
      const { status, message } =
        error instanceof HttpError ? error : refuse(500, "Internal Server Error");
      return send(res, status, { type: "error.list", errors: [{ code: `${status}`, message }] });
    });
  };
}

for (const [name, handler, port] of [
  ["Intercom", handleService, API_PORT],
  ["controls", handleControl, CONTROL_PORT],
]) {
  createServer(guard(handler)).listen(port, "0.0.0.0", () =>
    console.log(`intercom-mock: ${name} on port ${port}`),
  );
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => process.exit(0));
}
