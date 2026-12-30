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
import { expect, fn, userEvent } from "storybook/test";

import { MemoryImportReport } from "./memory-import-report";
import {
  emptyImport,
  failedImport,
  finishedImport,
  previewedImport,
} from "./memory-import.fixture";

const meta = {
  title: "Packages/Memories/Reviewing imports/Report",
  component: MemoryImportReport,
  args: {
    memoryImport: previewedImport(),
    diagnostics: [],
    memory: { name: "Marketing site", localeCoverage: ["en-US", "fr-FR"] },
    canImport: true,
    canConfirm: true,
    links: {
      memory: <a href="#memory" />,
      entries: <a href="#entries" />,
      history: <a href="#history" />,
    },
    onPreview: fn(async () => undefined),
    onConfirm: fn(async () => undefined),
    onCancel: fn(async () => undefined),
    onImportCorrected: fn(async () => undefined),
    onDownloadJson: fn(async () => undefined),
    onDownloadFile: fn(async () => undefined),
    onDownloadSkipped: fn(async () => undefined),
  },
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof MemoryImportReport>;

export default meta;
type Story = StoryObj<typeof meta>;

export const MapLanguages: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Preview import" }));
    await expect(args.onPreview).toHaveBeenCalledWith({
      reviewStatus: "pending",
      conflictMode: "add",
      localeMapping: { en: "en-US", "fr-FR": "fr-FR", ja: "ja-JP" },
    });
  },
};

export const ReviewChanges: Story = {
  args: {
    memoryImport: previewedImport({
      options: { localeMapping: { en: "en-US", "fr-FR": "fr-FR", ja: null } },
    }),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Import entries" })).toBeEnabled();
  },
};

export const BackToLanguages: Story = {
  ...ReviewChanges,
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Back to languages" }));
    await expect(await canvas.findByText("Skip this language")).toBeVisible();
  },
};

export const ImportNotStarted: Story = {
  args: {
    ...ReviewChanges.args,
    onConfirm: fn(async () => {
      throw new Error("Another import into this memory is still running.");
    }),
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Import entries" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Couldn't queue the import");
  },
};

export const ReadingFile: Story = {
  args: { memoryImport: previewedImport({ status: "running", counts: null }) },
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Cancel import" }));
    await expect(args.onCancel).toHaveBeenCalled();
  },
};

const choices = {
  localeMapping: { en: "en-US", "fr-FR": "fr-FR", ja: null },
  reviewStatus: "pending",
  conflictMode: "add",
};

export const PartlyImported: Story = {
  args: { memoryImport: finishedImport({ options: choices }) },
  play: async ({ args, canvas }) => {
    await expect(canvas.getByRole("table", { name: "What to fix" })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Download skipped rows" }));
    await expect(args.onDownloadSkipped).toHaveBeenCalled();
  },
};

export const NothingImported: Story = {
  args: { memoryImport: emptyImport() },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Import corrected file" })).toBeEnabled();
  },
};

/** The corrected file shows how much of it was sent. */
export const ImportingCorrected: Story = {
  args: {
    memoryImport: emptyImport(),
    onImportCorrected: fn(() => new Promise(() => {})),
    correctedProgress: { state: "sending", sent: 0.7 },
  },
  play: async ({ canvas, canvasElement }) => {
    await userEvent.upload(
      canvasElement.querySelector<HTMLInputElement>('input[type="file"]')!,
      new File(["en,fr\n".repeat(400)], "corrected.csv"),
      { pointerEventsCheck: 0 },
    );
    await expect(await canvas.findByText("corrected.csv")).toBeInTheDocument();
    await expect(canvas.getByText(/· 70%$/)).toBeInTheDocument();
  },
};

export const FileNotReadable: Story = {
  args: {
    memoryImport: failedImport(),
    diagnostics: [
      {
        severity: "error",
        code: "missing_columns",
        message:
          "The first row must name the columns source_locale, target_locale, source_text, target_text, or hold two locale codes.",
      },
    ],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Required columns are missing")).toBeVisible();
  },
};

/** An export has a file to download instead. */
export const Exported: Story = {
  args: {
    memoryImport: finishedImport({
      operation: "export",
      sourceFilename: null,
      resultFilename: "marketing-site.csv",
      resultReady: true,
      counts: { entries: 2340 },
    }),
  },
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Download export" }));
    await expect(args.onDownloadFile).toHaveBeenCalled();
  },
};

export const ExportNotMade: Story = {
  args: {
    memoryImport: finishedImport({
      operation: "export",
      status: "failed",
      sourceFilename: null,
      resultFilename: "marketing-site.csv",
      failureCode: "export_failed",
      failureMessage: "The export file could not be written.",
      counts: null,
    }),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("The export file could not be written.")).toBeVisible();
  },
};

/** An older import without a summary, from a file with a long name and notes about its units. */
export const WorstCase: Story = {
  args: {
    memory: {
      name: "Northwind Traders marketing, storefront and help center, all markets since 2014",
      localeCoverage: [],
    },
    memoryImport: finishedImport({
      status: "partially_successful",
      format: "tmx",
      headerSrclang: "en-US",
      actorDisplayName: "Maximiliane Wolfeschlegelsteinhausenbergerdorff",
      sourceFilename:
        "northwind_traders_marketing_storefront_help_center_all_markets_export_2026-11-30_final_v2.tmx",
      sourceByteSize: 48_200_000,
      options: {
        localeMapping: { en: "en-US", fr: "fr-FR", "pt-PT": "pt-PT", "zh-Hant-TW": "zh-Hant-TW" },
        reviewStatus: "approved",
        conflictMode: "overwrite",
      },
      counts: {
        totalRead: 1_284_390,
        created: 1_190_004,
        updated: 88_120,
        variantCreated: 4_021,
        skipped: 1_200,
        warned: 1_044,
        failed: 1,
        samples: [
          {
            sourceLocale: "en-US",
            targetLocale: "zh-Hant-TW",
            sourceText: "Your cart is empty. Add something you like, and it waits here for you.",
            targetText: "您的購物車是空的。加入您喜歡的商品，它會在這裡等您。",
          },
          { sourceLocale: "en-US", targetLocale: "fr-FR", sourceText: "Pay", targetText: "Payer" },
        ],
      },
    }),
    diagnostics: [
      {
        severity: "error",
        code: "invalid_unit",
        message: "The unit has no translation.",
        unitIndex: 1_204_311,
        tuid: "storefront.checkout.payment.methods.installments.disclaimer.long_v3",
      },
      { severity: "warning", code: "x", message: "The language zh-TW was read as zh-Hant-TW." },
    ],
  },
};
