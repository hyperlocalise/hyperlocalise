// Stands in for Webflow with the calls that apps/hyperlocalise-web/src/lib/webflow and go-svc make to
// its Data API v2 (https://developers.webflow.com/data/reference). It is written from that
// documentation, and has not been compared with a real site.
//
// - docker/mock-gateway-e2e answers at https://api.webflow.com, and passes each call on to port 4221.
// - A site token reaches the one site it was loaded with, so tests never see each other's. An unknown
//   token gets 401.
// - An item has one variant for each language, with its own times of change and publication. As on
//   Webflow, an update names the language in its body and changes the primary one without it. Only
//   `insert` adds a variant, and it needs a name and a slug.
// - A slug takes unaccented letters, digits, hyphens and underscores only, and an Option takes the id
//   of one of its choices. Anything else gets 400, and so does a field that the collection lacks.
// - Tests use the control API on plain HTTP port 4220:
//     PUT    /tokens/{token}         load a site: { siteId, displayName, locales: [{ tag, enabled }], the
//                                    primary one first, collections: [{ id, displayName, slug, fields,
//                                    items: [{ id, fieldData: { <tag>: {} } }] }] }
//     PUT    /tokens/{token}/mode    { "mode": "normal" | "expired" | "busy" | "failing", "times": 2,
//                                    "after": 1 }
//     GET    /sites/{site}           { items: { <id>: { <tag>: { fieldData, isDraft, lastUpdated,
//                                    lastPublished } } } } as they are now
//     PATCH  /sites/{site}/items/{id}    { locale, fieldData } saved by an editor
//     DELETE /sites/{site}/items/{id}
//   "expired": every call answers 401. "busy": the next `times` calls answer 429. "failing": after
//   `after` more writes, the next `times` writes answer 500. Both are normal again after that.
// - Any other call gets 404 and a log line.
import { createServer } from "node:http";

const API_PORT = 4221;
const CONTROL_PORT = 4220;
const PAGE_SIZE = 100;
const MODES = new Set(["normal", "expired", "busy", "failing"]);
const SLUG = /^[a-z0-9_][a-z0-9_-]{0,255}$/i;

/** token -> { siteId, mode, times, after } */
const tokens = new Map();
/** Site id -> { id, displayName, locales, collections }. A collection keeps its items by id. */
const sites = new Map();

/** An answer other than 200, thrown from anywhere in a handler. */
class HttpError extends Error {
  constructor(status, code, message, headers = {}) {
    super(message);
    this.status = status;
    this.headers = headers;
    this.body = { code, message, externalReference: null, details: [] };
  }
}

const notFound = () => new HttpError(404, "resource_not_found", "Requested resource not found");
const invalid = (message) => new HttpError(400, "validation_error", `Validation Error: ${message}`);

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

// ---- A site -------------------------------------------------------------------------------------

function newVariant(fieldData) {
  const now = new Date().toISOString();
  return { fieldData, isDraft: true, createdOn: now, lastUpdated: now, lastPublished: null };
}

function loadSite({ siteId, displayName, locales, collections }) {
  const siteLocales = locales.map(({ tag, enabled = true }) => ({
    id: `${siteId}-locale-${tag}`,
    cmsLocaleId: `${siteId}-cms-${tag}`,
    tag,
    enabled,
    subdirectory: tag.toLowerCase(),
  }));
  const localeId = (tag) => siteLocales.find((locale) => locale.tag === tag).cmsLocaleId;
  sites.set(siteId, {
    id: siteId,
    displayName,
    locales: siteLocales,
    collections: new Map(
      collections.map(({ items = [], ...collection }) => [
        collection.id,
        {
          ...collection,
          items: new Map(
            items.map(({ id, fieldData }) => [
              id,
              new Map(
                Object.entries(fieldData).map(([tag, data]) => [localeId(tag), newVariant(data)]),
              ),
            ]),
          ),
        },
      ]),
    ),
  });
}

function assertFieldData(collection, fieldData) {
  const fields = new Map(collection.fields.map((field) => [field.slug, field]));
  for (const [slug, value] of Object.entries(fieldData)) {
    const field = fields.get(slug);
    if (!field) throw invalid(`the field "${slug}" is not described in the schema`);
    if (slug === "slug" && !SLUG.test(value)) {
      throw invalid(`the slug "${value}" must be alphanumerical and without spaces`);
    }
    const choices = field.validations?.options;
    if (choices && !choices.some((choice) => choice.id === value)) {
      throw invalid(`the field "${slug}" has no option "${value}"`);
    }
  }
}

function changed(variant, fieldData) {
  variant.fieldData = { ...variant.fieldData, ...fieldData };
  variant.lastUpdated = new Date().toISOString();
}

