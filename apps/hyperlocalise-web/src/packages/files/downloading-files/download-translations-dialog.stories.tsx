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
import { expect, fn, screen, waitFor } from "storybook/test";

import { FailureNotice } from "@/components/ui/failure-notice";
import { StatusBadge } from "@/components/ui/status-badge";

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
  title: "Packages/Files/Downloading files/Download Translations Dialog",
  component: DownloadTranslationsDialog,
  parameters: { layout: "fullscreen" },
  args: {
    open: true,
    onOpenChange: fn(),
    sourcePaths: ["leaflet/en.json", "device/manual.json"],
    initialSourcePath: "leaflet/en.json",
    sourceLocale: "en-US",
    targetLocales: ["fr-FR", "de-DE"],
    onDownload: fn(),
  },
} satisfies Meta<typeof DownloadTranslationsDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, userEvent }) => {
    await userEvent.click(await screen.findByRole("button", { name: "Download" }));
    await expect(args.onDownload).toHaveBeenCalledWith({
      sourcePaths: ["leaflet/en.json"],
      locale: "fr-FR",
      pseudo: false,
      approvedOnly: false,
      skipUntranslatedStrings: false,
      skipUntranslatedFiles: false,
    });
  },
};
/** The project only delivers approved strings, so people can't choose the rest. */
export const DeliversApproved: Story = {
  args: { deliveryNeeds: <StatusBadge status="done">Approved</StatusBadge> },
  play: async ({ args, userEvent }) => {
    await userEvent.click(await screen.findByRole("button", { name: "Download" }));
    await expect(args.onDownload).toHaveBeenCalledWith(
      expect.objectContaining({ approvedOnly: true }),
    );
  },
};

/** 204 files and 45 languages, with paths that cannot wrap at a space. */
export const WorstCase: Story = {
  args: { sourcePaths: LONG_PATHS, initialSourcePath: LONG_PATHS[0], targetLocales: LOCALES },
  play: async ({ userEvent }) => {
    const download = await screen.findByRole("button", { name: "Download" });
    await waitFor(() =>
      expect(download.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight),
    );
    await userEvent.click(screen.getByRole("button", { name: /^Target language:/ }));
    await userEvent.click(await screen.findByRole("option", { name: /^All 45 target languages/ }));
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
  play: async ({ args, userEvent }) => {
    await userEvent.click(await screen.findByRole("button", { name: /^Target language:/ }));
    await userEvent.click(await screen.findByRole("option", { name: /^en-XC/ }));
    await expect(
      screen.getByRole("button", { name: "Target language: Pseudo-translation (en-XC)" }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Download" }));
    await expect(args.onDownload).toHaveBeenCalledWith(
      expect.objectContaining({ locale: "en-XC", pseudo: true }),
    );
  },
};
/** The project's setting did not load, so the dialog can't promise that everything is included. */
export const SettingNotLoaded: Story = { args: { deliveryUnknown: true } };

export const NotDownloaded: Story = {
  args: {
    failure: (
      <FailureNotice
        title="Couldn't download the translations"
        reason="The file is no longer in the project."
      />
    ),
  },
};

/** The zip downloaded without some of the files, so the dialog says which. */
export const ZipWithFilesLeftOut: Story = {
  args: {
    incompleteZip: {
      fileCount: 11,
      leftOut: LONG_PATHS.slice(0, 7).map((sourcePath) => ({ sourcePath, locale: "de-DE" })),
    },
  },
  play: async () => {
    await expect(await screen.findByText(/^7 files were left out/)).toBeInTheDocument();
    await expect(screen.getByRole("button", { name: "Done" })).toBeInTheDocument();
  },
};
