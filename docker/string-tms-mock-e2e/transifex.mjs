// Transifex's API v3 (https://developers.transifex.com/reference/api-introduction): the resource
// `app` of the organization `e2e`, in a project with the test project's ID. With the format
// KEYVALUEJSON its translations move as files, and with FILELESS as strings. It is written from the
// documentation, and was not compared with the real API.
import { addString, findProject, findString, readText, send } from "./projects.mjs";

const FILE_HOST = "https://rest.api.transifex.com";

/** Transifex joins the keys of nested objects with dots, so it escapes the ones in a key. */
const escapeKey = (key) => key.replaceAll("\\", "\\\\").replaceAll(".", "\\.");

const translationsIn = (project, language) =>
  Object.fromEntries(
    project.strings
      .filter(({ translations }) => translations[language])
      .map(({ key, translations }) => [key, translations[language]]),
  );

/** Uploads and downloads that Transifex works on: id -> { project, language, checked }. */
const jobs = new Map();

export async function handleTransifex(req, res) {
  const { pathname, searchParams } = new URL(req.url, "http://transifex-mock");

  // Where a finished download leads. The address is all it takes, as at a storage service.
  const [, fileId] = pathname.match(/^\/files\/(\d+)$/) ?? [];
  if (fileId) {
    if (req.headers.authorization) return send(res, 400, { error: "a token is not for this host" });
    const { project, language } = jobs.get(fileId);
    return send(res, 200, translationsIn(project, language));
  }

  const project = findProject((req.headers.authorization ?? "").replace(/^Bearer /, ""));
  if (!project) return send(res, 401, { errors: [{ code: "not_authenticated" }] });
  const projectId = `o:e2e:p:${project.id}`;
  const resourceId = `${projectId}:r:app`;
  const isFile = project.format === "KEYVALUEJSON";
  const stringId = (string) => `${resourceId}:s:${project.strings.indexOf(string)}`;
  const sourceObject = (string) => ({
    type: "resource_strings",
    id: stringId(string),
    attributes: {
      key: isFile ? escapeKey(string.key) : string.key,
      strings: { other: string.source },
      pluralized: false,
    },
  });

  const [, kind, jobId] =
    pathname.match(/^\/resource_translations_async_(uploads|downloads)(?:\/(\d+))?$/) ?? [];
  if (kind && req.method === "GET") {
    const job = jobs.get(jobId);
    const status = job.checked ? "succeeded" : "processing";
    if (kind === "downloads" && job.checked) {
      return send(res, 303, undefined, { location: `${FILE_HOST}/files/${jobId}` });
    }
    job.checked = true;
    return send(res, 200, { data: { id: jobId, attributes: { status } } });
  }

  const data = req.method === "GET" ? undefined : JSON.parse(await readText(req)).data;
  if (kind && req.method === "POST") {
    const language = data.relationships.language.data.id.replace("l:", "");
    if (kind === "uploads") {
      const texts = JSON.parse(data.attributes.content);
      for (const string of project.strings) string.translations[language] = texts[string.key];
    }
    const id = String(jobs.size + 1);
    jobs.set(id, { project, language, checked: false });
    return send(res, 202, { data: { id, attributes: { status: "pending" } } });
  }

  switch (`${req.method} ${pathname}`) {
    case `GET /resources/${resourceId}`:
      return send(res, 200, {
        data: {
          id: resourceId,
          relationships: { i18n_format: { data: { type: "i18n_formats", id: project.format } } },
        },
      });
    case `GET /projects/${projectId}/languages`:
      return send(res, 200, { data: project.languages.map((code) => ({ id: `l:${code}` })) });
    case "GET /resource_strings":
      return send(res, 200, { data: project.strings.map(sourceObject), links: { next: null } });
    case "POST /resource_strings": {
      const added = data.map(({ attributes }) => {
        const { key, strings } = attributes;
        return findString(project, key) ?? addString(project, key, strings.other);
      });
      return send(res, 200, { data: added.map(sourceObject) });
    }
    case "GET /resource_translations": {
      const language = searchParams.get("filter[language]").replace("l:", "");
      return send(res, 200, {
        data: project.strings.map((string) => {
          const text = string.translations[language];
          return {
            id: `${stringId(string)}:l:${language}`,
            attributes: { strings: text ? { other: text } : null },
            relationships: { resource_string: { data: { id: stringId(string) } } },
          };
        }),
        included: project.strings.map(sourceObject),
        links: { next: null },
      });
    }
    case "PATCH /resource_translations":
      for (const { id, attributes } of data) {
        const [, index, language] = id.match(/:s:(\d+):l:(.+)$/);
        project.strings[Number(index)].translations[language] = attributes.strings.other;
      }
      return send(res, 200, { data });
  }
}
