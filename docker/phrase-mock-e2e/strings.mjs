// The part of the stand-in for Phrase that is Phrase Strings
// (https://developers.phrase.com/en/api/strings), which `hl phrase` calls with a person's API token:
// - Projects with their locales, uploads of JSON files, and downloads of a locale as a JSON file.
//   Phrase reads an upload in the background: it is done the second time its state is asked for.
// - Branches of a project. A branch starts as a copy of its project.
// - The account's glossaries with their terms.
// Phrase TMS is another product, with another API: see server.mjs, which has the test controls of
// both.
import { randomUUID } from "node:crypto";

const CREATED_AT = "2026-12-01T00:00:00Z";
/** The file formats this stand-in reads and writes: keys side by side, or one inside another. */
const FORMATS = new Set(["simple_json", "nested_json"]);

const newId = () => randomUUID().replaceAll("-", "");

function send(res, status, body) {
  res.writeHead(status, { "content-type": "application/json" });
  return res.end(body === undefined ? undefined : JSON.stringify(body));
}

function refuse(res, status, message) {
  return send(res, status, { message });
}

/** A project as a test loads it, with what people and `hl` add to it later. */
export function stringsProject(project) {
  return { ...project, texts: {}, branches: [], uploads: [] };
}

/** The project, or its copy in a branch. Undefined for a branch that isn't there. */
export function inBranch(project, branch) {
  return branch ? project.branches.find((item) => item.name === branch)?.project : project;
}

export function findLocale(project, nameOrId) {
  return project.locales.find(({ id, name, code }) => [id, name, code].includes(nameOrId));
}

/** Changes texts of a locale, by key. */
export function setTexts(project, locale, texts) {
  project.texts[locale.id] = { ...project.texts[locale.id], ...texts };
}

/** The texts of a JSON file by key. A text inside another key has both, joined with a dot. */
function flatten(value, prefix = "") {
  return Object.entries(value).flatMap(([key, item]) =>
    typeof item === "string" ? [[prefix + key, item]] : flatten(item, `${prefix}${key}.`),
  );
}

function nest(texts) {
  const root = {};
  for (const [key, text] of Object.entries(texts)) {
    const names = key.split(".");
    const last = names.pop();
    let place = root;
    for (const name of names) place = place[name] ??= {};
    place[last] = text;
  }
  return root;
}

function localeResource({ id, name, code, default: isDefault = false }) {
  return { id, name, code, default: isDefault, main: false, rtl: false, plural_forms: [] };
}

function uploadResource({ id, filename, format, state, created }) {
  return {
    id,
    filename,
    format,
    state,
    summary: {
      locales_created: 0,
      translation_keys_created: created,
      translation_keys_updated: 0,
      translation_keys_unmentioned: 0,
      translations_created: created,
      translations_updated: 0,
      tags_created: 0,
      translation_keys_ignored: 0,
    },
    created_at: CREATED_AT,
    updated_at: CREATED_AT,
  };
}

async function readForm(req, bytes) {
  const headers = { "content-type": req.headers["content-type"] };
  return new Response(bytes, { headers }).formData();
}

/** Takes a file for one locale. Translations that are there stay, unless the upload replaces them. */
async function upload(project, form, res) {
  const file = form.get("file");
  const format = form.get("file_format");
  const locale = findLocale(project, form.get("locale_id"));
  if (typeof file === "string" || !file || !locale || !FORMATS.has(format)) {
    return refuse(res, 422, "The upload needs a file, its file_format and a locale_id");
  }
  const texts = Object.fromEntries(flatten(JSON.parse(await file.text())));
  const known = project.texts[locale.id] ?? {};
  const created = Object.keys(texts).filter((key) => known[key] === undefined).length;
  setTexts(project, locale, form.get("update_translations") === "true" ? texts : { ...texts, ...known });
  const item = { id: newId(), filename: file.name, format, state: "processing", created };
  project.uploads.push(item);
  return send(res, 201, uploadResource(item));
}

function download(project, locale, format, res) {
  if (!FORMATS.has(format)) {
    return refuse(res, 422, "The e2e Phrase mock writes only simple_json and nested_json");
  }
  const texts = project.texts[locale.id] ?? {};
  return send(res, 200, format === "nested_json" ? nest(texts) : texts);
}

function createBranch(project, name, res) {
  if (!name || inBranch(project, name)) return refuse(res, 422, "name has already been taken");
  const copy = stringsProject({ ...project });
  copy.texts = structuredClone(project.texts);
  const branch = { name, state: "success", created_at: CREATED_AT, project: copy };
  project.branches.push(branch);
  return send(res, 201, branchResource(branch));
}

function branchResource({ name, state, created_at: createdAt }) {
  return { name, state, created_at: createdAt, updated_at: createdAt, merged_at: null };
}

