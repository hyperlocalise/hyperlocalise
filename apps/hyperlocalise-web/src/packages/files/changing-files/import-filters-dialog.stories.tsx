"use client";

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
import { expect, fn, screen, userEvent, within } from "storybook/test";

import { FailureNotice } from "@/components/ui/failure-notice";
import {
  defaultRepositorySourceFileImportSettings,
  normalizeImportSettings,
  type RepositorySourceFileImportSettings,
} from "@/lib/projects/files/source-file-import-settings-schema";

import { ImportFiltersDialog } from "./import-filters-dialog";

const saved = (settings: Partial<RepositorySourceFileImportSettings>) =>
  normalizeImportSettings({ ...defaultRepositorySourceFileImportSettings(), ...settings });

const meta = {
  title: "Packages/Files/Changing files/Import Filters Dialog",
  component: ImportFiltersDialog,
  parameters: { layout: "fullscreen" },
  args: {
    open: true,
    onOpenChange: fn(),
    sourcePath: "locales/en.json",
    settings: saved({}),
    onSave: fn(),
  },
} satisfies Meta<typeof ImportFiltersDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

const save = () => userEvent.click(screen.getByRole("button", { name: "Save" }));

export const Json: Story = {
  play: async ({ args }) => {
    const keys = await screen.findByRole("textbox", { name: "Import only" });
    // A new line stays while people type the next one.
    await userEvent.type(keys, "messages.*{Enter}*.text");
    await expect(keys).toHaveValue("messages.*\n*.text");
    await save();
    await expect(args.onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        json: expect.objectContaining({ keyPaths: ["messages.*", "*.text"] }),
      }),
    );
  },
};

export const Html: Story = {
  args: {
    sourcePath: "emails/welcome.html",
    settings: saved({
      html: {
        excludedElements: ["nav"],
        excludedAttributes: [],
        metaNames: ["preheader"],
        icuSubfilter: true,
      },
    }),
  },
  play: async ({ args }) => {
    const tags = await screen.findByRole("textbox", { name: "Skip tags" });
    await userEvent.type(tags, "{Enter}<h1>");
    await save();
    await expect(await screen.findByText(/“<h1>” is not a name/)).toBeInTheDocument();
    await expect(screen.getByText("Check Skip tags.")).toBeInTheDocument();
    await expect(args.onSave).not.toHaveBeenCalled();
  },
};

export const Excel: Story = {
  args: {
    sourcePath: "strings/app.xlsx",
    settings: saved({ excel: { columns: { source: 2, targets: { "fr-FR": 3 } } } }),
  },
  play: async ({ args }) => {
    const dialog = within(await screen.findByRole("dialog"));
    const source = await dialog.findByRole("textbox", { name: "Source column" });
    await expect(source).toHaveValue("C");
    await userEvent.type(dialog.getByRole("textbox", { name: "Key column" }), "a");
    await userEvent.click(dialog.getByRole("button", { name: "Target columns: Add language" }));
    await userEvent.click(await screen.findByRole("option", { name: /de-DE/ }));
    await save();
    await expect(
      await dialog.findByText("Enter a column from A to IV for German (Germany)."),
    ).toBeInTheDocument();
    await userEvent.type(
      dialog.getByRole("textbox", { name: "Column for German (Germany)" }),
      "aa",
    );
    await userEvent.click(
      dialog.getByRole("checkbox", {
        name: "Translate the text printed at the top and bottom of each page",
      }),
    );
    await save();
    await expect(args.onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        excel: expect.objectContaining({
          columns: expect.objectContaining({
            identifier: 0,
            source: 2,
            targets: { "fr-FR": 3, "de-DE": 26 },
          }),
          headersFooters: true,
        }),
      }),
    );
  },
};

