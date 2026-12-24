// Stands in for Storyblok with the calls that apps/hyperlocalise-web/src/lib/storyblok and go-svc make
// to its Management API (https://www.storyblok.com/docs/api/management). It is written from that
// documentation, and has not been compared with a real space.
//
// - docker/mock-gateway-e2e answers at https://mapi.storyblok.com (Europe) and
//   https://api-us.storyblok.com (United States), and passes each call on to port 4231.
// - A personal access token reaches the one space it was loaded with, on the host of its region, so
//   tests never see each other's. Anything else gets 401. The token comes without "Bearer".
// - A story is its translatable text in the flat form of `export.json` version 2: a key for each field,
//   such as `<uid>:<block>:<field>`, or for each piece of text in a rich text field. A language that
//   lacks a text answers with the first language's.
// - `import.json` writes the first language, unless it has both `lang_code` and `import_lang=true`. It
//   passes over a key that the story does not have.
// - Every folder in a story's address is a folder of the space.
// - Tests use the control API on plain HTTP port 4230:
//     PUT    /tokens/{token}         load a space: { spaceId, name, region: "eu" | "us", canExport,
//                                    languages: [{ code, name }], stories: [{ id, fullSlug,
//                                    texts: { default: {}, <code>: {} } }] }
//     PUT    /tokens/{token}/mode    { "mode": "normal" | "expired" | "busy" | "failing", "times": 2,
//                                    "after": 1 }
//     GET    /spaces/{space}         { stories: { <id>: { fullSlug, updatedAt, texts } } } as they are now
//     PATCH  /spaces/{space}/stories/{id}    { fullSlug, language, texts } saved by an editor
//     DELETE /spaces/{space}/stories/{id}
//   "expired": every call answers 401. "busy": the next `times` calls answer 429. "failing": after
//   `after` more writes, the next `times` writes answer 500. Both are normal again after that.
// - Any other call gets 404 and a log line.
import { createServer } from "node:http";

const API_PORT = 4231;
const CONTROL_PORT = 4230;
const HOSTS = { eu: "mapi.storyblok.com", us: "api-us.storyblok.com" };
const MODES = new Set(["normal", "expired", "busy", "failing"]);
const DEFAULT_LANGUAGE = "default";

/** token -> { spaceId, mode, times, after } */
const tokens = new Map();
/** Space id -> { id, name, region, canExport, languages, stories }. Stories are by id. */
const spaces = new Map();

/** An answer other than 200, thrown from anywhere in a handler. */
class HttpError extends Error {
  constructor(status, message, headers = {}) {
    super(message);
    this.status = status;
    this.headers = headers;
  }
}

const notFound = () => new HttpError(404, "This record could not be found");
const invalid = (message) => new HttpError(422, message);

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

// ---- A space ------------------------------------------------------------------------------------

/** Saves texts of a story in one language. Keys that the story does not have are passed over. */
function saveTexts(story, language, texts) {
  const known = Object.entries(texts).filter(([key]) => key in story.texts[DEFAULT_LANGUAGE]);
  story.texts[language] = { ...story.texts[language], ...Object.fromEntries(known) };
  story.updatedAt = new Date().toISOString();
}

function folders(space) {
  const slugs = new Set();
  for (const { fullSlug } of space.stories.values()) {
    const parts = fullSlug.split("/").slice(0, -1);
    parts.forEach((_, index) => slugs.add(parts.slice(0, index + 1).join("/")));
  }
  return [...slugs].map((fullSlug, index) =>
    storyJson(`${space.id}${index}`, { fullSlug, updatedAt: null }, true),
  );
}

function storyJson(id, { fullSlug, updatedAt }, isFolder = false) {
  const slug = fullSlug.split("/").at(-1);
  return {
    id: Number(id),
    name: slug,
    slug,
    full_slug: fullSlug,
    is_folder: isFolder,
    updated_at: updatedAt,
  };
}

// ---- What the app calls -------------------------------------------------------------------------

/** The space that the call's token reaches. */
function authorize(req) {
  const access = tokens.get(req.headers.authorization);
  const space = spaces.get(access?.spaceId);
  if (!space || access.mode === "expired" || req.headers.host !== HOSTS[space.region]) {
    throw new HttpError(401, "Unauthorized");
  }
  if (access.mode === "busy") {
    spend(access);
    throw new HttpError(429, "Too Many Requests", { "retry-after": "1" });
  }
  if (access.mode === "failing" && req.method !== "GET") {
    if (access.after > 0) {
      access.after -= 1;
    } else {
      spend(access);
      throw new HttpError(500, "Internal Server Error");
    }
  }
  return space;
}

function spend(access) {
  access.times -= 1;
  if (access.times <= 0) access.mode = "normal";
}

function listStories(space, query) {
  const stories =
    query.get("folder_only") === "true"
      ? folders(space)
      : [...space.stories].map(([id, story]) => storyJson(id, story));
  const matching = stories
    .filter((story) => story.full_slug.startsWith(query.get("starts_with") ?? ""))
    .sort((left, right) => (left.updated_at ?? "").localeCompare(right.updated_at ?? ""));
  const perPage = Number(query.get("per_page") ?? 25);
  const start = (Number(query.get("page") ?? 1) - 1) * perPage;
  return [
    { stories: matching.slice(start, start + perPage) },
    { total: String(matching.length), "per-page": String(perPage) },
  ];
}

