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

import { shownLocaleByPage } from "../../../../figma-plugin/src/applied-page-locale";
import { buildApplySourceByKey } from "../../../../figma-plugin/src/apply-translations";
import { remapExtractedSegmentsToSource } from "../../../../figma-plugin/src/extract-source";
import {
  collectFigmaPage,
  createFigmaJob,
  fetchFigmaLocaleStatusesFromApi,
  type FigmaResourceAuth,
  generateFigmaLocaleJob,
  getFigmaJob,
  isFigmaPageJobPayload,
  pullFigmaSourcePage,
  pullFigmaTranslations,
} from "../../../../figma-plugin/src/hyperlocalise-client";
import { summarizeLanguageStatus } from "../../../../figma-plugin/src/language-status";
import { pickTranslationsForLocale } from "../../../../figma-plugin/src/locale-map";
import {
  DEFAULT_PSEUDO_OPTIONS,
  type PseudoOptions,
} from "../../../../figma-plugin/src/pseudo-localize";
import { selectedPagesShowSourceLocale } from "../../../../figma-plugin/src/settings";
import {
  DEFAULT_UPLOAD_OPTIONS,
  type UploadOptions,
} from "../../../../figma-plugin/src/upload-options";
import { variablePageName } from "../../../../figma-plugin/src/variables-model";
import { E2E_BASE_URL } from "../constants";
import {
  askFigma,
  type FigmaFile,
  type FigmaPage,
  type FigmaVariableCollection,
} from "../plugins/figma-app";

/**
 * The Figma plugin's window in an open file, for one signed-in person and one project. It makes the
 * plugin's requests in the plugin's order (`store/translate-actions.ts` and
 * `store/variables-actions.ts`), with its own client and canvas code. Only the window's buttons are left out.
 */
