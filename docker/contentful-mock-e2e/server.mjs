// Stands in for Contentful with the calls in apps/hyperlocalise-web/src/lib/contentful: the Content
// Management API (https://www.contentful.com/developers/docs/references/content-management-api/), the
// upload API, the host of asset files, and webhooks.
//
// - docker/mock-gateway-e2e answers at https://api.contentful.com, https://upload.contentful.com and
//   https://images.ctfassets.net, and passes each call on to port 4171.
// - A management token reaches the one space it was loaded with, so tests never see each other's. An
//   unknown token gets 401.
// - As on Contentful, an update needs the entry's current version (409 without it), replaces the whole
//   entry, so what it leaves out is gone, and is refused with 422 when it names a locale or a field
//   that the space does not have. Publishing is done by a person: the app cannot.
// - A list of entries has those of one content type, published or not, in the order they were loaded.
// - A webhook gets a publish event when all its filters match. Without any filter it gets those of the
//   `master` environment only. The event has the entry's revision, and no version. Contentful sends it
//   to the address the app registered; here the path of that address goes to APP_URL.
// - Tests use the control API on plain HTTP port 4170:
//     PUT    /tokens/{token}         load a space: { spaceId, environmentId, locales: [{ code, name,
//                                    default }], contentTypes: [{ id, name, displayField, fields }],
//                                    entries: [{ id, contentType, fields, metadata }], assets: [{ id, title, files:
//                                    { <locale>: { fileName, contentType, base64 } } }] }
//     PUT    /tokens/{token}/mode    { "mode": "normal" | "expired" | "busy", "times": 2 }
//     GET    /spaces/{space}         { entries, assets, webhooks } as they are now. An asset's file has
//                                    its `base64`, and a webhook no secret, as on Contentful
//     PATCH  /spaces/{space}/entries/{id}            { fields } saved by an editor
//     POST   /spaces/{space}/entries/{id}/publish    { environmentId } by an editor. The environment is
//                                    the space's own when left out. Answers with what the app said to
//                                    each webhook: { deliveries: [{ url, status, body }] }
//     POST   /spaces/{space}/redeliver    sends the last event again, as after an answer that was lost
//     DELETE /spaces/{space}/entries/{id}
//   "expired": every call answers 401. "busy": the next `times` calls answer 429, then it is normal.
// - Any other call gets 404 and a log line.
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";

const API_PORT = 4171;
const CONTROL_PORT = 4170;
/** Where this container finds the app. The app registers the address people use. */
const APP_URL = process.env.APP_URL ?? "http://localhost:3000";
const FILE_HOST = "images.ctfassets.net";
const JSON_TYPE = "application/vnd.contentful.management.v1+json";
const DEFAULT_ENVIRONMENT = "master";
const PUBLISH_TOPIC = "Entry.publish";
const MODES = new Set(["normal", "expired", "busy"]);

/** token -> { spaceId, mode, busyTimes } */
const tokens = new Map();
/** Space id -> the space. Entries, assets and webhooks are kept by their ids. */
const spaces = new Map();

/** An answer other than 200, thrown from anywhere in a handler. */
class HttpError extends Error {
  constructor(status, id, message, headers = {}) {
    super(message);
    this.status = status;
    this.headers = headers;
    this.body = { sys: { type: "Error", id }, message };
  }
}

const notFound = () => new HttpError(404, "NotFound", "The resource could not be found.");

function send(res, status, body, headers = {}) {
  if (body === undefined) {
    res.writeHead(status, headers);
    return res.end();
  }
  const bytes = Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body));
  res.writeHead(status, { "content-type": JSON_TYPE, ...headers });
  return res.end(bytes);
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

const link = (linkType, id) => ({ sys: { type: "Link", linkType, id } });
/** One page of a list, as `skip` and `limit` ask for it. */
function list(items, query = new URLSearchParams()) {
  const skip = Number(query.get("skip") ?? 0);
  const limit = Number(query.get("limit") ?? 100);
  const page = items.slice(skip, skip + limit);
  return { sys: { type: "Array" }, total: items.length, skip, limit, items: page };
}

