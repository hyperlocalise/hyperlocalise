// Stands in for the Google Drive API v3 (https://developers.google.com/workspace/drive/api/reference/rest/v3)
// with the calls the app makes to browse a drive, import files and save translations:
//   GET   /drive/v3/drives               the shared drives
//   GET   /drive/v3/files                a folder's items, by parent, name, type and trash
//   POST  /drive/v3/files                make a folder
//   GET   /drive/v3/files/{id}           a file's details, or its content with alt=media
//   GET   /drive/v3/files/{id}/export    a Google Doc, Sheet or Slides deck as an Office file
//   POST  /upload/drive/v3/files         add a file, in one multipart request
//   PATCH /upload/drive/v3/files/{id}    replace a file's content, and move it with addParents
//
// It also answers for the Search Console of the same accounts: see search-console.mjs.
//
// - docker/mock-gateway-e2e answers at the real https://www.googleapis.com and passes each call on
//   to port 4241.
// - Tests use the control API on plain HTTP port 4240. An account is a person's Google account; `id`
//   is any name a test chooses. The WorkOS emulator makes the access token, so a test gives it here
//   after it connected the account:
//     PUT    /accounts/{id}                    { token, drives?, files? }, back to "normal"
//     PUT    /accounts/{id}/token              { token }, after the person connected again
//     PUT    /accounts/{id}/mode               { "mode": "normal" | "fail" | "revoked" }
//     GET    /accounts/{id}/files              every file with its path and whether it is in the trash
//     PUT    /accounts/{id}/files/{file}       add a file, or change the fields given
//     GET    /accounts/{id}/files/{file}/content
//     DELETE /accounts/{id}/files/{file}       deleted for good, or no longer shared with the person
//     PUT    /accounts/{id}/search-console     { sites }, the account's sites and what people searched
//     GET    /accounts/{id}/requests           every API request of the account, oldest first
//   "fail": every API call answers 503. "revoked": the person took the app's access away at Google,
//   so its token is refused.
// - A file is { id, name, mimeType, parents, content, size?, trashed?, driveId? }, `content` as
//   base64. A file without `parents` is in My Drive. `size` makes a file look larger than it is. A
//   Google Doc's content is the Office file it is exported as.
// - As in Google Drive, a change to a file in the trash is accepted and leaves it there, the items of
//   a trashed folder are in the trash too, and two items of a folder can have the same name.
// - A call or a search that is not listed here gets an error and is logged.
import { createHash, randomUUID } from "node:crypto";
import { createServer } from "node:http";

import { answerSearchConsole, isSearchConsolePath } from "./search-console.mjs";

const API_PORT = 4241;
const CONTROL_PORT = 4240;
const API_PREFIX = "/drive/v3";
const UPLOAD_PREFIX = "/upload/drive/v3";
const FOLDER = "application/vnd.google-apps.folder";
const GOOGLE_APP = "application/vnd.google-apps.";
const OFFICE = "application/vnd.openxmlformats-officedocument";
const EXPORTS = {
  [`${GOOGLE_APP}document`]: `${OFFICE}.wordprocessingml.document`,
  [`${GOOGLE_APP}spreadsheet`]: `${OFFICE}.spreadsheetml.sheet`,
  [`${GOOGLE_APP}presentation`]: `${OFFICE}.presentationml.presentation`,
};
const DEFAULT_FIELDS = ["kind", "id", "name", "mimeType"];
const MODES = new Set(["normal", "fail", "revoked"]);

/** id -> { id, token, rootId, drives, files: Map, sites, mode, requests } */
const accounts = new Map();

