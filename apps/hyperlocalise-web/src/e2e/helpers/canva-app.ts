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

import {
  applyTranslationsToDesign,
  extractDesignContent,
} from "../../../../canva-app/src/intents/design_editor/design-content";
import {
  bindCanvaProject,
  collectAndGenerateCanvaLocaleJobs,
  collectCanvaDesign,
  fetchCanvaLocaleStatuses,
  generateCanvaLocaleJob,
  HyperlocaliseClientError,
  pullCanvaLocalePages,
  waitForCanvaJobs,
} from "../../../../canva-app/src/intents/design_editor/hyperlocalise-client";
import { type CanvaPage, openCanvaDesign } from "../plugins/canva-design";

/**
 * Our app in an open Canva design, for one signed-in person. It makes the app's requests in the
 * app's order (`app.tsx`), with its own client and design code. Only the buttons are left out.
 */
export function openCanvaApp(
  design: { token: string; title: string; pages: CanvaPage[] },
  accessToken: string,
  sourceLocale = "en-US",
) {
  const connection = { auth: { accessToken }, designToken: design.token };

  /** Text that shows a translation is sent as the source text it came from. */
  async function extract(pageIndices: number[]) {
    const sourcePages = await pullCanvaLocalePages({ ...connection, locale: sourceLocale }).then(
      ({ pages }) => pages,
      (error: unknown) => {
        if (
          error instanceof HyperlocaliseClientError &&
          error.code === "canva_design_not_collected"
        ) {
          return [];
        }
        throw error;
      },
    );
    openCanvaDesign(design.pages);
    return (await extractDesignContent(pageIndices, sourcePages)).segments;
  }

  const everyPage = () => design.pages.map((_page, index) => index);

  return {
    chooseProject: (projectId: string) => bindCanvaProject({ auth: { accessToken }, projectId }),

    /** Uploads these pages, all by default, and returns the path of each page's file. */
    async upload(pageIndices = everyPage()) {
      const { pages } = await collectCanvaDesign({
        ...connection,
        designTitle: design.title,
        segments: await extract(pageIndices),
      });
      return pages.map(({ sourcePath }) => sourcePath);
    },

    /** Translates the uploaded pages with AI and waits for the result. */
    async translate(locale: string) {
      const { jobIds } = await generateCanvaLocaleJob({ ...connection, locale });
      await waitForCanvaJobs({ auth: { accessToken }, jobIds });
    },

    /** Uploads and translates in one step, as Translate does for a design not yet uploaded. */
    async uploadAndTranslate(locale: string) {
      const { jobIds } = await collectAndGenerateCanvaLocaleJobs({
        ...connection,
        designTitle: design.title,
        locale,
        segments: await extract(everyPage()),
      });
      await waitForCanvaJobs({ auth: { accessToken }, jobIds });
    },

    /** Where a language stands. */
    async status(locale: string) {
      const { locales } = await fetchCanvaLocaleStatuses(connection);
      return locales.find((entry) => entry.locale === locale);
    },

    /** Writes a language onto the design. */
    async apply(locale: string) {
      const { pages } = await pullCanvaLocalePages({ ...connection, locale });
      openCanvaDesign(design.pages);
      return applyTranslationsToDesign(pages);
    },
  };
}