const itemJson = (id, cmsLocaleId, variant) => ({ id, cmsLocaleId, isArchived: false, ...variant });

// ---- What the app calls -------------------------------------------------------------------------

/** The site that the call's token reaches. */
function authorize(req) {
  const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? "")?.[1];
  const access = tokens.get(token);
  if (!access || access.mode === "expired") {
    throw new HttpError(401, "not_authorized", "Request not authorized");
  }
  if (access.mode === "busy") {
    spend(access);
    throw new HttpError(429, "too_many_requests", "Too many requests", { "retry-after": "1" });
  }
  if (access.mode === "failing" && req.method !== "GET") {
    if (access.after > 0) {
      access.after -= 1;
    } else {
      spend(access);
      throw new HttpError(500, "internal_error", "An internal error occurred");
    }
  }
  return found(sites, access.siteId);
}

function spend(access) {
  access.times -= 1;
  if (access.times <= 0) access.mode = "normal";
}

function siteSummary({ id, displayName }) {
  return { id, displayName, shortName: id, lastPublished: null, lastUpdated: null };
}

function handleSiteCall(site, id, kind) {
  if (!id) return { sites: [siteSummary(site)] };
  if (id !== site.id) throw notFound();
  if (!kind) {
    const [primary, ...secondary] = site.locales;
    return { ...siteSummary(site), locales: { primary, secondary } };
  }
  if (kind !== "collections") throw notFound();
  return {
    collections: [...site.collections.values()].map(({ id: collectionId, displayName, slug }) => ({
      id: collectionId,
      displayName,
      slug,
      lastUpdated: null,
    })),
  };
}

function localeOf(site, cmsLocaleId = site.locales[0].cmsLocaleId) {
  if (!site.locales.some((locale) => locale.cmsLocaleId === cmsLocaleId)) {
    throw invalid(`the site has no locale "${cmsLocaleId}"`);
  }
  return cmsLocaleId;
}

function listItems(site, collection, query) {
  const cmsLocaleId = localeOf(site, query.get("cmsLocaleId") ?? undefined);
  const since = query.get("lastUpdated[gte]") ?? "";
  const items = [...collection.items]
    .filter(([, variants]) => variants.has(cmsLocaleId))
    .map(([id, variants]) => itemJson(id, cmsLocaleId, variants.get(cmsLocaleId)))
    .filter((item) => item.lastUpdated >= since);
  if (query.get("sortBy") === "lastUpdated") {
    items.sort((left, right) => left.lastUpdated.localeCompare(right.lastUpdated));
    if (query.get("sortOrder") === "desc") items.reverse();
  }
  const offset = Number(query.get("offset") ?? 0);
  const limit = Math.min(Number(query.get("limit") ?? PAGE_SIZE), PAGE_SIZE);
  return {
    items: items.slice(offset, offset + limit),
    pagination: { limit, offset, total: items.length },
  };
}

function insertVariants(site, collection, { items }) {
  const added = items.flatMap(({ id, cmsLocaleIds = [], fieldData }) => {
    const variants = found(collection.items, id);
    if (!fieldData?.name || !fieldData.slug) throw invalid("an item needs a name and a slug");
    assertFieldData(collection, fieldData);
    return cmsLocaleIds.map((cmsLocaleId) => {
      localeOf(site, cmsLocaleId);
      if (variants.has(cmsLocaleId)) {
        throw new HttpError(409, "conflict", "The item already has a variant in this locale");
      }
      const variant = newVariant(fieldData);
      variants.set(cmsLocaleId, variant);
      return itemJson(id, cmsLocaleId, variant);
    });
  });
  return { items: added };
}

function publishItems(site, collection, { items, itemIds = [] }) {
  const publishedItemIds = [];
  const errors = [];
  for (const { id, cmsLocaleIds } of items ?? itemIds.map((id) => ({ id }))) {
    for (const cmsLocaleId of cmsLocaleIds ?? [localeOf(site)]) {
      const variant = collection.items.get(id)?.get(cmsLocaleId);
      if (!variant) {
        errors.push(`Staging item ID ${id} not found.`);
        continue;
      }
      variant.isDraft = false;
      variant.lastPublished = new Date().toISOString();
      publishedItemIds.push(id);
    }
  }
  return { publishedItemIds, errors };
}

