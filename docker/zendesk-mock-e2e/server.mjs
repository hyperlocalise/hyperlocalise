// Stands in for Zendesk with the calls that apps/hyperlocalise-web/src/lib/zendesk makes to its Help
// Center API (https://developer.zendesk.com/api-reference/help_center/help-center-api/introduction/) and
// to its OAuth server. It is written from that documentation, and has not been compared with a real
// account.
//
// - docker/mock-gateway-e2e answers at the hosts below and passes each call on to port 4361.
//   harbour-e2e.zendesk.com is an account, and harbour-shop-e2e.zendesk.com is another brand of it.
//   Nobody uses vacant-e2e.zendesk.com, so it leads to Zendesk's website.
// - An OAuth client reaches the one help center it was loaded with, so tests never see each other's.
//   It signs in at the account's host with grant_type=client_credentials and gets a token. Any other
//   client gets 401.
// - A help center has languages, categories, sections and articles. Each of those has a text in every
//   language it was translated to, and one source language.
// - Lists come in pages of at most 3, whatever size is asked for, so that every test reads more than one.
// - A text is stored without `<script>` and with `<br/>` spelled `<br>`, because Zendesk cleans HTML too.
// - Tests use the control API on plain HTTP port 4360:
//     PUT    /clients/{client}         load a help center: { secret, brand: "harbour-e2e", locales,
//                                      defaultLocale, categories, sections, articles }. An item is
//                                      { id, parentId, parentSectionId, sourceLocale,
//                                        texts: { <locale>: { title, body, draft, outdated } } }
//     PUT    /clients/{client}/mode    { "mode": "normal" | "refused" | "forbidden" | "expired" | "busy" |
//                                      "failing", "times": 2, "after": 1 }
//     GET    /clients/{client}         { items: { <id>: { kind, texts } }, writes: [{ method, id, locale }] }
//     PATCH  /clients/{client}/items/{id}    { <locale>: { title, body, draft, outdated } } saved by an editor
//     DELETE /clients/{client}/items/{id}
//   "refused": the client cannot sign in, and its tokens stop working. "forbidden": it signs in, and every
//   call answers 403. "expired": the tokens it has stop working once. "busy": the next `times` calls answer
//   429. "failing": after `after` more writes, the next `times` writes answer 500.
// - Any other call gets 404 and a log line.
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";

const API_PORT = 4361;
const CONTROL_PORT = 4360;
const ACCOUNT_HOST = "harbour-e2e.zendesk.com";
const BRANDS = new Set(["harbour-e2e", "harbour-shop-e2e"]);
const SCOPE = "hc:read hc:write";
const PAGE_SIZE = 3;
const MODES = new Set(["normal", "refused", "forbidden", "expired", "busy", "failing"]);
/** The API's name of each kind of item, and what holds its title. */
const COLLECTIONS = { categories: "category", sections: "section", articles: "article" };

/** Client id -> { secret, brand, locales, defaultLocale, items, writes, mode, times, after }. */
const clients = new Map();
/** Access token -> client id. */
const tokens = new Map();

/** An answer other than 200, thrown from anywhere in a handler. */
class HttpError extends Error {
  constructor(status, body, headers = {}) {
    super(JSON.stringify(body));
    this.status = status;
    this.body = body;
    this.headers = headers;
  }
}

const notFound = () =>
  new HttpError(404, { error: "RecordNotFound", description: "Not found" });
const invalid = (description) => new HttpError(400, { error: "RecordInvalid", description });