function send(res, status, body, contentType = "application/json") {
  res.writeHead(status, { "content-type": contentType });
  if (body === undefined) return res.end();
  return res.end(Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function driveError(res, code, reason, message) {
  send(res, code, { error: { code, message, errors: [{ domain: "global", reason, message }] } });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

async function readJson(req) {
  const body = await readBody(req);
  return body.length ? JSON.parse(body.toString("utf8")) : {};
}

// ---- Files --------------------------------------------------------------------------------------

/** Times that always grow, so that two changes in one millisecond differ. */
let lastChange = 0;

function changeTime() {
  lastChange = Math.max(Date.now(), lastChange + 1);
  return new Date(lastChange).toISOString();
}

function putFile(account, id, { content, ...fields }) {
  const existing = account.files.get(id);
  const file = {
    trashed: false,
    parents: [account.rootId],
    content: Buffer.alloc(0),
    ...existing,
    ...fields,
    ...(content === undefined ? {} : { content }),
    id,
    modifiedTime: changeTime(),
  };
  account.files.set(id, file);
  return file;
}

function isTrashed(account, file) {
  if (file.trashed) return true;
  const parent = account.files.get(file.parents[0]);
  return parent ? isTrashed(account, parent) : false;
}

function pathOf(account, file) {
  const parent = account.files.get(file.parents[0]);
  return parent ? `${pathOf(account, parent)}/${file.name}` : file.name;
}

function resource(account, file) {
  const isFolder = file.mimeType === FOLDER;
  const isGoogleApp = file.mimeType.startsWith(GOOGLE_APP);
  const exportType = EXPORTS[file.mimeType];
  return {
    kind: "drive#file",
    id: file.id,
    name: file.name,
    mimeType: file.mimeType,
    modifiedTime: file.modifiedTime,
    trashed: isTrashed(account, file),
    ...(file.parents.length ? { parents: file.parents } : {}),
    ...(file.driveId ? { driveId: file.driveId } : {}),
    ...(isFolder ? {} : { size: String(file.size ?? file.content.length) }),
    ...(isGoogleApp ? {} : { md5Checksum: createHash("md5").update(file.content).digest("hex") }),
    ...(exportType
      ? {
          exportLinks: {
            [exportType]: `https://www.googleapis.com${API_PREFIX}/files/${file.id}/export?mimeType=${encodeURIComponent(exportType)}`,
          },
        }
      : {}),
  };
}

/** Google returns only the fields that a call names. */
function pick(item, fields) {
  return Object.fromEntries(
    fields.filter((name) => name in item).map((name) => [name, item[name]]),
  );
}

/** The names in `a,b`, or in `list(a,b)` for a list. */
function requestedFields(query, list) {
  const fields = query.get("fields");
  if (!fields) return DEFAULT_FIELDS;
  const inList = list && new RegExp(`${list}\\(([^)]*)\\)`).exec(fields);
  return (inList ? inList[1] : fields).split(",").map((name) => name.trim());
}

const SEARCH_TERMS = [
  [/^'((?:[^'\\]|\\.)*)' in parents/, (value) => ({ parent: value })],
  [/^name\s*=\s*'((?:[^'\\]|\\.)*)'/, (value) => ({ name: value })],
  [/^mimeType\s*=\s*'((?:[^'\\]|\\.)*)'/, (value) => ({ mimeType: value })],
  [/^trashed\s*=\s*(true|false)/, (value) => ({ trashed: value === "true" })],
];

/** Reads a search such as `'id' in parents and trashed=false`, or undefined for one it does not know. */
function parseSearch(q) {
  const search = {};
  let rest = q.trim();
  while (rest) {
    const known = SEARCH_TERMS.find(([pattern]) => pattern.test(rest));
    if (!known) return undefined;
    const [term, value] = known[0].exec(rest);
    Object.assign(search, known[1](value.replace(/\\(.)/g, "$1")));
    rest = rest.slice(term.length);
    if (!rest) break;
    const and = /^\s+and\s+/.exec(rest);
    if (!and) return undefined;
    rest = rest.slice(and[0].length);
  }
  return search;
}

function listFiles(account, query, res) {
  const search = parseSearch(query.get("q") ?? "");
  if (!search) {
    console.error(`google-drive-mock: no answer for the search ${query.get("q")}`);
    return driveError(res, 400, "invalid", "Invalid Value");
  }
  const parent = search.parent === "root" ? account.rootId : search.parent;
  if (parent !== undefined && !account.files.has(parent)) {
    return driveError(res, 404, "notFound", "File not found: .");
  }
  const driveId = query.get("corpora") === "drive" ? query.get("driveId") : null;
  const found = [...account.files.values()].filter(
    (file) =>
      (parent === undefined || file.parents.includes(parent)) &&
      (search.name === undefined || file.name === search.name) &&
      (search.mimeType === undefined || file.mimeType === search.mimeType) &&
      (search.trashed === undefined || isTrashed(account, file) === search.trashed) &&
      (!driveId || file.driveId === driveId),
  );
  const start = Number(query.get("pageToken") ?? 0);
  const end = start + Number(query.get("pageSize") ?? 100);
  const fields = requestedFields(query, "files");
  return send(res, 200, {
    files: found.slice(start, end).map((file) => pick(resource(account, file), fields)),
    ...(end < found.length ? { nextPageToken: String(end) } : {}),
  });
}