function found(map, id) {
  const value = map.get(id);
  if (!value) throw notFound();
  return value;
}

// ---- A space ------------------------------------------------------------------------------------

function newSys(space, type, id) {
  const now = new Date().toISOString();
  return {
    type,
    id,
    version: 1,
    space: link("Space", space.id),
    environment: link("Environment", space.environmentId),
    createdAt: now,
    updatedAt: now,
  };
}

function loadSpace({ spaceId, environmentId, locales, contentTypes, entries = [], assets = [] }) {
  const space = {
    id: spaceId,
    environmentId: environmentId ?? DEFAULT_ENVIRONMENT,
    locales,
    contentTypes: new Map(contentTypes.map((type) => [type.id, type])),
    entries: new Map(),
    assets: new Map(),
    uploads: new Map(),
    webhooks: new Map(),
    lastEvent: null,
  };
  for (const { id, contentType, fields, metadata } of entries) {
    const sys = { ...newSys(space, "Entry", id), contentType: link("ContentType", contentType) };
    space.entries.set(id, { sys, fields, metadata: metadata ?? { tags: [], concepts: [] } });
  }
  for (const { id, title, files } of assets) {
    const file = Object.fromEntries(
      Object.entries(files).map(([locale, { fileName, contentType, base64 }]) => [
        locale,
        storedFile(space, id, { fileName, contentType }, Buffer.from(base64, "base64")),
      ]),
    );
    space.assets.set(id, {
      sys: newSys(space, "Asset", id),
      fields: { title, file },
      metadata: { tags: [], concepts: [] },
    });
  }
  spaces.set(spaceId, space);
}

/** Path on FILE_HOST -> the bytes of an asset's file. */
const files = new Map();

function storedFile(space, assetId, { fileName, contentType }, bytes) {
  const path = `/${space.id}/${assetId}/${randomUUID()}/${encodeURIComponent(fileName)}`;
  files.set(path, { contentType, bytes });
  return { url: `//${FILE_HOST}${path}`, details: { size: bytes.length }, fileName, contentType };
}

/** Refuses an update of `resource` that was not made from its current version. */
function assertVersion(req, resource) {
  if (Number(req.headers["x-contentful-version"]) !== resource.sys.version) {
    throw new HttpError(409, "VersionMismatch", "The resource was changed by someone else.");
  }
}

function assertLocales(space, fields) {
  const codes = new Set(space.locales.map(({ code }) => code));
  for (const [fieldId, values] of Object.entries(fields)) {
    const unknown = Object.keys(values).find((locale) => !codes.has(locale));
    if (unknown) {
      throw new HttpError(
        422,
        "InvalidEntry",
        `Validation error: "${fieldId}" has the locale "${unknown}", which the space does not have.`,
      );
    }
  }
}

function assertFields(space, entry, fields) {
  const type = space.contentTypes.get(entry.sys.contentType.sys.id);
  const known = new Map(type.fields.map((field) => [field.id, field]));
  const defaultLocale = space.locales.find((locale) => locale.default).code;
  for (const [fieldId, values] of Object.entries(fields)) {
    const field = known.get(fieldId);
    if (!field) {
      throw new HttpError(422, "UnknownField", `No field with id "${fieldId}" found.`);
    }
    if (!field.localized && Object.keys(values).some((locale) => locale !== defaultLocale)) {
      throw new HttpError(422, "InvalidEntry", `The field "${fieldId}" is not localized.`);
    }
  }
}

function changed(resource, fields, metadata) {
  resource.fields = fields;
  resource.metadata = metadata ?? { tags: [], concepts: [] };
  resource.sys = {
    ...resource.sys,
    version: resource.sys.version + 1,
    updatedAt: new Date().toISOString(),
  };
  return resource;
}

// ---- Webhooks -----------------------------------------------------------------------------------

function webhookJson({ sys, name, url, topics, filters, headers }) {
  return {
    sys,
    name,
    url,
    topics,
    filters,
    headers: headers.map(({ key, value, secret }) => (secret ? { key, secret } : { key, value })),
  };
}