export function openFigmaPlugin(
  file: FigmaFile,
  auth: FigmaResourceAuth,
  projectId: string,
  sourceLocale = "en-US",
) {
  const connection = { appUrl: E2E_BASE_URL, auth, projectId };

  async function extract(page: FigmaPage, uploadOptions?: UploadOptions) {
    return askFigma(
      file,
      { type: "extract", pageId: page.id, preserveFormatting: false, uploadOptions },
      "extracted",
    );
  }

  /** Where each language of the project stands on each of these pages. */
  async function readLocales(pages: FigmaPage[]) {
    const { locales } = await fetchFigmaLocaleStatusesFromApi({
      ...connection,
      fileKey: file.fileKey,
      pageIds: pages.map(({ id }) => id),
    });
    return locales;
  }

  return {
    /** Whether the plugin offers Upload for this page. */
    async canUpload(page: FigmaPage) {
      const { pages } = await askFigma(file, { type: "boot" }, "ready");
      return selectedPagesShowSourceLocale(
        shownLocaleByPage(pages, {}, projectId),
        [page.id],
        sourceLocale,
      );
    },

    async upload(page: FigmaPage, options: Partial<UploadOptions> = {}) {
      const uploadOptions = { ...DEFAULT_UPLOAD_OPTIONS, ...options };
      const { segments, file: info } = await extract(page, uploadOptions);
      return collectFigmaPage({
        ...connection,
        fileKey: info.fileKey,
        pageId: page.id,
        fileName: info.fileName,
        pageName: info.pageName,
        segments,
        labels: uploadOptions.labels,
        keepApprovedTranslations: uploadOptions.keepApprovedTranslations,
      });
    },

    /** Starts AI translation of an uploaded page or collection, and returns the job. */
    async translate(page: Pick<FigmaPage, "id">, targetLocales: string[]) {
      const { jobId } = await generateFigmaLocaleJob({
        ...connection,
        fileKey: file.fileKey,
        pageId: page.id,
        sourceLocale,
        targetLocales,
      });
      return jobId;
    },

    /** Uploads and translates a page in one step, as Translate does for a page not yet uploaded. */
    async uploadAndTranslate(page: FigmaPage, targetLocales: string[]) {
      const { segments, file: info } = await extract(page);
      const { jobId } = await createFigmaJob({
        ...connection,
        fileKey: info.fileKey,
        pageId: page.id,
        fileName: info.fileName,
        pageName: info.pageName,
        sourceLocale,
        targetLocales,
        segments,
        generate: true,
      });
      return jobId;
    },

    readJob: (jobId: string) => getFigmaJob({ ...connection, jobId }),

    /** Where a language stands on each of these pages. */
    async statuses(pages: FigmaPage[], locale: string) {
      const locales = await readLocales(pages);
      const found = locales.find((entry) => entry.locale === locale)?.pages ?? [];
      return pages.map(({ id }) => found.find((page) => page.pageId === id)?.status);
    },

    /** What the plugin's list of languages says for these selected pages, by language. */
    async languages(pages: FigmaPage[]) {
      const pageIds = pages.map(({ id }) => id);
      const locales = await readLocales(pages);
      return Object.fromEntries(
        locales.map((entry) => [entry.locale, summarizeLanguageStatus(entry, pageIds).label]),
      );
    },

    /**
     * Writes accented, longer text onto a copy of a page. Returns the copy, and the names of the
     * layers whose text no longer fits.
     */
    async pseudoLocalize(page: FigmaPage, options: Partial<PseudoOptions> = {}) {
      const { copyPageName, count, overflowNodeIds } = await askFigma(
        file,
        {
          type: "pseudo-localize",
          pageId: page.id,
          sourceLocale,
          options: { ...DEFAULT_PSEUDO_OPTIONS, ...options },
          sampleValues: {},
        },
        "pseudo-localized",
      );
      return {
        copy: file.pages().find(({ name }) => name === copyPageName)!,
        count,
        tooLong: overflowNodeIds.map((id) => file.find(id)?.name),
      };
    },

    /** Writes a language onto a page, or onto a copy of it, and returns the page it wrote to. */
    async apply(
      page: FigmaPage,
      locale: string,
      target: "original" | "copy" = "original",
      sampleValues: Record<string, string> = {},
    ) {
      const place = { ...connection, fileKey: file.fileKey, pageId: page.id };
      const source = await pullFigmaSourcePage({ ...place, locale: sourceLocale });
      let translations: Record<string, string> | undefined;
      if (locale === sourceLocale) {
        translations = Object.fromEntries(
          source.entries.map(({ key, source: text }) => [key, text]),
        );
      } else {
        const pulled = await pullFigmaTranslations({ ...place, locale });
        translations = pickTranslationsForLocale(
          isFigmaPageJobPayload(pulled) ? pulled.translationsByLocale : pulled,
          locale,
        );
      }
      if (!translations) {
        throw new Error("No translations for the selected language.");
      }
      let canvasPageId = page.id;
      if (target === "copy") {
        const copy = await askFigma(
          file,
          { type: "locale-copy", pageId: page.id, locale, localeLabel: locale },
          "locale-copy-ready",
        );
        canvasPageId = copy.copyPageId;
      }
      const { segments } = await askFigma(
        file,
        { type: "extract", pageId: canvasPageId, preserveFormatting: false, wholePage: true },
        "extracted",
      );
      await askFigma(
        file,
        {
          type: "apply",
          pageId: canvasPageId,
          translations,
          sourceByKey: buildApplySourceByKey(remapExtractedSegmentsToSource(segments, source)),
          projectId,
          preserveFormatting: false,
          format: { locale, sampleValues, placeholders: target === "copy" },
        },
        "applied",
      );
      return file.find(canvasPageId) as FigmaPage;
    },

    /** The collections the plugin's Variables tab offers. */
    async listVariables() {
      const answer = await askFigma(file, { type: "variables-list" }, "variables-listed");
      return answer.collections;
    },

    /** Sends the text of a variable collection, which becomes a file of its own. */
    async sendVariables({ id }: FigmaVariableCollection) {
      const { collection, segments } = await askFigma(
        file,
        { type: "variables-extract", collectionId: id, uploadOptions: DEFAULT_UPLOAD_OPTIONS },
        "variables-extracted",
      );
      return collectFigmaPage({
        ...connection,
        fileKey: file.fileKey,
        pageId: id,
        fileName: file.root.name,
        pageName: variablePageName(collection.name),
        segments,
        labels: DEFAULT_UPLOAD_OPTIONS.labels,
        keepApprovedTranslations: DEFAULT_UPLOAD_OPTIONS.keepApprovedTranslations,
      });
    },

    /** Writes each language into a mode of a collection, and returns what the plugin did. */
    async syncVariables({ id }: FigmaVariableCollection, locales: string[]) {
      const place = { ...connection, fileKey: file.fileKey, pageId: id };
      const source = await pullFigmaSourcePage({ ...place, locale: sourceLocale });
      if (source.needsReupload || source.entries.length === 0) {
        throw new Error("The collection was never sent.");
      }
      const translationsByLocale: Record<string, Record<string, string>> = {};
      for (const locale of locales) {
        // The plugin counts a language that has nothing to pull yet as one without translations.
        const pulled = await pullFigmaTranslations({ ...place, locale }).catch(() => ({}));
        translationsByLocale[locale] =
          pickTranslationsForLocale(
            isFigmaPageJobPayload(pulled) ? pulled.translationsByLocale : pulled,
            locale,
          ) ?? {};
      }
      const { result } = await askFigma(
        file,
        { type: "variables-sync", collectionId: id, translationsByLocale },
        "variables-synced",
      );
      return result;
    },
  };
}