/** The JSON part and the content part of a multipart/related upload. */
function parseUpload(body, contentType) {
  const boundary = /boundary="?([^";]+)"?/.exec(contentType ?? "")?.[1];
  if (!boundary) return undefined;
  const parts = [];
  const delimiter = Buffer.from(`--${boundary}`);
  let from = body.indexOf(delimiter);
  while (from !== -1) {
    const next = body.indexOf(delimiter, from + delimiter.length);
    if (next === -1) break;
    const part = body.subarray(from + delimiter.length + 2, next - 2);
    const headersEnd = part.indexOf("\r\n\r\n");
    parts.push({
      type: /content-type:\s*([^\r\n]+)/i.exec(part.subarray(0, headersEnd).toString())?.[1],
      content: Buffer.from(part.subarray(headersEnd + 4)),
    });
    from = next;
  }
  if (parts.length !== 2) return undefined;
  return { metadata: JSON.parse(parts[0].content.toString("utf8")), ...parts[1] };
}

// ---- API ----------------------------------------------------------------------------------------

/** Saves an upload as a new file, or over `file`. */
async function upload(account, file, req, query, res) {
  const parsed = parseUpload(await readBody(req), req.headers["content-type"]);
  if (query.get("uploadType") !== "multipart" || !parsed) {
    return driveError(res, 400, "badRequest", "Malformed multipart body.");
  }
  const { metadata, content, type } = parsed;
  let parents = metadata.parents ?? file?.parents ?? [account.rootId];
  if (file && metadata.parents) {
    return driveError(
      res,
      403,
      "fieldNotWritable",
      "The parents field is not directly writable in update requests. Use the addParents and removeParents parameters instead.",
    );
  }
  if (query.get("addParents")) parents = [query.get("addParents")];
  parents = parents.map((id) => (id === "root" ? account.rootId : id));
  const parent = account.files.get(parents[0]);
  if (!parent) return driveError(res, 404, "notFound", `File not found: ${parents[0]}.`);
  const saved = putFile(account, file?.id ?? randomUUID(), {
    name: metadata.name ?? file?.name ?? "Untitled",
    mimeType: metadata.mimeType ?? file?.mimeType ?? type,
    parents,
    content,
    size: undefined,
    ...(parent.driveId ? { driveId: parent.driveId } : {}),
  });
  return send(res, 200, pick(resource(account, saved), requestedFields(query)));
}

async function handleApi(req, res) {
  const url = new URL(req.url, "http://google-drive-mock");
  const query = url.searchParams;
  const token = (req.headers.authorization ?? "").replace(/^Bearer /, "");
  const account = [...accounts.values()].find((item) => item.token === token);
  if (!token || !account || account.mode === "revoked") {
    return driveError(res, 401, "authError", "Invalid Credentials");
  }
  account.requests.push({
    method: req.method,
    path: url.pathname,
    query: Object.fromEntries(query),
  });
  if (account.mode === "fail") return driveError(res, 503, "backendError", "Backend Error");
  if (isSearchConsolePath(url.pathname)) {
    const body = req.method === "POST" ? await readJson(req) : undefined;
    const answer = answerSearchConsole(account.sites, req.method, url.pathname, body);
    if (answer) return send(res, 200, answer);
    return driveError(res, 403, "forbidden", "User does not have sufficient permission for site.");
  }

  const isUpload = url.pathname.startsWith(`${UPLOAD_PREFIX}/`);
  const [collection, rawId = "", action = ""] = url.pathname
    .slice((isUpload ? UPLOAD_PREFIX : API_PREFIX).length + 1)
    .split("/")
    .map(decodeURIComponent);
  const call = [isUpload && "upload", req.method, collection, rawId && ":id", action]
    .filter(Boolean)
    .join(" ");
  const id = rawId === "root" ? account.rootId : rawId;
  const file = account.files.get(id);
  if (rawId && !file) return driveError(res, 404, "notFound", `File not found: ${rawId}.`);

  switch (call) {
    case "GET drives":
      return send(res, 200, { drives: account.drives.map(({ id, name }) => ({ id, name })) });
    case "GET files":
      return listFiles(account, query, res);
    case "POST files": {
      const { name, mimeType, parents = [account.rootId] } = await readJson(req);
      const parent = account.files.get(parents[0] === "root" ? account.rootId : parents[0]);
      if (!parent) return driveError(res, 404, "notFound", `File not found: ${parents[0]}.`);
      const made = putFile(account, randomUUID(), {
        name,
        mimeType,
        parents: [parent.id],
        ...(parent.driveId ? { driveId: parent.driveId } : {}),
      });
      return send(res, 200, pick(resource(account, made), requestedFields(query)));
    }
    case "GET files :id":
      if (query.get("alt") !== "media") {
        return send(res, 200, pick(resource(account, file), requestedFields(query)));
      }
      if (file.mimeType.startsWith(GOOGLE_APP)) {
        return driveError(
          res,
          403,
          "fileNotDownloadable",
          "Only files with binary content can be downloaded. Use Export with Docs Editors files.",
        );
      }
      return send(res, 200, file.content, file.mimeType);
    case "GET files :id export": {
      const exportType = EXPORTS[file.mimeType];
      if (!exportType) {
        return driveError(
          res,
          403,
          "fileNotExportable",
          "Export only supports Docs Editors files.",
        );
      }
      if (query.get("mimeType") !== exportType) {
        return driveError(res, 400, "badRequest", "The requested conversion is not supported.");
      }
      return send(res, 200, file.content, exportType);
    }
    case "upload POST files":
      return upload(account, undefined, req, query, res);
    case "upload PATCH files :id":
      return upload(account, file, req, query, res);
    default:
      console.error(`google-drive-mock: no answer for ${req.method} ${req.url}`);
      return driveError(res, 404, "notFound", "Not Found");
  }
}

