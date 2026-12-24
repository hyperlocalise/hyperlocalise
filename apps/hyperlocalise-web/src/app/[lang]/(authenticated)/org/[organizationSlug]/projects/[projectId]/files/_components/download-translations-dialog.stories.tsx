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
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, screen, waitFor } from "storybook/test";

import { DownloadTranslationsDialog } from "./download-translations-dialog";

const LOCALES = [
  "ar-SA",
  "bg-BG",
  "ca-ES-valencia",
  "cs-CZ",
  "da-DK",
  "de-AT",
  "de-CH",
  "de-DE",
  "el-GR",
  "en-AU",
  "en-GB",
  "es-419",
  "es-ES",
  "es-MX",
  "et-EE",
  "fi-FI",
  "fr-BE",
  "fr-CA",
  "fr-CH",
  "fr-FR",
  "he-IL",
  "hi-IN",
  "hr-HR",
  "hu-HU",
  "id-ID",
  "it-IT",
  "ja-JP",
  "ko-KR",
  "lt-LT",
  "lv-LV",
  "nb-NO",
  "nl-NL",
  "pl-PL",
  "pt-BR",
  "pt-PT",
  "ro-RO",
  "sr-Latn-RS",
  "sv-SE",
  "th-TH",
  "tr-TR",
  "uk-UA",
  "vi-VN",
  "zh-Hans-CN",
  "zh-Hant-HK",
  "zh-Hant-TW",
];

const LONG_PATHS = [
  "apps/patient-portal/src/features/medication-reminders/translations/en/notification-preferences.json",
  "en.json",
  "docs/Q3 Board Deck — FINAL (revised) v12 [approved by legal].docx",
  "marketing/카탈로그/2026년-겨울-캠페인.yaml",
  ...Array.from({ length: 200 }, (_, index) => `modules/module-${index + 1}/locales/en.json`),
];

const meta = {
  title: "App/Files/Download translations",
  component: DownloadTranslationsDialog,
  parameters: { layout: "fullscreen" },
  args: {
    open: true,
    onOpenChange: () => undefined,
    organizationSlug: "acme",
    projectId: "project_1",
    sourcePaths: ["leaflet/en.json", "device/manual.json"],
    initialSourcePath: "leaflet/en.json",
    sourceLocale: "en-US",
    targetLocales: ["fr-FR", "de-DE"],
    deliveryRequirement: "two_reviews",
  },
} satisfies Meta<typeof DownloadTranslationsDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const TwoReviews: Story = {};
export const OneReview: Story = { args: { deliveryRequirement: "one_review" } };
export const ApprovedOnly: Story = { args: { deliveryRequirement: "approved" } };
export const AnyTime: Story = { args: { deliveryRequirement: "any" } };

/** 204 files and 45 languages, with paths that cannot wrap at a space. */
export const WorstCase: Story = {
  args: { sourcePaths: LONG_PATHS, initialSourcePath: LONG_PATHS[0], targetLocales: LOCALES },
  play: async ({ userEvent }) => {
    const download = await screen.findByRole("button", { name: "Download" });
    await waitFor(() =>
      expect(download.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight),
    );
    await userEvent.click(screen.getByRole("button", { name: /^Target locale:/ }));
    await userEvent.click(await screen.findByRole("option", { name: /^All 45 target locales/ }));
    await userEvent.click(screen.getByRole("button", { name: /^Source files:/ }));
    // Typing finds a file by its end, and the numbers follow what is chosen.
    await userEvent.keyboard("module-200");
    await userEvent.click(await screen.findByRole("option", { name: /module-200/ }));
    await waitFor(() => expect(screen.getByText("90 files in one zip")).toBeInTheDocument());
  },
};
export const OneFileOneLanguage: Story = {
  args: { sourcePaths: ["en.json"], initialSourcePath: "en.json", targetLocales: ["fr-FR"] },
};
export const NoLanguages: Story = { args: { targetLocales: [] } };
/** Changed source text for testing layouts, in one of four pseudo-locales. */
export const PseudoTranslation: Story = {
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole("button", { name: /^Target locale:/ }));
    await userEvent.click(await screen.findByRole("option", { name: /^en-XC/ }));
    await expect(
      screen.getByRole("button", { name: "Target locale: Pseudo-translation (en-XC)" }),
    ).toBeInTheDocument();
  },
};
/** The project's setting did not load, so the dialog can't promise that everything is included. */
export const SettingNotLoaded: Story = { args: { deliveryRequirement: "unknown" } };

/** The zip downloaded without some of the files, so the dialog says which. */
export const ZipWithFilesLeftOut: Story = {
  args: { deliveryRequirement: "any", sourcePaths: LONG_PATHS.slice(0, 9) },
  beforeEach: () => {
    const { fetch } = globalThis;
    const build = {
      id: "build_1",
      status: "finished",
      fileCount: 11,
      skipped: LONG_PATHS.slice(0, 7).map((sourcePath) => ({
        sourcePath,
        locale: "de-DE",
        reason: "file_untranslated",
      })),
      failures: [],
    };
    globalThis.fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (!url.includes("/translations/builds")) return fetch(input, init);
      return url.endsWith("/download")
        ? new Response("zip")
        : Response.json({ build }, { status: init?.method === "POST" ? 202 : 200 });
    };
    return () => {
      globalThis.fetch = fetch;
    };
  },
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole("button", { name: /^Target locale:/ }));
    await userEvent.click(await screen.findByRole("option", { name: /^All 2 target locales/ }));
    await userEvent.click(screen.getByRole("button", { name: "Download" }));
    await expect(
      await screen.findByText(/^7 files were left out/, undefined, { timeout: 5000 }),
    ).toBeInTheDocument();
    await expect(screen.getByRole("button", { name: "Done" })).toBeInTheDocument();
  },
};
