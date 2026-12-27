// Stands in for Smartling's REST APIs (https://api-reference.smartling.com) with the calls behind
// live Smartling projects and the copies of a glossary or a translation memory:
// - The sign-in with a user identifier and a user secret, which answers a token.
// - An account's projects, with their files and source strings.
// - A project's jobs: a file is uploaded and read, put in a job, and the job is started. Published
//   translations of the file are downloaded for each language.
// - The account's glossaries, downloaded as TBX, and its translation memories with their entries.
// - What the hl command line does with `hl smartling`: it uploads source files, imports translated
//   ones and downloads both. It also makes glossaries and memories, and imports TBX and TMX files.
//
// - docker/mock-gateway-e2e answers at the real https://api.smartling.com and passes each call on to
//   port 4181.
// - Tests use the control API on plain HTTP port 4180. `id` is the account's UID:
//     PUT    /accounts/{id}           load { userIdentifier, userSecret, projects, glossaries,
//                                     memories }, back to "normal"
//     PUT    /accounts/{id}/mode      { "mode": "normal" | "fail" | "revoked" }
//     PUT    /accounts/{id}/jobs/{jobId}  { status, files }: people finish or cancel a job. `files`
//                                     holds the published file for each locale, as text
//     PUT    /accounts/{id}/translations  { projectId, uri, localeId, content }: people translate a
//                                     file without a job, and publish it
//     GET    /accounts/{id}/requests  every request of the account, oldest first
//     DELETE /accounts/{id}           forget the account
//   "fail": every call answers 503, as in an outage. "revoked": Smartling refuses the user secret and
//   the tokens made with it, as after somebody deleted the token in Smartling.
// - A call that is not listed here gets 404 and is logged and recorded.
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";

const API_PORT = 4181;
const CONTROL_PORT = 4180;
const CHANGED_AT = "2026-12-01T00:00:00Z";
const TOKEN_SECONDS = 480;
const MODES = new Set(["normal", "fail", "revoked"]);

/** accountUid -> { uid, userIdentifier, userSecret, projects, glossaries, memories, exports, mode,
 * requests }. `exports` are the strings of a memory that become a TMX file. */
const accounts = new Map();

/** Access token -> accountUid. */
const tokens = new Map();

function send(res, status, body) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(body === undefined ? "" : JSON.stringify(body));
}

/** Smartling puts what it answers in an envelope. */
function success(res, data) {
  send(res, 200, { response: { code: "SUCCESS", data } });
}

function smartlingError(res, status, code, message) {
  send(res, status, { response: { code, errors: [{ key: null, message, details: null }] } });
}

async function readBytes(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks);
}

async function readJson(req) {
  const text = (await readBytes(req)).toString("utf8");
  return text ? JSON.parse(text) : {};
}

/** The body of an API call: JSON, or the fields of a form with its file as text. */
async function readBody(req) {
  const contentType = req.headers["content-type"] ?? "";
  if (!contentType.startsWith("multipart/form-data")) return readJson(req);
  const form = await new Response(await readBytes(req), {
    headers: { "content-type": contentType },
  }).formData();
  const fields = {};
  for (const [name, value] of form) {
    fields[name] = typeof value === "string" ? value : await value.text();
  }
  return fields;
}

/** One page of a list, with the number of all its items. */
function page(items, query) {
  const offset = Number(query.get("offset") ?? 0);
  const limit = Number(query.get("limit") ?? 100);
  return { totalCount: items.length, items: items.slice(offset, offset + limit) };
}

// ---- Smartling data -----------------------------------------------------------------------------

function projectSummary(account, project) {
  return {
    accountUid: account.uid,
    projectId: project.id,
    projectName: project.name,
    sourceLocaleId: project.sourceLocale,
    archived: false,
    projectTypeCode: "APPLICATION_RESOURCES",
  };
}

/** The project itself also names its languages, which the account's list leaves out. */
function projectDetails(account, project) {
  return {
    ...projectSummary(account, project),
    sourceLocaleDescription: project.sourceLocale,
    targetLocales: project.targetLocales.map((localeId) => ({
      localeId,
      description: localeId,
      enabled: true,
    })),
  };
}