/** Saves a webhook. A secret header without a value keeps the one it had. */
function savedWebhook(sys, body, earlier) {
  const headers = (body.headers ?? []).map((header) => {
    const value =
      header.value ?? earlier?.headers.find((candidate) => candidate.key === header.key)?.value;
    if (value === undefined) {
      throw new HttpError(422, "ValidationFailed", `The header "${header.key}" has no value.`);
    }
    return { ...header, value };
  });
  return {
    sys,
    name: body.name,
    url: body.url,
    topics: body.topics,
    filters: body.filters ?? [],
    headers,
  };
}

/** Whether an event passes a filter: { "equals" | "in": [{ doc: "sys.contentType.sys.id" }, value] }. */
function matches(filter, event) {
  const [[operator, operands]] = Object.entries(filter);
  const [{ doc }, wanted] = operands;
  const actual = doc.split(".").reduce((value, key) => value?.[key], event);
  if (operator === "equals") return actual === wanted;
  if (operator === "in") return wanted.includes(actual);
  throw new Error(`no answer for the webhook filter "${operator}"`);
}

function wants(webhook, event) {
  if (!webhook.topics.includes(PUBLISH_TOPIC)) return false;
  return webhook.filters.length === 0
    ? event.sys.environment.sys.id === DEFAULT_ENVIRONMENT
    : webhook.filters.every((filter) => matches(filter, event));
}

async function deliver(space, event) {
  space.lastEvent = event;
  const deliveries = [];
  for (const webhook of space.webhooks.values()) {
    if (!wants(webhook, event)) continue;
    const { pathname } = new URL(webhook.url);
    const response = await fetch(new URL(pathname, APP_URL), {
      method: "POST",
      headers: {
        "content-type": JSON_TYPE,
        "x-contentful-topic": `ContentManagement.${PUBLISH_TOPIC}`,
        "x-contentful-webhook-name": webhook.name,
        ...Object.fromEntries(webhook.headers.map(({ key, value }) => [key, value])),
      },
      body: JSON.stringify(event),
    });
    deliveries.push({
      url: webhook.url,
      status: response.status,
      body: await response.json().catch(() => null),
    });
  }
  return deliveries;
}

/** Publishes the version that an editor sees. In another environment, a copy of the entry. */
function publish(space, entry, environmentId = space.environmentId) {
  const revision = (entry.sys.revision ?? 0) + 1;
  if (environmentId === space.environmentId) {
    entry.sys = {
      ...entry.sys,
      version: entry.sys.version + 1,
      publishedVersion: entry.sys.version,
      publishedAt: new Date().toISOString(),
      revision,
    };
  }
  const { type, id, contentType, createdAt, updatedAt } = entry.sys;
  return {
    metadata: entry.metadata,
    sys: {
      type,
      id,
      space: link("Space", space.id),
      environment: link("Environment", environmentId),
      contentType,
      revision,
      createdAt,
      updatedAt,
    },
    fields: entry.fields,
  };
}

// ---- What the app calls -------------------------------------------------------------------------

/** The space that the call's token reaches. */
function authorize(req, spaceId) {
  const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? "")?.[1];
  const access = tokens.get(token);
  if (!access || access.mode === "expired") {
    throw new HttpError(401, "AccessTokenInvalid", "The access token you sent could not be found or is invalid.");
  }
  if (access.mode === "busy") {
    access.busyTimes -= 1;
    if (access.busyTimes <= 0) access.mode = "normal";
    throw new HttpError(429, "RateLimitExceeded", "You have exceeded the rate limit.", {
      "x-contentful-ratelimit-reset": "1",
    });
  }
  // Contentful does not say that a space exists which the token cannot reach.
  if (access.spaceId !== spaceId) throw notFound();
  return found(spaces, spaceId);
}