/** The language that an export or an import is for. `flag` is the parameter that turns it on. */
function languageOf(space, query, flag) {
  const code = query.get("lang_code");
  if (!code || query.get(flag) !== "true") return DEFAULT_LANGUAGE;
  if (!space.languages.some((language) => language.code === code)) {
    throw invalid(`The language ${code} does not exist`);
  }
  return code;
}

function exportStory(id, story, language) {
  return {
    ...story.texts[DEFAULT_LANGUAGE],
    ...story.texts[language],
    page: id,
    language,
    url: story.fullSlug,
    text_nodes: 0,
  };
}

async function handleStoryCall(req, res, space, id, action, query) {
  const story = found(space.stories, id);
  if (query.get("version") !== "2") throw invalid("This stand-in knows version 2 only");
  if (!space.canExport) throw new HttpError(403, "Forbidden");
  if (action === "export.json" && req.method === "GET") {
    return send(res, 200, exportStory(id, story, languageOf(space, query, "export_lang")));
  }
  if (action !== "import.json" || req.method !== "PUT") throw notFound();
  const language = languageOf(space, query, "import_lang");
  const { data } = await readJson(req);
  if (typeof data !== "string") throw invalid("data has to be text");
  saveTexts(story, language, JSON.parse(data));
  return send(res, 200, { story: storyJson(id, story) });
}

async function handleService(req, res) {
  const { pathname, searchParams } = new URL(req.url, "http://localhost");
  const [, version, root, id, kind, storyId, action, ...rest] = pathname
    .split("/")
    .map(decodeURIComponent);
  if (version !== "v1" || root !== "spaces" || rest.length > 0) throw notFound();
  const space = authorize(req);
  const summary = { id: Number(space.id), name: space.name, region: space.region };
  if (!id) return send(res, 200, { spaces: [summary] });
  if (id !== space.id) throw notFound();
  if (!kind) {
    return send(res, 200, { space: { ...summary, options: { languages: space.languages } } });
  }
  if (kind !== "stories") throw notFound();
  if (storyId) return handleStoryCall(req, res, space, storyId, action, searchParams);
  const [body, headers] = listStories(space, searchParams);
  return send(res, 200, body, headers);
}

// ---- The test controls --------------------------------------------------------------------------

async function handleControl(req, res) {
  const { pathname } = new URL(req.url, "http://localhost");
  if (pathname === "/health") return send(res, 200, { ok: true });
  const [, root, name, kind, id] = pathname.split("/").map(decodeURIComponent);

  if (root === "tokens" && !kind && req.method === "PUT") {
    const { spaceId, stories, ...space } = await readJson(req);
    const updatedAt = new Date().toISOString();
    spaces.set(spaceId, {
      ...space,
      id: spaceId,
      stories: new Map(stories.map((story) => [story.id, { ...story, updatedAt }])),
    });
    tokens.set(name, { spaceId, mode: "normal", times: 0, after: 0 });
    return send(res, 204);
  }
  if (root === "tokens" && kind === "mode" && req.method === "PUT") {
    const { mode, times = 1, after = 0 } = await readJson(req);
    if (!MODES.has(mode)) throw invalid("mode");
    Object.assign(found(tokens, name), { mode, times, after });
    return send(res, 204);
  }
  if (root !== "spaces") throw notFound();
  const space = found(spaces, name);
  if (!kind && req.method === "GET") {
    return send(res, 200, { stories: Object.fromEntries(space.stories) });
  }
  if (kind !== "stories") throw notFound();
  const story = found(space.stories, id);
  if (req.method === "DELETE") {
    space.stories.delete(id);
    return send(res, 204);
  }
  if (req.method !== "PATCH") throw notFound();
  const { fullSlug = story.fullSlug, language = DEFAULT_LANGUAGE, texts } = await readJson(req);
  story.fullSlug = fullSlug;
  saveTexts(story, language, texts ?? {});
  return send(res, 204);
}

function guard(handler) {
  return (req, res) => {
    handler(req, res).catch((error) => {
      if (error.status === 404) {
        console.error(`storyblok-mock: no answer for ${req.method} ${req.url}`);
      } else if (!(error instanceof HttpError)) {
        console.error("storyblok-mock:", error);
      }
      if (res.headersSent) return res.end();
      return error instanceof HttpError
        ? send(res, error.status, { error: error.message }, error.headers)
        : send(res, 500, { error: "Internal Server Error" });
    });
  };
}

for (const [name, handler, port] of [
  ["Storyblok", handleService, API_PORT],
  ["controls", handleControl, CONTROL_PORT],
]) {
  createServer(guard(handler)).listen(port, "0.0.0.0", () =>
    console.log(`storyblok-mock: ${name} on port ${port}`),
  );
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => process.exit(0));
}