function fileResource(file) {
  return {
    fileUri: file.uri,
    fileType: file.type ?? "json",
    lastUploaded: CHANGED_AT,
    created: CHANGED_AT,
    hasInstructions: false,
  };
}

function sourceString(file, string) {
  return {
    hashcode: string.hashcode,
    stringText: string.text,
    parsedStringText: string.text,
    stringVariant: string.key,
    keys: [{ key: string.key, fileUri: file.uri }],
  };
}

function glossaryResource(account, glossary) {
  return {
    accountUid: account.uid,
    glossaryUid: glossary.uid,
    glossaryName: glossary.name,
    description: "",
    localeIds: glossary.localeIds,
    archived: false,
    createdDate: CHANGED_AT,
    modifiedDate: CHANGED_AT,
  };
}

/** The parts of a list of entries that this call asks for. Smartling counts from `offset`. */
function searchedEntries(glossary, { localeIds, paging: { offset = 0, limit = 100 } = {} }) {
  const items = glossary.entries.map((entry) => ({
    entryUid: entry.uid,
    archived: false,
    translations: Object.entries(entry.terms)
      .filter(([localeId]) => !localeIds?.length || localeIds.includes(localeId))
      .map(([localeId, term]) => ({ localeId, term })),
  }));
  return { totalCount: items.length, items: items.slice(offset, offset + limit) };
}

/** An entry with its texts in the asked languages, or in all of them. */
function memoryEntry(memory, entry, localeIds) {
  const { [memory.sourceLocale]: sourceText, ...texts } = entry.texts;
  return {
    entryUid: entry.uid,
    sourceLocaleId: memory.sourceLocale,
    sourceText,
    translations: Object.entries(texts)
      .filter(([localeId]) => localeIds.length === 0 || localeIds.includes(localeId))
      .map(([targetLocaleId, translationText]) => ({ targetLocaleId, translationText })),
  };
}

/** The elements with this tag in an XML file, as [their opening tag, what is inside]. */
function elements(content, tag) {
  const pattern = new RegExp(`(<${tag}\\b[^>]*>)([\\s\\S]*?)</${tag}>`, "g");
  return [...content.matchAll(pattern)].map((match) => match.slice(1));
}

function languageOf(openingTag) {
  return openingTag.match(/xml:lang="([^"]+)"/)?.[1];
}

function unescapeXml(text) {
  return Object.entries(XML_ESCAPES)
    .toReversed()
    .reduce((result, [character, escaped]) => result.replaceAll(escaped, character), text);
}

/** The first text in an element, by language: the terms of a TBX entry, the texts of a TMX unit. */
function textsByLanguage(content, languageTags, textTag) {
  const languages = languageTags.flatMap((tag) => elements(content, tag));
  return Object.fromEntries(
    languages.map(([opening, inside]) => [
      languageOf(opening),
      unescapeXml(elements(inside, textTag)[0][1]),
    ]),
  );
}

/** Adds the entries of a TBX file, version 2 or 3. */
function importTbx(glossary, tbx) {
  const entries = [...elements(tbx, "termEntry"), ...elements(tbx, "conceptEntry")];
  for (const [, entry] of entries) {
    const terms = textsByLanguage(entry, ["langSet", "langSec"], "term");
    glossary.entries.push({ uid: randomUUID(), terms });
  }
}

/** Adds the units of a TMX file, and returns how many there were. */
function importTmx(memory, tmx) {
  const units = elements(tmx, "tu");
  for (const [, unit] of units) {
    const texts = textsByLanguage(unit, ["tuv"], "seg");
    memory.entries.push({ uid: randomUUID(), texts });
    memory.localeIds = [...new Set([...memory.localeIds, ...Object.keys(texts)])];
  }
  return units.length;
}

/** A job as Smartling answers it. `files` stays out. */
function jobResource({ files: _files, percentComplete: _percentComplete, ...job }) {
  return { createdDate: CHANGED_AT, ...job };
}