async function handleWebhookCall(req, res, space, id) {
  if (!id && req.method === "GET") {
    return send(res, 200, list([...space.webhooks.values()].map(webhookJson)));
  }
  if (!id && req.method === "POST") {
    const newId = randomUUID();
    const webhook = savedWebhook(
      { type: "WebhookDefinition", id: newId, version: 0 },
      await readJson(req),
    );
    space.webhooks.set(newId, webhook);
    return send(res, 201, webhookJson(webhook));
  }
  const webhook = found(space.webhooks, id);
  if (req.method === "GET") return send(res, 200, webhookJson(webhook));
  if (req.method === "PUT") {
    assertVersion(req, webhook);
    const next = savedWebhook(
      { ...webhook.sys, version: webhook.sys.version + 1 },
      await readJson(req),
      webhook,
    );
    space.webhooks.set(id, next);
    return send(res, 200, webhookJson(next));
  }
  if (req.method === "DELETE") {
    space.webhooks.delete(id);
    return send(res, 204);
  }
  throw notFound();
}

async function handleEntryCall(req, res, space, id) {
  const entry = found(space.entries, id);
  if (req.method === "GET") return send(res, 200, entry);
  if (req.method !== "PUT") throw notFound();
  assertVersion(req, entry);
  const { fields, metadata } = await readJson(req);
  assertLocales(space, fields);
  assertFields(space, entry, fields);
  return send(res, 200, changed(entry, fields, metadata));
}

async function handleAssetCall(req, res, space, id, action) {
  const asset = found(space.assets, id);
  if (!action && req.method === "GET") return send(res, 200, asset);
  if (req.method !== "PUT") throw notFound();
  assertVersion(req, asset);
  if (!action) {
    const { fields, metadata } = await readJson(req);
    assertLocales(space, fields);
    return send(res, 200, changed(asset, fields, metadata));
  }
  const locale = /^files\/([^/]+)\/process$/.exec(action)?.[1];
  const file = asset.fields.file?.[decodeURIComponent(locale ?? "")];
  if (!file?.uploadFrom) throw notFound();
  const bytes = found(space.uploads, file.uploadFrom.sys.id);
  changed(
    asset,
    {
      ...asset.fields,
      file: {
        ...asset.fields.file,
        [decodeURIComponent(locale)]: storedFile(space, id, file, bytes),
      },
    },
    asset.metadata,
  );
  return send(res, 204);
}

async function handleSpaceCall(req, res, space, path, query) {
  const [kind, encodedId, ...rest] = path;
  const id = decodeURIComponent(encodedId ?? "");
  if (!kind && req.method === "GET") {
    return send(res, 200, { sys: { type: "Environment", id: space.environmentId } });
  }
  if (kind === "locales" && !id && req.method === "GET") {
    return send(res, 200, list(space.locales, query));
  }
  if (kind === "content_types" && req.method === "GET") {
    const typeJson = ({ id: typeId, name, displayField, fields }) => ({
      sys: { type: "ContentType", id: typeId },
      name,
      displayField,
      fields,
    });
    if (id) return send(res, 200, typeJson(found(space.contentTypes, id)));
    return send(res, 200, list([...space.contentTypes.values()].map(typeJson), query));
  }
  if (kind === "entries" && !id && req.method === "GET" && query.has("content_type")) {
    const entries = [...space.entries.values()].filter(
      ({ sys }) => sys.contentType.sys.id === query.get("content_type"),
    );
    return send(res, 200, list(entries, query));
  }
  if (kind === "entries" && id && rest.length === 0) return handleEntryCall(req, res, space, id);
  if (kind === "assets" && id) return handleAssetCall(req, res, space, id, rest.join("/"));
  throw notFound();
}

async function handleService(req, res) {
  const { pathname, searchParams } = new URL(req.url, "http://localhost");
  if (req.headers.host?.split(":")[0] === FILE_HOST) {
    const { contentType, bytes } = found(files, pathname);
    return send(res, 200, bytes, { "content-type": contentType });
  }
  const [, root, spaceId, kind, id, ...rest] = pathname.split("/");
  if (root !== "spaces" || !spaceId) throw notFound();
  const space = authorize(req, decodeURIComponent(spaceId));
  if (kind === "uploads" && !id && req.method === "POST") {
    const uploadId = randomUUID();
    space.uploads.set(uploadId, await readBody(req));
    return send(res, 201, { sys: { type: "Upload", id: uploadId } });
  }
  if (kind === "webhook_definitions") return handleWebhookCall(req, res, space, id);
  if (kind === "environments" && decodeURIComponent(id ?? "") === space.environmentId) {
    return handleSpaceCall(req, res, space, rest, searchParams);
  }
  throw notFound();
}

