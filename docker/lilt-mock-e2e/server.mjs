// Stands in for LILT (https://support.lilt.com/developers/introduction), with the calls that
// `hl sync push` and `hl sync pull` make: projects with their documents, XLIFF 1.2 uploads and
// downloads, and changes to one segment.
//
// - docker/mock-gateway-e2e answers at the real https://api.lilt.com and passes each call on to
//   port 4391.
// - Tests use the control API on plain HTTP port 4390. `id` is the project's ID in LILT, a number:
//     PUT    /projects/{id}               load { apiToken, source, target }: an empty project for
//                                         one language pair, such as "en-US" and "fr-FR"
//     PUT    /projects/{id}/translations  { key: text }: people translate and confirm strings of the
//                                         newest document that has them
//     GET    /projects/{id}               { documents: [{ name, strings: [{ key, source, target,
//                                         confirmed }] }] }
//     DELETE /projects/{id}               forget the project
// - As LILT documents it: the API key is the user name and the password of HTTP Basic auth. A new
//   document is still being imported the first time that somebody looks, and can't be downloaded
//   until then. The state of a target decides if LILT keeps it. A string of several sentences is
//   several segments. Changing a segment confirms it.
// - It is written from the documentation, which doesn't say that a downloaded XLIFF file keeps the
//   IDs of its trans-units and the targets that nobody confirmed. The mock keeps both.
// - A call that is not listed here gets 404 and is logged.
import { createServer } from "node:http";

const API_PORT = 4391;
const CONTROL_PORT = 4390;

/** id -> { id, apiToken, source, target, documents } */
const projects = new Map();
let lastId = 1000;

/** States whose target LILT drops, and keeps as confirmed. Others are kept without a status. */
const DROPPED_STATES = new Set(["new", "needs-translation", "needs-l10n"]);
const CONFIRMED_STATES = new Set(["translated", "final", "signed-off"]);

function send(res, status, body, type = "application/json") {
  res.writeHead(status, { "content-type": type });
  if (body === undefined) return res.end();
  return res.end(type === "application/json" ? JSON.stringify(body) : body);
}

async function readText(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

const ENTITIES = { lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" };

const unescapeXml = (text) =>
  text.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (match, hex, decimal, name) => {
    if (name) return ENTITIES[name] ?? match;
    return String.fromCodePoint(hex ? Number.parseInt(hex, 16) : Number(decimal));
  });

const escapeXml = (text) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

/** Splits after each sentence. The space goes with the sentence before it. */
const sentences = (text) => text.split(/(?<=[.!?]\s+)/);

function importUnits(xliff) {
  const units = [];
  for (const [, attributes, content] of xliff.matchAll(/<trans-unit ([^>]*)>([\s\S]*?)<\/trans-unit>/g)) {
    const key = unescapeXml(attributes.match(/\bid="([^"]*)"/)[1]);
    const source = unescapeXml(content.match(/<source>([\s\S]*?)<\/source>/)[1]);
    const [, targetAttributes = "", rawTarget = ""] =
      content.match(/<target([^>]*)>([\s\S]*?)<\/target>/) ?? [];
    const state = targetAttributes.match(/\bstate="([^"]*)"/)?.[1];
    let target = unescapeXml(rawTarget);
    if (DROPPED_STATES.has(state) || (!state && target === source)) target = "";

    const sources = sentences(source);
    const targets = sentences(target);
    // LILT works with segments. The mock puts all of a target that doesn't line up in the first one.
    const aligned = targets.length === sources.length ? targets : [target];
    units.push({
      key,
      segments: sources.map((text, index) => ({
        id: ++lastId,
        source: text,
        target: aligned[index] ?? "",
        confirmed: CONFIRMED_STATES.has(state),
      })),
    });
  }
  return units;
}