// ---- Control API --------------------------------------------------------------------------------

function addFile(account, { id, content, ...fields }) {
  const parents = fields.parents?.map((parent) => (parent === "root" ? account.rootId : parent));
  return putFile(account, id, {
    ...fields,
    ...(parents ? { parents } : {}),
    ...(content === undefined ? {} : { content: Buffer.from(content, "base64") }),
  });
}

function loadAccount(id, { token, drives = [], files = [] }) {
  const account = {
    id,
    token,
    // As in Google Drive, My Drive has an id of its own, and `root` is another name for it.
    rootId: `root-${randomUUID()}`,
    drives,
    files: new Map(),
    sites: [],
    mode: "normal",
    requests: [],
  };
  putFile(account, account.rootId, { name: "My Drive", mimeType: FOLDER, parents: [] });
  for (const drive of drives) {
    putFile(account, drive.id, {
      name: drive.name,
      mimeType: FOLDER,
      parents: [],
      driveId: drive.id,
    });
  }
  for (const file of files) addFile(account, file);
  accounts.set(id, account);
}

async function handleControl(req, res) {
  const url = new URL(req.url, "http://localhost");
  if (req.method === "GET" && url.pathname === "/health") return send(res, 200, { ok: true });

  const [collection, id, action = "", fileId, part = ""] = url.pathname
    .split("/")
    .slice(1)
    .map(decodeURIComponent);
  if (collection !== "accounts" || !id) return send(res, 404, { error: "not_found" });
  const call = [req.method, action, fileId && ":file", part].filter(Boolean).join(" ");
  if (call === "PUT") {
    const body = await readJson(req);
    if (!body.token) return send(res, 400, { error: "invalid_account" });
    loadAccount(id, body);
    return send(res, 204);
  }
  const account = accounts.get(id);
  if (!account) return send(res, 404, { error: "unknown_account" });
  const file = fileId && account.files.get(fileId);
  switch (call) {
    case "PUT token": {
      const { token } = await readJson(req);
      if (!token) return send(res, 400, { error: "invalid_token" });
      account.token = token;
      return send(res, 204);
    }
    case "PUT mode": {
      const { mode } = await readJson(req);
      if (!MODES.has(mode)) return send(res, 400, { error: "invalid_mode" });
      account.mode = mode;
      return send(res, 204);
    }
    case "PUT search-console": {
      const { sites } = await readJson(req);
      if (!Array.isArray(sites)) return send(res, 400, { error: "invalid_sites" });
      account.sites = sites;
      return send(res, 204);
    }
    case "GET files":
      return send(res, 200, {
        files: [...account.files.values()].map((item) => ({
          ...resource(account, item),
          path: pathOf(account, item),
        })),
      });
    case "PUT files :file":
      addFile(account, { ...(await readJson(req)), id: fileId });
      return send(res, 204);
    case "GET files :file content":
      if (!file) return send(res, 404, { error: "unknown_file" });
      return send(res, 200, file.content, "application/octet-stream");
    case "DELETE files :file":
      account.files.delete(fileId);
      return send(res, 204);
    case "GET requests":
      return send(res, 200, { requests: account.requests });
    default:
      return send(res, 405, { error: "method_not_allowed" });
  }
}

function guard(handler) {
  return (req, res) => {
    Promise.resolve(handler(req, res)).catch((error) => {
      console.error("google-drive-mock:", error);
      if (!res.headersSent) send(res, 400, { error: "bad_request" });
    });
  };
}

createServer(guard(handleApi)).listen(API_PORT, () =>
  console.log(`google-drive-mock: API on port ${API_PORT}`),
);

createServer(guard(handleControl)).listen(CONTROL_PORT, () =>
  console.log(`google-drive-mock: controls on http://localhost:${CONTROL_PORT}`),
);
