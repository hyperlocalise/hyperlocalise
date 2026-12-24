/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { randomUUID } from "node:crypto";

import { expect, vi } from "vite-plus/test";

import {
  documentDisplayName,
  extractDocumentSegments,
  extractDocumentTextMap,
} from "../../../../sanity-studio-plugin/src/extract-document-segments";
import {
  createSanityJob,
  fetchSanitySession,
  getSanityJob,
  importSanityTargetTranslations,
} from "../../../../sanity-studio-plugin/src/hyperlocalise-client";
import { buildSanityDocumentSourcePath } from "../../../../sanity-studio-plugin/src/source-path";
import { writeStudioLocaleVersion } from "../../../../sanity-studio-plugin/src/write-studio-locale";
import { E2E_BASE_URL } from "../constants";
import { FILE_JOB_WORK } from "./file-job-fixture";

export type StudioDocument = Record<string, unknown> & { _id: string; _type: string };
type StudioClient = Parameters<typeof writeStudioLocaleVersion>[0]["client"];

const SOURCE_LOCALE = "en-US";
/** The plugin's view writes by itself once a job has one of these. */
const READY_TO_WRITE = ["succeeded", "completed", "waiting_for_review"];

/** One paragraph of rich text, as Sanity keeps it. */
export const paragraph = (key: string, text: string) => ({
  _type: "block",
  _key: key,
  style: "normal",
  children: [{ _type: "span", _key: `${key}-0`, text, marks: [] }],
});

/** The text of each paragraph of a rich text field. */
export const paragraphs = (body: unknown) =>
  (body as ReturnType<typeof paragraph>[]).map(({ children }) => children[0]!.text);

/** A dataset in memory, with the calls the plugin makes on the Studio's own client. */
export function studioDataset(...stored: StudioDocument[]) {
  const documents = new Map(stored.map((document) => [document._id, document]));
  const put = async (document: StudioDocument) => {
    const saved = { ...document, _id: document._id ?? randomUUID() };
    documents.set(saved._id, saved);
    return saved;
  };
  const client = {
    // The plugin's only query while it writes: the links between a document and its translations.
    fetch: async (_query: string, { id }: { id: string }) =>
      [...documents.values()].find(
        (document) =>
          document._type === "translation.metadata" &&
          JSON.stringify(document.translations).includes(`"${id}"`),
      ) ?? null,
    create: put,
    createOrReplace: put,
  };
  return { documents, client: client as unknown as StudioClient };
}

/** The plugin's editor view for one API key, project and dataset. */
export function sanityStudio(
  apiKey: string,
  projectId: string,
  dataset = studioDataset(),
  sanityProjectId = `e2e${randomUUID().slice(0, 8)}`,
) {
  const connection = { appUrl: E2E_BASE_URL, auth: { apiKey } };
  const about = (document: StudioDocument) => ({
    ...connection,
    projectId,
    sanityProjectId,
    dataset: "production",
    documentId: document._id.replace(/^drafts\./, ""),
    documentType: document._type,
  });
  const i18nOf = (document: StudioDocument) =>
    document._type === "product" ? ("field" as const) : ("document" as const);

  return {
    /** Another person's key in the same Studio. */
    withKey: (otherKey: string) => sanityStudio(otherKey, projectId, dataset, sanityProjectId),
    connect: () => fetchSanitySession(connection),
    translate: (document: StudioDocument, targetLocale = "fr-FR") =>
      createSanityJob({
        ...about(document),
        documentTitle: documentDisplayName(document),
        sourceLocale: SOURCE_LOCALE,
        targetLocales: [targetLocale],
        segments: extractDocumentSegments({
          document,
          documentId: about(document).documentId,
          documentType: document._type,
          i18nMode: `${i18nOf(document)}-level`,
          sourceLocale: SOURCE_LOCALE,
        }),
        generate: true,
      }),
    readJob: (jobId: string) => getSanityJob({ ...connection, jobId }),
    waitForJob: (jobId: string) =>
      vi.waitFor(async () => {
        const job = await getSanityJob({ ...connection, jobId });
        expect(READY_TO_WRITE).toContain(job.status);
        return job;
      }, FILE_JOB_WORK),
    /** "Write {locale} version", for the document as it is now. */
    write: (document: StudioDocument, targetLocale = "fr-FR") =>
      writeStudioLocaleVersion({
        ...about(document),
        client: dataset.client,
        sourcePath: buildSanityDocumentSourcePath({
          ...about(document),
          documentTitle: documentDisplayName(document),
        }),
        document,
        i18nMode: i18nOf(document),
        sourceSanityLocale: SOURCE_LOCALE,
        targetSanityLocale: targetLocale,
        sourceDocumentId: about(document).documentId,
      }),
    /** "Upload ({locale})": the text that a field-level document has in a language. */
    upload: (document: StudioDocument, targetLocale = "fr-FR") =>
      importSanityTargetTranslations({
        ...about(document),
        targetLocale,
        entries: Object.fromEntries(
          [
            ...extractDocumentTextMap({
              document,
              i18nMode: "field-level",
              sourceLocale: targetLocale,
            }),
          ].map(([path, text]) => [`sanity.k.${path}`, text]),
        ),
      }),
  };
}