/** Answers a call below `/projects/{id}`, or returns undefined for one this mock does not know. */
async function routeProject(main, method, rest, query, req, bytes, res) {
  const [collection, id, action] = rest;
  const call = [method, collection, id && ":id", action].filter(Boolean).join(" ");
  const missing = () => refuse(res, 404, "Not Found");
  if (collection === "branches") {
    const branch = main.branches.find((item) => item.name === id);
    switch (call) {
      case "GET branches":
        return send(res, 200, pageOf(main.branches.map(branchResource), query));
      case "POST branches":
        return createBranch(main, JSON.parse(bytes).name, res);
      case "DELETE branches :id":
        if (!branch) return missing();
        main.branches.splice(main.branches.indexOf(branch), 1);
        return send(res, 204);
    }
    return undefined;
  }

  // A call names its branch in the query, and an upload in its form.
  const form = call === "POST uploads" ? await readForm(req, bytes) : null;
  const project = inBranch(main, form?.get("branch") ?? query.get("branch"));
  if (!project) return missing();
  const locale = id && findLocale(project, id);
  switch (call) {
    case "GET locales":
      return send(res, 200, pageOf(project.locales.map(localeResource), query));
    case "GET locales :id download":
      return locale ? download(project, locale, query.get("file_format"), res) : missing();
    case "POST uploads":
      return upload(project, form, res);
    case "GET uploads :id": {
      const item = project.uploads.find((entry) => entry.id === id);
      if (!item) return missing();
      const answer = uploadResource(item);
      item.state = "success";
      return send(res, 200, answer);
    }
  }
  return undefined;
}

/** One page of a list. Phrase Strings' pages start at 1. */
function pageOf(items, query) {
  const perPage = Number(query.get("per_page") ?? 25);
  const start = (Number(query.get("page") ?? 1) - 1) * perPage;
  return items.slice(start, start + perPage);
}

function glossaryResource({ id, name, terms }) {
  return { id, name, terms_count: terms.length, created_at: CREATED_AT, updated_at: CREATED_AT };
}

/** Answers a call below `/accounts/{id}/glossaries`, or returns undefined for an unknown one. */
function routeGlossaries(account, method, rest, query, bytes, res) {
  const [glossaryId, , termId] = rest;
  const call = [method, ...rest.map((part, index) => (index % 2 ? part : ":id"))].join(" ");
  const glossary = account.glossaries.find((item) => item.id === glossaryId);
  const term = glossary?.terms.find((item) => item.id === termId);
  if ((glossaryId && !glossary) || (termId && !term)) return refuse(res, 404, "Not Found");
  const stamps = { created_at: CREATED_AT, updated_at: CREATED_AT };
  switch (call) {
    case "GET":
      return send(res, 200, pageOf(account.glossaries.map(glossaryResource), query));
    case "POST": {
      const created = { id: newId(), name: JSON.parse(bytes).name, terms: [] };
      account.glossaries.push(created);
      return send(res, 201, glossaryResource(created));
    }
    case "GET :id terms":
      return send(res, 200, pageOf(glossary.terms, query));
    case "POST :id terms": {
      const created = { id: newId(), translatable: true, ...JSON.parse(bytes), translations: [] };
      glossary.terms.push({ ...created, ...stamps });
      return send(res, 201, glossary.terms.at(-1));
    }
    case "POST :id terms :id translations":
      term.translations.push({ id: newId(), ...JSON.parse(bytes), ...stamps });
      return send(res, 201, term.translations.at(-1));
  }
  return undefined;
}

/** Answers a request to Phrase Strings. `findAccount` finds the account of an API token. */
export async function handleStrings(req, res, findAccount) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const bytes = Buffer.concat(chunks);
  const url = new URL(req.url, "http://phrase-mock");
  const account = findAccount((req.headers.authorization ?? "").replace(/^token /, ""));
  if (!account) return refuse(res, 401, "Unauthorized");

  const [version, scope, id, ...rest] = url.pathname.split("/").slice(1).map(decodeURIComponent);
  let answer;
  if (version === "v2" && scope === "projects") {
    const project = account.stringsProjects.find((item) => item.id === id);
    if (id && !project) return refuse(res, 404, "Not Found");
    answer = project
      ? await routeProject(project, req.method, rest, url.searchParams, req, bytes, res)
      : send(
          res,
          200,
          pageOf(
            account.stringsProjects.map((item) => ({ id: item.id, name: item.name })),
            url.searchParams,
          ),
        );
  } else if (version === "v2" && scope === "accounts" && id === account.id) {
    const [collection, ...below] = rest;
    if (collection === "glossaries") {
      answer = routeGlossaries(account, req.method, below, url.searchParams, bytes, res);
    }
  }
  if (answer !== undefined) return answer;
  console.error(`phrase-mock: no answer for ${req.method} ${url.pathname}${url.search}`);
  return refuse(res, 404, "Not Found");
}