// ---- The test controls --------------------------------------------------------------------------

/** An asset with the bytes of its files, which a test cannot download from FILE_HOST. */
function assetForTest({ sys, fields, metadata }) {
  const file = Object.fromEntries(
    Object.entries(fields.file).map(([locale, value]) => {
      const bytes = value.url && files.get(value.url.slice(`//${FILE_HOST}`.length))?.bytes;
      return [locale, { ...value, base64: bytes ? bytes.toString("base64") : null }];
    }),
  );
  return { sys, metadata, fields: { ...fields, file } };
}

async function handleControl(req, res) {
  const { pathname } = new URL(req.url, "http://localhost");
  if (pathname === "/health") return send(res, 200, { ok: true });
  const [, root, name, kind, id, action] = pathname.split("/").map(decodeURIComponent);

  if (root === "tokens" && !kind && req.method === "PUT") {
    const space = await readJson(req);
    loadSpace(space);
    tokens.set(name, { spaceId: space.spaceId, mode: "normal", busyTimes: 0 });
    return send(res, 204);
  }
  if (root === "tokens" && kind === "mode" && req.method === "PUT") {
    const { mode, times = 1 } = await readJson(req);
    if (!MODES.has(mode)) throw new HttpError(400, "BadRequest", "invalid mode");
    Object.assign(found(tokens, name), { mode, busyTimes: times });
    return send(res, 204);
  }
  if (root !== "spaces") throw notFound();
  const space = found(spaces, name);
  if (!kind && req.method === "GET") {
    return send(res, 200, {
      entries: Object.fromEntries(space.entries),
      assets: Object.fromEntries(
        [...space.assets].map(([assetId, asset]) => [assetId, assetForTest(asset)]),
      ),
      webhooks: [...space.webhooks.values()].map(webhookJson),
    });
  }
  if (kind === "redeliver" && req.method === "POST") {
    return send(res, 200, { deliveries: await deliver(space, space.lastEvent) });
  }
  if (kind === "entries") {
    const entry = found(space.entries, id);
    if (action === "publish" && req.method === "POST") {
      const { environmentId } = await readJson(req);
      const event = publish(space, entry, environmentId);
      return send(res, 200, { deliveries: await deliver(space, event) });
    }
    if (!action && req.method === "PATCH") {
      const { fields } = await readJson(req);
      assertLocales(space, fields);
      assertFields(space, entry, fields);
      const merged = { ...entry.fields };
      for (const [fieldId, values] of Object.entries(fields)) {
        merged[fieldId] = { ...merged[fieldId], ...values };
      }
      changed(entry, merged, entry.metadata);
      return send(res, 204);
    }
    if (!action && req.method === "DELETE") {
      space.entries.delete(id);
      return send(res, 204);
    }
  }
  throw notFound();
}

function guard(handler) {
  return (req, res) => {
    handler(req, res).catch((error) => {
      if (error.status === 404) {
        console.error(`contentful-mock: no answer for ${req.method} ${req.url}`);
      } else if (!(error instanceof HttpError)) {
        console.error("contentful-mock:", error);
      }
      if (res.headersSent) return res.end();
      return error instanceof HttpError
        ? send(res, error.status, error.body, error.headers)
        : send(res, 500, { sys: { type: "Error", id: "ServerError" }, message: "Server error" });
    });
  };
}

for (const [name, handler, port] of [
  ["Contentful", handleService, API_PORT],
  ["controls", handleControl, CONTROL_PORT],
]) {
  createServer(guard(handler)).listen(port, "0.0.0.0", () =>
    console.log(`contentful-mock: ${name} on port ${port}`),
  );
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => process.exit(0));
}