/** The units of a memory that have a text in one of these languages, as a TMX file. */
function memoryTmx(memory, localeIds) {
  const units = memory.entries.map((entry) => {
    const { sourceText, translations } = memoryEntry(memory, entry, localeIds);
    const texts = [
      [memory.sourceLocale, sourceText],
      ...translations.map((item) => [item.targetLocaleId, item.translationText]),
    ];
    const variants = texts.map(
      ([localeId, text]) => `<tuv xml:lang="${localeId}"><seg>${xml(text)}</seg></tuv>`,
    );
    return `<tu tuid="${entry.uid}">${variants.join("")}</tu>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<tmx version="1.4"><header srclang="${memory.sourceLocale}" datatype="plaintext" segtype="sentence"/>
<body>${units.join("")}</body></tmx>`;
}

/**
 * An operation of the Translation Memory GraphQL API: a new memory, the list of memories, a
 * search of strings, and the steps that make a TMX file of them. The file is not ready at the first look.
 */
function memoryOperation(account, { query = "", variables = {} }) {
  switch (query.match(/^\s*(?:query|mutation)\s+(\w+)/)?.[1]) {
    case "createTm": {
      const { name, sourceLocaleId } = variables.createTm;
      const memory = {
        uid: randomUUID(),
        name,
        sourceLocale: sourceLocaleId,
        localeIds: [sourceLocaleId],
        entries: [],
      };
      account.memories.push(memory);
      return { createTm: { tmUid: memory.uid, name, sourceLocaleId } };
    }
    case "searchTms": {
      const { offset = 0, first = 100 } = variables.searchTmFilter;
      const memories = account.memories.slice(offset, offset + first);
      return {
        searchTms: memories.map((memory) => ({
          tmUid: memory.uid,
          name: memory.name,
          description: null,
          sourceLocaleId: memory.sourceLocale,
          localeSummary: memory.localeIds
            .filter((localeId) => localeId !== memory.sourceLocale)
            .map((translationLocaleId) => ({
              translationLocaleId,
              stringCount: memory.entries.filter((entry) => entry.texts[translationLocaleId]).length,
            })),
        })),
      };
    }
    case "createStringSearch": {
      const { tmUids, translationLocaleIds = [] } = variables.createStringSearchFilter;
      const memory = account.memories.find((item) => item.uid === tmUids[0]);
      const search = { searchUid: randomUUID(), memory, localeIds: translationLocaleIds, looks: 0 };
      account.exports.push(search);
      const stringCount = memory?.entries.length ?? 0;
      return { createStringSearch: { searchUid: search.searchUid, stringCount } };
    }
    case "browseStringSearch": {
      const { searchUid, offset = 0, first = 50 } = variables.browseStringSearchFilter;
      const search = account.exports.find((item) => item.searchUid === searchUid);
      if (!search) return undefined;
      const { memory, localeIds } = search;
      const strings = (memory?.entries ?? []).flatMap((entry) => {
        const { sourceLocaleId, sourceText, translations } = memoryEntry(memory, entry, localeIds);
        return translations.map(({ targetLocaleId, translationText }) => ({
          tmStringUid: `${entry.uid}-${targetLocaleId}`,
          sourceLocaleId,
          translationLocaleId: targetLocaleId,
          sourceText,
          translationText,
        }));
      });
      return {
        browseStringSearch: {
          tmStrings: strings.slice(offset, offset + first),
          stringCount: strings.length,
          asyncActionResult: null,
        },
      };
    }
    case "bulkExportTmStrings":
      return { bulkExportTmStrings: { actionUid: variables.bulkExportTmStrings.searchUid } };
    case "bulkExportTmStringsStatus": {
      const search = account.exports.find((item) => item.searchUid === variables.actionUid);
      if (!search) return undefined;
      search.looks += 1;
      const executionComplete = search.looks > 1;
      return {
        bulkExportTmStringsStatus: {
          executionComplete,
          tmxDownloadKey: executionComplete ? search.searchUid : null,
          expired: false,
          actionStatus: executionComplete ? "COMPLETED" : "IN_PROGRESS",
        },
      };
    }
    default:
      return undefined;
  }
}

const XML_ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };

function xml(text) {
  return text.replace(/[&<>"]/g, (character) => XML_ESCAPES[character]);
}

/** The glossary as TBX version 3, which is what the app asks for. */
function glossaryTbx(glossary, localeIds) {
  const concepts = glossary.entries.map((entry) => {
    const languages = localeIds
      .filter((localeId) => entry.terms[localeId])
      .map(
        (localeId) =>
          `<langSec xml:lang="${xml(localeId)}"><termSec><term>${xml(entry.terms[localeId])}</term></termSec></langSec>`,
      );
    const definition = entry.definition
      ? `<descrip type="definition">${xml(entry.definition)}</descrip>`
      : "";
    return `<conceptEntry id="${xml(entry.uid)}">${definition}${languages.join("")}</conceptEntry>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<tbx style="dca" type="TBX-Core" xml:lang="${xml(localeIds[0])}" xmlns="urn:iso:std:iso:30042:ed-2">
<tbxHeader><fileDesc><sourceDesc><p>${xml(glossary.name)}</p></sourceDesc></fileDesc></tbxHeader>
<text><body>${concepts.join("\n")}</body></text>
</tbx>
`;
}

// ---- API ----------------------------------------------------------------------------------------

async function authenticate(req, res) {
  const { userIdentifier, userSecret } = await readJson(req);
  const account = [...accounts.values()].find((item) => item.userIdentifier === userIdentifier);
  // The secret stays out of the record.
  account?.requests.push({ method: req.method, path: "/auth-api/v2/authenticate", query: {} });
  if (account?.mode === "fail") {
    return smartlingError(res, 503, "GENERAL_ERROR", "Smartling is down for maintenance");
  }
  if (!account || account.mode === "revoked" || account.userSecret !== userSecret) {
    return smartlingError(res, 401, "AUTHENTICATION_ERROR", "HTTP 401 Unauthorized");
  }
  const accessToken = `smartling-${randomUUID()}`;
  tokens.set(accessToken, account.uid);
  return success(res, {
    accessToken,
    refreshToken: `smartling-refresh-${randomUUID()}`,
    expiresIn: TOKEN_SECONDS,
    refreshExpiresIn: TOKEN_SECONDS * 2,
    tokenType: "Bearer",
  });
}

const notFound = Symbol("not found");

/** What Smartling answers when it refuses a call, or takes it and goes on working. */
const refuse = (status, code, message) => ({ refused: { status, code, message } });
const accepted = (data) => ({ accepted: data });

/** The calls behind a job. A file and what is added to a job are ready from the second look on. */
function workResource(project, method, path, query, body) {
  const rest = path.replace(/^\/(files|jobs)-api\/v\d\/projects\/[^/]+/, "");
  const uri = query.get("fileUri");
  if (`${method} ${rest}` === "POST /file") {
    const known = project.files.find((item) => item.uri === body.fileUri);
    const file = {
      uri: body.fileUri,
      type: body.fileType,
      content: body.file,
      strings: [],
      translations: known?.translations ?? {},
    };
    project.files = [...project.files.filter((item) => item.uri !== file.uri), file];
    return accepted({});
  }
  if (`${method} ${rest}` === "GET /file/status") {
    const file = project.files.find((item) => item.uri === uri);
    if (!file) return notFound;
    file.looks = (file.looks ?? 0) + 1;
    if (file.looks === 1) return notFound;
    const items = project.targetLocales.map((localeId) => ({ localeId }));
    return { fileUri: uri, totalCount: items.length, items };
  }
  const published = method === "GET" && rest.match(/^\/locales\/([^/]+)\/file$/);
  if (published) {
    const jobs = project.jobs.filter((item) => item.files[published[1]] !== undefined);
    const job = jobs.findLast((item) => item.fileUris.includes(uri));
    if (job) return { file: job.files[published[1]] };
    const translation = project.files.find((item) => item.uri === uri)?.translations?.[published[1]];
    return translation === undefined ? notFound : { file: translation };
  }
  if (`${method} ${rest}` === "GET /file") {
    const file = project.files.find((item) => item.uri === uri);
    if (file?.content === undefined) return notFound;
    file.looks = (file.looks ?? 0) + 1;
    return { file: file.content };
  }
  const imported = method === "POST" && rest.match(/^\/locales\/([^/]+)\/file\/import$/);
  if (imported) {
    const file = project.files.find((item) => item.uri === body.fileUri);
    if (!file) return notFound;
    // What isn't published stays out of downloads of published translations.
    if (body.translationState === "PUBLISHED") {
      file.translations = { ...file.translations, [imported[1]]: body.file };
    }
    return { wordCount: 1, stringCount: 1, translationImportErrors: [] };
  }

  if (`${method} ${rest}` === "GET /jobs") {
    const statuses = query.getAll("translationJobStatus");
    const name = (query.get("jobName") ?? "").toLowerCase();
    const jobs = project.jobs.filter(
      (item) =>
        (statuses.length === 0 || statuses.includes(item.jobStatus)) &&
        item.jobName.toLowerCase().includes(name),
    );
    return page(jobs.map(jobResource), query);
  }
  if (`${method} ${rest}` === "POST /jobs") {
    if (project.jobs.some((item) => item.jobName === body.jobName)) {
      return refuse(400, "VALIDATION_ERROR", "Job name must be unique in the project");
    }
    const job = {
      translationJobUid: randomUUID().slice(0, 12),
      jobStatus: "DRAFT",
      dueDate: null,
      ...body,
      fileUris: [],
      files: {},
    };
    project.jobs.push(job);
    return jobResource(job);
  }

  const [, jobId, action = ""] = rest.match(/^\/jobs\/([^/]+)(?:\/(.*))?$/) ?? [];
  if (!jobId) return undefined;
  const job = project.jobs.find((item) => item.translationJobUid === jobId);
  if (!job) return notFound;
  switch (`${method} ${action.replace(/^processes\/.*/, "processes")}`) {
    case "GET ":
      return jobResource(job);
    case "POST file/add":
      if (!project.files.some((item) => item.uri === body.fileUri)) return notFound;
      job.fileUris.push(body.fileUri);
      job.adding = { uid: randomUUID(), looks: 0 };
      return accepted({ processUid: job.adding.uid });
    case "GET processes":
      if (!action.endsWith(`/${job.adding?.uid}`)) return notFound;
      job.adding.looks += 1;
      return { processState: job.adding.looks > 1 ? "COMPLETED" : "IN_PROGRESS" };
    case "POST authorize":
      if (!job.adding || job.adding.looks < 2) {
        return refuse(400, "VALIDATION_ERROR", "The job has no content to authorize");
      }
      job.jobStatus = "IN_PROGRESS";
      return null;
    case "GET progress": {
      const progress = {
        totalWordCount: 10,
        percentComplete: job.jobStatus === "COMPLETED" ? 100 : (job.percentComplete ?? 0),
      };
      return {
        progress,
        contentProgressReport: job.targetLocaleIds.map((targetLocaleId) => ({
          targetLocaleId,
          progress,
        })),
      };
    }
    default:
      return undefined;
  }
}

/** New glossaries and memories, and imports into them. An import has to be confirmed. */
function libraryResource(account, method, api, rest, body) {
  const [collection, uid, action, importUid, confirm] = rest;
  const glossary = account.glossaries.find((item) => item.uid === uid);
  switch (`${method} ${api} ${collection} ${rest.length}`) {
    case "POST glossary-api glossaries 1": {
      const created = {
        uid: randomUUID(),
        name: body.glossaryName,
        localeIds: body.localeIds,
        entries: [],
      };
      account.glossaries.push(created);
      return glossaryResource(account, created);
    }
    case "POST glossary-api glossaries 2": {
      if (uid !== "search") return undefined;
      const query = (body.query ?? "").toLowerCase();
      const found = account.glossaries.filter((item) => item.name.toLowerCase().includes(query));
      const { offset = 0, limit = 100 } = body.paging ?? {};
      return {
        totalCount: found.length,
        items: found.slice(offset, offset + limit).map((item) => glossaryResource(account, item)),
      };
    }
    case "POST glossary-api glossaries 3":
    case "GET glossary-api glossaries 4":
    case "POST glossary-api glossaries 5": {
      if (!glossary || action !== "import") return glossary ? undefined : notFound;
      if (!importUid) {
        glossary.import = { importUid: randomUUID(), importStatus: "PENDING", tbx: body.importFile };
      }
      const { tbx, ...current } = glossary.import ?? {};
      if (importUid && importUid !== current.importUid) return notFound;
      if (confirm) {
        importTbx(glossary, tbx);
        glossary.import.importStatus = "SUCCESSFUL";
      }
      const answer = { glossaryUid: glossary.uid, ...current };
      return importUid ? answer : { glossaryImport: answer };
    }
    case "POST tm-graphql-api graphql 1": {
      const data = memoryOperation(account, body);
      // GraphQL answers without Smartling's envelope.
      return data && { json: { data } };
    }
    case "GET tm-tmx-api tmx 3": {
      const search = account.exports.find((item) => item.searchUid === action);
      if (uid !== "file" || !search) return notFound;
      return { file: memoryTmx(search.memory, search.localeIds) };
    }
    case "POST tm-tmx-api tmx 2": {
      const memory = account.memories.find((item) => item.uid === body.tmUid);
      if (!memory) return notFound;
      const stringCount = importTmx(memory, body.file);
      return { jobUid: randomUUID(), tmxUid: randomUUID(), stringCount, wordCount: stringCount };
    }
    default:
      return undefined;
  }
}

/** Answers with what the call reads, `notFound`, or undefined for a call this mock does not know. */
function readResource(account, method, path, query, body) {
  const [api, version, scope, id, ...rest] = path.split("/").slice(1).map(decodeURIComponent);
  const call = `${method} ${api}/${version}/${scope} ${rest.map((part, index) => (index % 2 ? ":id" : part)).join("/")}`;

  if (scope === "accounts") {
    if (id !== account.uid) return notFound;
    const [, resourceUid] = rest;
    const glossary = account.glossaries.find((item) => item.uid === resourceUid);
    switch (call) {
      case "GET accounts-api/v2/accounts projects":
        return page(
          account.projects.map((project) => projectSummary(account, project)),
          query,
        );
      case "GET glossary-api/v3/accounts glossaries/:id":
        return glossary ? glossaryResource(account, glossary) : notFound;
      case "POST glossary-api/v3/accounts glossaries/:id/entries/:id":
        if (rest[3] !== "search") return undefined;
        return glossary ? searchedEntries(glossary, body) : notFound;
      default:
        return libraryResource(account, method, api, rest, body);
    }
  }

  if (scope !== "projects") return undefined;
  const project = account.projects.find((item) => item.id === id);
  if (!project) return notFound;
  const file = project.files.find((item) => item.uri === query.get("fileUri"));
  switch (call) {
    case "GET projects-api/v2/projects ":
      return projectDetails(account, project);
    case "GET files-api/v2/projects files/:id":
      return rest[1] === "list" ? page(project.files.map(fileResource), query) : undefined;
    case "GET strings-api/v2/projects source-strings":
      if (!file) return notFound;
      return page(
        file.strings.map((string) => sourceString(file, string)),
        query,
      );
    default:
      return /^(files|jobs)-api$/.test(api)
        ? workResource(project, method, path, query, body)
        : undefined;
  }
}

const GLOSSARY_DOWNLOAD = /^\/glossary-api\/v3\/accounts\/([^/]+)\/glossaries\/([^/]+)\/entries\/download$/;

async function handleApi(req, res) {
  const url = new URL(req.url, "http://smartling-mock");
  if (req.method === "POST" && url.pathname === "/auth-api/v2/authenticate") {
    return authenticate(req, res);
  }
  const token = (req.headers.authorization ?? "").replace(/^Bearer /, "");
  const account = accounts.get(tokens.get(token));
  if (!account || account.mode === "revoked") {
    return smartlingError(res, 401, "AUTHENTICATION_ERROR", "Invalid access token");
  }
  const body = req.method === "GET" ? undefined : await readBody(req);
  const query = Object.fromEntries(url.searchParams);
  account.requests.push({
    method: req.method,
    path: url.pathname,
    query,
    ...(body === undefined ? {} : { body }),
  });
  if (account.mode === "fail") {
    return smartlingError(res, 503, "GENERAL_ERROR", "Smartling is down for maintenance");
  }

  const download = req.method === "POST" && url.pathname.match(GLOSSARY_DOWNLOAD);
  if (download) {
    const glossary = account.glossaries.find((item) => item.uid === download[2]);
    if (!glossary) return smartlingError(res, 404, "NOT_FOUND_ERROR", "Glossary not found");
    res.writeHead(200, { "content-type": "application/octet-stream" });
    return res.end(glossaryTbx(glossary, body.localeIds ?? glossary.localeIds));
  }

  const data = readResource(account, req.method, url.pathname, url.searchParams, body);
  if (data === undefined || data === notFound) {
    if (data === undefined) {
      console.error(`smartling-mock: no answer for ${req.method} ${url.pathname}${url.search}`);
    }
    return smartlingError(res, 404, "NOT_FOUND_ERROR", "The resource was not found");
  }
  if (data?.refused) {
    const { status, code, message } = data.refused;
    return smartlingError(res, status, code, message);
  }
  if (data?.accepted) {
    return send(res, 202, { response: { code: "ACCEPTED", data: data.accepted } });
  }
  if (data?.file !== undefined) {
    res.writeHead(200, { "content-type": "application/octet-stream" });
    return res.end(data.file);
  }
  if (data?.json !== undefined) return send(res, 200, data.json);
  return success(res, data);
}

// ---- Control API --------------------------------------------------------------------------------

async function handleControl(req, res) {
  const url = new URL(req.url, "http://localhost");
  if (req.method === "GET" && url.pathname === "/health") return send(res, 200, { ok: true });

  const [collection, id, action = "", jobId] = url.pathname
    .split("/")
    .slice(1)
    .map(decodeURIComponent);
  if (collection !== "accounts" || !id) return send(res, 404, { error: "not_found" });
  const call = `${req.method} ${action}`;
  if (call === "PUT ") {
    const { userIdentifier, userSecret, ...data } = await readJson(req);
    if (!userIdentifier || !userSecret) return send(res, 400, { error: "invalid_account" });
    const { projects = [], glossaries = [], memories = [] } = data;
    accounts.set(id, {
      uid: id,
      userIdentifier,
      userSecret,
      projects: projects.map((project) => ({
        ...project,
        jobs: (project.jobs ?? []).map((job) => ({ fileUris: [], files: {}, ...job })),
      })),
      glossaries,
      memories,
      exports: [],
      mode: "normal",
      requests: [],
    });
    return send(res, 204);
  }
  const account = accounts.get(id);
  if (!account) return send(res, 404, { error: "unknown_account" });
  if (call === "DELETE ") {
    accounts.delete(id);
    return send(res, 204);
  }
  if (call === "PUT mode") {
    const { mode } = await readJson(req);
    if (!MODES.has(mode)) return send(res, 400, { error: "invalid_mode" });
    account.mode = mode;
    return send(res, 204);
  }
  if (call === "PUT jobs") {
    const job = account.projects
      .flatMap((project) => project.jobs)
      .find((item) => item.translationJobUid === jobId);
    if (!job) return send(res, 404, { error: "unknown_job" });
    const { status, files = {} } = await readJson(req);
    Object.assign(job, { jobStatus: status, files: { ...job.files, ...files } });
    return send(res, 204);
  }
  if (call === "PUT translations") {
    const { projectId, uri, localeId, content } = await readJson(req);
    const file = account.projects
      .find((project) => project.id === projectId)
      ?.files.find((item) => item.uri === uri);
    if (!file) return send(res, 404, { error: "unknown_file" });
    file.translations = { ...file.translations, [localeId]: content };
    return send(res, 204);
  }
  if (call === "GET requests") return send(res, 200, { requests: account.requests });
  return send(res, 405, { error: "method_not_allowed" });
}

function guard(handler) {
  return (req, res) => {
    Promise.resolve(handler(req, res)).catch((error) => {
      console.error("smartling-mock:", error);
      if (!res.headersSent) send(res, 400, { error: "bad_request" });
    });
  };
}

createServer(guard(handleApi)).listen(API_PORT, () =>
  console.log(`smartling-mock: API on port ${API_PORT}`),
);

createServer(guard(handleControl)).listen(CONTROL_PORT, () =>
  console.log(`smartling-mock: controls on http://localhost:${CONTROL_PORT}`),
);