function send(res, status, body, headers = {}) {
  if (body === undefined) {
    res.writeHead(status, headers);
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

// ---- A help center ------------------------------------------------------------------------------

const clean = (html) =>
  html.replace(/<script[\s\S]*?<\/script>/g, "").replaceAll(/<br\s*\/>/g, "<br>");

function saveText(item, locale, { title, body, draft, outdated }) {
  const before = item.texts[locale] ?? { title: "", body: "", draft: false, outdated: false };
  item.texts[locale] = {
    title: title ?? before.title,
    body: body === undefined ? before.body : clean(body),
    draft: draft ?? before.draft,
    outdated: outdated ?? before.outdated,
  };
}

const translationJson = (item, locale) => ({
  id: Number(`${item.id}${Object.keys(item.texts).indexOf(locale)}`),
  source_id: Number(item.id),
  source_type: item.kind,
  locale,
  ...item.texts[locale],
});

const translationsJson = (item) =>
  Object.keys(item.texts).map((locale) => translationJson(item, locale));

function itemJson(item, withTranslations) {
  const source = item.texts[item.sourceLocale];
  return {
    id: Number(item.id),
    source_locale: item.sourceLocale,
    locale: item.sourceLocale,
    ...(item.kind === "article"
      ? {
          title: source.title,
          body: source.body,
          draft: source.draft,
          section_id: Number(item.parentId),
        }
      : { name: source.title, description: source.body }),
    ...(item.kind === "section"
      ? {
          category_id: Number(item.parentId),
          parent_section_id: item.parentSectionId ? Number(item.parentSectionId) : null,
        }
      : {}),
    ...(withTranslations ? { translations: translationsJson(item) } : {}),
  };
}

/** One page of a list, after the cursor in the address. */
function page(name, items, query) {
  if (!query.has("page[size]")) throw invalid("This stand-in knows cursor pagination only");
  const start = Number(query.get("page[after]") ?? 0);
  const end = start + Math.min(Number(query.get("page[size]")), PAGE_SIZE);
  const hasMore = end < items.length;
  return {
    [name]: items.slice(start, end),
    meta: { has_more: hasMore, after_cursor: hasMore ? String(end) : null, before_cursor: null },
  };
}

// ---- What the app calls -------------------------------------------------------------------------

function spend(client) {
  client.times -= 1;
  if (client.times <= 0) client.mode = "normal";
}

async function signIn(req, res) {
  const { grant_type: grantType, client_id: id, client_secret: secret, scope } = await readJson(req);
  const client = clients.get(id);
  if (req.headers.host !== ACCOUNT_HOST) throw notFound();
  if (grantType !== "client_credentials" || scope !== SCOPE) {
    throw new HttpError(400, { error: "invalid_scope", error_description: "Invalid scope" });
  }
  if (!client || client.secret !== secret || client.mode === "refused") {
    throw new HttpError(401, {
      error: "invalid_client",
      error_description: "Client authentication failed",
    });
  }
  const token = randomUUID();
  tokens.set(token, id);
  return send(res, 200, {
    access_token: token,
    token_type: "bearer",
    scope: SCOPE,
    expires_in: 1800,
  });
}

/** The help center that the call's token reaches. */
function authorize(req) {
  const token = req.headers.authorization?.replace(/^Bearer /, "");
  const id = tokens.get(token);
  const client = clients.get(id);
  if (client?.mode === "expired") {
    for (const [other, owner] of tokens) if (owner === id) tokens.delete(other);
    client.mode = "normal";
    throw new HttpError(401, { error: "invalid_token", error_description: "The token expired" });
  }
  if (!client || client.mode === "refused") {
    throw new HttpError(401, { error: "Couldn't authenticate you" });
  }
  if (req.headers.host !== `${client.brand}.zendesk.com`) throw notFound();
  if (client.mode === "forbidden") {
    throw new HttpError(403, { error: { title: "Forbidden", message: "You do not have access" } });
  }
  if (client.mode === "busy") {
    spend(client);
    throw new HttpError(429, { error: "TooManyRequests" }, { "retry-after": "1" });
  }
  if (client.mode === "failing" && req.method !== "GET") {
    if (client.after > 0) {
      client.after -= 1;
    } else {
      spend(client);
      throw new HttpError(500, { error: "InternalServerError", description: "Internal error" });
    }
  }
  return client;
}

async function saveTranslation(req, res, client, item, locale) {
  const { translation } = await readJson(req);
  const target = locale ?? translation?.locale;
  if (!client.locales.includes(target)) throw invalid(`Locale ${target} is not enabled`);
  if (req.method === "POST" && item.texts[target]) throw invalid("Locale has already been taken");
  if (req.method === "PUT" && !item.texts[target]) throw notFound();
  saveText(item, target, translation);
  client.writes.push({ method: req.method, id: item.id, locale: target });
  return send(res, req.method === "POST" ? 201 : 200, {
    translation: translationJson(item, target),
  });
}

async function handleService(req, res) {
  const { pathname, searchParams } = new URL(req.url, "http://localhost");
  if (!BRANDS.has(req.headers.host?.replace(".zendesk.com", ""))) {
    return send(res, 302, undefined, { location: "https://www.zendesk.com/app/help-center-closed/" });
  }
  if (pathname === "/oauth/tokens" && req.method === "POST") return signIn(req, res);

  const [, api, version, root, ...path] = pathname.split("/").map(decodeURIComponent);
  if (`${api}/${version}/${root}` !== "api/v2/help_center") throw notFound();
  const client = authorize(req);
  const [name, id, child, locale] = path;
  if (name === "locales" && path.length === 1) {
    return send(res, 200, { locales: client.locales, default_locale: client.defaultLocale });
  }

  const kind = COLLECTIONS[name];
  if (!kind) throw notFound();
  const withTranslations = searchParams.get("include") === "translations";
  const listed = (kindOfItem, parentId) =>
    [...client.items.values()]
      .filter((item) => item.kind === kindOfItem && (!parentId || item.parentId === parentId))
      .map((item) => itemJson(item, withTranslations));
  if (path.length === 1 && req.method === "GET") {
    return send(res, 200, page(name, listed(kind), searchParams));
  }

  const item = found(client.items, id);
  if (item.kind !== kind) throw notFound();
  if (kind === "section" && child === "articles" && path.length === 3 && req.method === "GET") {
    return send(res, 200, page("articles", listed("article", id), searchParams));
  }
  if (child !== "translations" || path.length > 4) throw notFound();
  if (req.method === "GET" && !locale) {
    return send(res, 200, page("translations", translationsJson(item), searchParams));
  }
  if ((req.method === "POST" && !locale) || (req.method === "PUT" && locale)) {
    return saveTranslation(req, res, client, item, locale);
  }
  throw notFound();
}

// ---- The test controls --------------------------------------------------------------------------

async function handleControl(req, res) {
  const { pathname } = new URL(req.url, "http://localhost");
  if (pathname === "/health") return send(res, 200, { ok: true });
  const [, root, id, child, itemId] = pathname.split("/").map(decodeURIComponent);
  if (root !== "clients") throw notFound();

  if (!child && req.method === "PUT") {
    const helpCenter = await readJson(req);
    const items = Object.entries(COLLECTIONS).flatMap(([name, kind]) =>
      (helpCenter[name] ?? []).map((item) => [item.id, { ...item, kind }]),
    );
    clients.set(id, {
      secret: helpCenter.secret,
      brand: helpCenter.brand,
      locales: helpCenter.locales,
      defaultLocale: helpCenter.defaultLocale,
      items: new Map(items),
      writes: [],
      mode: "normal",
      times: 0,
      after: 0,
    });
    return send(res, 204);
  }
  const client = found(clients, id);
  if (!child && req.method === "GET") {
    return send(res, 200, { items: Object.fromEntries(client.items), writes: client.writes });
  }
  if (child === "mode" && req.method === "PUT") {
    const { mode, times = 1, after = 0 } = await readJson(req);
    if (!MODES.has(mode)) throw invalid("mode");
    Object.assign(client, { mode, times, after });
    return send(res, 204);
  }
  if (child !== "items") throw notFound();
  const item = found(client.items, itemId);
  if (req.method === "DELETE") {
    client.items.delete(itemId);
    return send(res, 204);
  }
  if (req.method !== "PATCH") throw notFound();
  for (const [locale, text] of Object.entries(await readJson(req))) saveText(item, locale, text);
  return send(res, 204);
}

function guard(handler) {
  return (req, res) => {
    handler(req, res).catch((error) => {
      if (error.status === 404) {
        console.error(`zendesk-mock: no answer for ${req.method} ${req.headers.host}${req.url}`);
      } else if (!(error instanceof HttpError)) {
        console.error("zendesk-mock:", error);
      }
      if (res.headersSent) return res.end();
      return error instanceof HttpError
        ? send(res, error.status, error.body, error.headers)
        : send(res, 500, { error: "InternalServerError" });
    });
  };
}

for (const [name, handler, port] of [
  ["Zendesk", handleService, API_PORT],
  ["controls", handleControl, CONTROL_PORT],
]) {
  createServer(guard(handler)).listen(port, "0.0.0.0", () =>
    console.log(`zendesk-mock: ${name} on port ${port}`),
  );
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => process.exit(0));
}