export const ExcelSheets: Story = {
  args: {
    sourcePath: "strings/app.xlsx",
    settings: saved({ excel: { columns: {}, skippedSheets: ["Release notes"] } }),
    sheets: { names: ["App", "Emails", "Release notes"] },
  },
  play: async ({ args }) => {
    const dialog = within(await screen.findByRole("dialog"));
    const all = await dialog.findByRole("checkbox", { name: "All sheets" });
    await expect(all).toBePartiallyChecked();
    await expect(dialog.getByRole("checkbox", { name: "Release notes" })).not.toBeChecked();
    await userEvent.click(all);
    await expect(all).toBeChecked();
    await expect(dialog.getByRole("checkbox", { name: "Release notes" })).toBeChecked();
    await userEvent.click(all);
    await save();
    await expect(await dialog.findByText("Choose at least one sheet.")).toBeInTheDocument();
    await expect(args.onSave).not.toHaveBeenCalled();
    await userEvent.click(dialog.getByRole("checkbox", { name: "Emails" }));
    await expect(all).toBePartiallyChecked();
    await save();
    await expect(args.onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        excel: expect.objectContaining({ skippedSheets: ["App", "Release notes"] }),
      }),
    );
  },
};

export const PowerPoint: Story = {
  args: { sourcePath: "decks/launch.pptx", settings: saved({}) },
  play: async ({ args }) => {
    await userEvent.click(
      await screen.findByRole("checkbox", {
        name: "Translate the alternative text of pictures, shapes, charts and tables",
      }),
    );
    await save();
    await expect(args.onSave).toHaveBeenCalledWith(
      expect.objectContaining({ office: { altText: true } }),
    );
  },
};

export const ExcelSheetsNotLoaded: Story = {
  args: {
    sourcePath: "strings/app.xlsx",
    settings: saved({ excel: { columns: {}, skippedSheets: ["Release notes"] } }),
    sheets: {
      names: null,
      loadFailure: { reason: "The file could not be read.", retrying: false, onRetry: fn() },
    },
  },
  play: async ({ args }) => {
    await expect(await screen.findByText("Couldn't load the sheets")).toBeInTheDocument();
    // The sheets that were saved stay as they were.
    await save();
    await expect(args.onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        excel: expect.objectContaining({ skippedSheets: ["Release notes"] }),
      }),
    );
  },
};

export const ExcelSheetsLoading: Story = {
  args: { sourcePath: "strings/app.xlsx", sheets: { names: null } },
};

export const LongTexts: Story = {
  args: {
    sourcePath: "strings/app.xlsx",
    sheets: {
      names: [
        "Applications.customer-portal.regulatory.medical-devices.instructions-for-use",
        ...Array.from({ length: 24 }, (_, index) => `Bildschirmbezeichnungen ${index + 1}`),
      ],
    },
    settings: saved({
      excel: {
        firstLineContainsHeader: false,
        columns: {
          identifier: 0,
          source: 255,
          targets: {
            "zh-Hant-HK": 27,
            "sr-Latn-BA": 100,
            "es-419": 3,
            "ar-EG": 4,
            haw: 5,
            "pt-BR": 6,
          },
        },
      },
    }),
  },
};

export const ManyKeys: Story = {
  args: {
    settings: saved({
      json: {
        keyPaths: Array.from({ length: 14 }, (_, index) => `screens.${index}.**`),
        excludeKeyPaths: [
          "applications.customer-portal.regulatory.medical-devices.instructions-for-use.internal.**",
        ],
        contextFields: ["description"],
        characterLimitFields: ["maxLength"],
        htmlSubfilter: true,
        icuSubfilter: true,
      },
    }),
  },
};

export const NotSaved: Story = {
  args: { failure: <FailureNotice title="Couldn't save the import filters" /> },
};

export const NotSupported: Story = { args: { sourcePath: "locales/en.po" } };

export const Loading: Story = { args: { settings: null } };

export const NotLoaded: Story = {
  args: {
    settings: null,
    loadFailure: {
      reason: "The file is no longer in the project.",
      retrying: false,
      onRetry: fn(),
    },
  },
};