function exportUnits(project, document, withIds) {
  const label = ({ id }) => (withIds ? ` lilt:segmentId="${id}"` : "");
  const units = document.units.map(({ key, segments }) => {
    const source = escapeXml(segments.map((segment) => segment.source).join(""));
    const target =
      segments.length === 1
        ? `<target${label(segments[0])}>${escapeXml(segments[0].target)}</target>`
        : `<target>${segments
            .map(
              (segment, index) =>
                `<mrk mtype="seg" mid="${index}"${label(segment)}>${escapeXml(segment.target)}</mrk>`,
            )
            .join("")}</target>`;
    return `<trans-unit id="${escapeXml(key)}"><source>${source}</source>${target}</trans-unit>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<xliff version="1.2" xmlns="urn:oasis:names:tc:xliff:document:1.2" xmlns:lilt="lilt:xliff-extensions">
<file original="${escapeXml(document.name)}" datatype="plaintext" source-language="${project.source}" target-language="${project.target}">
<body>
${units.join("\n")}
</body>
</file>
</xliff>
`;
}

const documentResource = (project, { id, name, importing }) => ({
  id,
  project_id: project.id,
  name,
  import_in_progress: importing,
  import_succeeded: !importing,
  import_error_message: "",
  export_in_progress: false,
  is_pretranslating: false,
});

function projectResource(project) {
  const resource = {
    id: project.id,
    srclang: project.source.split("-")[0],
    trglang: project.target.split("-")[0],
    src_language_tag: project.source,
    trg_language_tag: project.target,
    document: project.documents.map((document) => documentResource(project, document)),
  };
  // The import is done once somebody has seen it going on.
  for (const document of project.documents) document.importing = false;
  return resource;
}

async function handleApi(req, res) {
  const { pathname, searchParams } = new URL(req.url, "http://lilt-mock");
  const [scheme, credentials = ""] = (req.headers.authorization ?? "").split(" ");
  const [user, password] = Buffer.from(credentials, "base64").toString("utf8").split(":");
  const own = [...projects.values()].filter(({ apiToken }) => apiToken === user);
  if (scheme !== "Basic" || user !== password || own.length === 0) {
    return send(res, 401, "Unauthorized", "text/plain");
  }
  const findDocument = (id) => {
    for (const project of own) {
      const document = project.documents.find((item) => String(item.id) === id);
      if (document) return { project, document };
    }
    return undefined;
  };

  switch (`${req.method} ${pathname}`) {
    case "GET /v2/projects": {
      const ids = searchParams.get("id")?.split(",");
      return send(
        res,
        200,
        own.filter(({ id }) => !ids || ids.includes(String(id))).map(projectResource),
      );
    }
    case "POST /v2/documents/files": {
      const { name, project_id: projectId, auto_accept: autoAccept } = JSON.parse(
        req.headers["lilt-api"] ?? "{}",
      );
      const project = own.find(({ id }) => id === projectId);
      if (!name || !project) return send(res, 400, { message: "Invalid name or project_id" });
      const units = importUnits(await readText(req));
      if (autoAccept) {
        for (const segment of units.flatMap((unit) => unit.segments)) {
          segment.confirmed ||= segment.target !== "";
        }
      }
      const document = { id: ++lastId, name, importing: true, units };
      project.documents.push(document);
      return send(res, 200, documentResource(project, document));
    }
    case "GET /v2/documents/files": {
      const found = findDocument(searchParams.get("id"));
      if (!found) return send(res, 404, { message: "Document not found" });
      if (found.document.importing) return send(res, 502, { message: "Still importing" });
      if (searchParams.get("is_xliff") === "false") break;
      const withIds = searchParams.get("include_segment_ids") === "true";
      const xliff = exportUnits(found.project, found.document, withIds);
      return send(res, 200, xliff, "application/octet-stream");
    }
    case "PUT /v2/segments": {
      const { id, target } = JSON.parse(await readText(req));
      if (!target?.trim()) return send(res, 400, { message: "target must not be blank" });
      const segment = own
        .flatMap(({ documents }) => documents)
        .flatMap(({ units }) => units)
        .flatMap(({ segments }) => segments)
        .find((item) => item.id === id);
      if (!segment) return send(res, 404, { message: "Segment not found" });
      Object.assign(segment, { target, confirmed: true });
      return send(res, 200, { id, target, is_confirmed: true });
    }
  }
  console.error(`lilt-mock: no answer for ${req.method} ${req.url}`);
  return send(res, 404, { message: "not_found" });
}

function translate(project, texts) {
  for (const [key, text] of Object.entries(texts)) {
    const unit = project.documents.flatMap(({ units }) => units).findLast((item) => item.key === key);
    if (!unit) return false;
    const targets = sentences(text);
    unit.segments.forEach((segment, index) => {
      const last = index === unit.segments.length - 1;
      segment.target = (last ? targets.slice(index).join("") : targets[index]) ?? "";
      segment.confirmed = true;
    });
  }
  return true;
}

async function handleControl(req, res) {
  const { pathname } = new URL(req.url, "http://localhost");
  if (req.method === "GET" && pathname === "/health") return send(res, 200, { ok: true });

  const [collection, id, action] = pathname.split("/").slice(1);
  if (collection !== "projects" || !id) return send(res, 404, { error: "not_found" });
  if (req.method === "PUT" && !action) {
    const { apiToken, source, target } = JSON.parse(await readText(req));
    if (!apiToken || !source || !target) return send(res, 400, { error: "invalid_project" });
    projects.set(id, { id: Number(id), apiToken, source, target, documents: [] });
    return send(res, 204);
  }
  const project = projects.get(id);
  if (!project) return send(res, 404, { error: "unknown_project" });
  if (req.method === "PUT" && action === "translations") {
    const known = translate(project, JSON.parse(await readText(req)));
    return known ? send(res, 204) : send(res, 404, { error: "unknown_key" });
  }
  if (req.method === "GET" && !action) {
    const join = (segments, field) => segments.map((segment) => segment[field]).join("");
    return send(res, 200, {
      documents: project.documents.map(({ name, units }) => ({
        name,
        strings: units.map(({ key, segments }) => ({
          key,
          source: join(segments, "source"),
          target: join(segments, "target"),
          confirmed: segments.every(({ confirmed }) => confirmed),
        })),
      })),
    });
  }
  if (req.method === "DELETE" && !action) {
    projects.delete(id);
    return send(res, 204);
  }
  return send(res, 405, { error: "method_not_allowed" });
}

function guard(handler) {
  return (req, res) => {
    handler(req, res).catch((error) => {
      console.error("lilt-mock:", error);
      if (!res.headersSent) send(res, 400, { message: "bad_request" });
    });
  };
}

createServer(guard(handleApi)).listen(API_PORT, () =>
  console.log(`lilt-mock: API on port ${API_PORT}`),
);

createServer(guard(handleControl)).listen(CONTROL_PORT, () =>
  console.log(`lilt-mock: controls on http://localhost:${CONTROL_PORT}`),
);