async function handleItemCall(req, res, site, collection, id, query) {
  if (!id && req.method === "GET") return send(res, 200, listItems(site, collection, query));
  if (id === "insert" && req.method === "POST") {
    return send(res, 202, insertVariants(site, collection, await readJson(req)));
  }
  if (id === "publish" && req.method === "POST") {
    return send(res, 202, publishItems(site, collection, await readJson(req)));
  }
  const variants = found(collection.items, id);
  if (req.method === "GET") {
    const cmsLocaleId = localeOf(site, query.get("cmsLocaleId") ?? undefined);
    return send(res, 200, itemJson(id, cmsLocaleId, found(variants, cmsLocaleId)));
  }
  if (req.method !== "PATCH") throw notFound();
  const { cmsLocaleId: wanted, fieldData = {}, isDraft } = await readJson(req);
  const cmsLocaleId = localeOf(site, wanted);
  const variant = found(variants, cmsLocaleId);
  assertFieldData(collection, fieldData);
  changed(variant, fieldData);
  if (isDraft !== undefined) variant.isDraft = isDraft;
  return send(res, 200, itemJson(id, cmsLocaleId, variant));
}

async function handleService(req, res) {
  const { pathname, searchParams } = new URL(req.url, "http://localhost");
  const [, version, root, id, kind, itemId, ...rest] = pathname.split("/").map(decodeURIComponent);
  if (version !== "v2" || rest.length > 0) throw notFound();
  const site = authorize(req);
  if (root === "sites" && !itemId && req.method === "GET") {
    return send(res, 200, handleSiteCall(site, id, kind));
  }
  if (root !== "collections" || !id) throw notFound();
  const collection = found(site.collections, id);
  if (kind === "items") return handleItemCall(req, res, site, collection, itemId, searchParams);
  if (kind || req.method !== "GET") throw notFound();
  const { displayName, slug, fields } = collection;
  return send(res, 200, { id, displayName, slug, fields });
}

// ---- The test controls --------------------------------------------------------------------------

function siteForTest(site) {
  const tags = new Map(site.locales.map(({ cmsLocaleId, tag }) => [cmsLocaleId, tag]));
  const items = [...site.collections.values()].flatMap((collection) =>
    [...collection.items].map(([id, variants]) => [
      id,
      Object.fromEntries([...variants].map(([localeId, variant]) => [tags.get(localeId), variant])),
    ]),
  );
  return { items: Object.fromEntries(items) };
}

async function handleControl(req, res) {
  const { pathname } = new URL(req.url, "http://localhost");
  if (pathname === "/health") return send(res, 200, { ok: true });
  const [, root, name, kind, id] = pathname.split("/").map(decodeURIComponent);

  if (root === "tokens" && !kind && req.method === "PUT") {
    const site = await readJson(req);
    loadSite(site);
    tokens.set(name, { siteId: site.siteId, mode: "normal", times: 0, after: 0 });
    return send(res, 204);
  }
  if (root === "tokens" && kind === "mode" && req.method === "PUT") {
    const { mode, times = 1, after = 0 } = await readJson(req);
    if (!MODES.has(mode)) throw invalid("mode");
    Object.assign(found(tokens, name), { mode, times, after });
    return send(res, 204);
  }
  if (root !== "sites") throw notFound();
  const site = found(sites, name);
  if (!kind && req.method === "GET") return send(res, 200, siteForTest(site));
  const collection = [...site.collections.values()].find(({ items }) => items.has(id));
  if (kind !== "items" || !collection) throw notFound();
  if (req.method === "DELETE") {
    collection.items.delete(id);
    return send(res, 204);
  }
  if (req.method !== "PATCH") throw notFound();
  const { locale: tag, fieldData } = await readJson(req);
  assertFieldData(collection, fieldData);
  const { cmsLocaleId } = site.locales.find((locale) => locale.tag === tag);
  const variants = collection.items.get(id);
  if (variants.has(cmsLocaleId)) {
    changed(variants.get(cmsLocaleId), fieldData);
  } else {
    variants.set(cmsLocaleId, newVariant(fieldData));
  }
  return send(res, 204);
}

function guard(handler) {
  return (req, res) => {
    handler(req, res).catch((error) => {
      if (error.status === 404) {
        console.error(`webflow-mock: no answer for ${req.method} ${req.url}`);
      } else if (!(error instanceof HttpError)) {
        console.error("webflow-mock:", error);
      }
      if (res.headersSent) return res.end();
      return error instanceof HttpError
        ? send(res, error.status, error.body, error.headers)
        : send(res, 500, { code: "internal_error", message: "Server error" });
    });
  };
}

for (const [name, handler, port] of [
  ["Webflow", handleService, API_PORT],
  ["controls", handleControl, CONTROL_PORT],
]) {
  createServer(guard(handler)).listen(port, "0.0.0.0", () =>
    console.log(`webflow-mock: ${name} on port ${port}`),
  );
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => process.exit(0));
}
