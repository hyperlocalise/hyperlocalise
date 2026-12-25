/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License 1.1,
 * use of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, screen, userEvent } from "storybook/test";

import { InvalidFindPatternError, type ContentEditorReplacePreview } from "./find-replace";
import { ContentEditorFindReplaceDialog } from "./find-replace-dialog";

const NONE_SKIPPED = { locked: 0, hidden: 0, approved: 0, qa: 0, sourceReview: 0 };

const PREVIEW: ContentEditorReplacePreview = {
  matches: [
    {
      externalStringId: "title",
      key: "app.title",
      sourcePath: "locales/en.json",
      sourceText: "Welcome to Acme, {name}",
      targetText: "Willkommen bei Acme, {name}",
      replacedText: "Willkommen bei Nova, {name}",
      matchCount: 1,
    },
    {
      externalStringId: "footer",
      key: "app.footer",
      sourcePath: "locales/en.json",
      sourceText: "Made by Acme",
      targetText: "Entwickelt von Acme",
      replacedText: "Entwickelt von Nova",
      matchCount: 1,
      skip: "locked",
    },
  ],
  stringCount: 2,
  matchCount: 2,
  replaceableCount: 1,
  skipped: { ...NONE_SKIPPED, locked: 1 },
  canReplace: true,
  truncated: false,
};

const meta = {
  title: "CAT/Find and Replace",
  component: ContentEditorFindReplaceDialog,
  args: {
    open: true,
    onOpenChange: fn(),
    locale: "de-DE",
    handlers: {
      scopes: ["file", "allFiles", "filtered"],
      preview: async () => PREVIEW,
      apply: async (_input, ids) => ({ replacedCount: ids.length, skipped: NONE_SKIPPED }),
    },
  },
} satisfies Meta<typeof ContentEditorFindReplaceDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {};

export const WithMatches: Story = {
  play: async () => {
    await userEvent.type(await screen.findByRole("textbox", { name: "Find" }), "Acme{Enter}");
    await expect(await screen.findByText(/app\.title/)).toBeVisible();
  },
};

/** The dialog stays open, so it says what it did and offers Undo. */
export const Replaced: Story = {
  args: {
    handlers: {
      ...meta.args.handlers,
      apply: async () => ({
        replacedCount: 1,
        skipped: { ...NONE_SKIPPED, approved: 1 },
        operationId: "replace-1",
      }),
      undo: async () => undefined,
    },
  },
  play: async () => {
    await userEvent.type(await screen.findByRole("textbox", { name: "Find" }), "Acme{Enter}");
    await userEvent.click(await screen.findByRole("button", { name: "Replace" }));
    await expect(await screen.findByText("Replaced in 1 string.")).toBeVisible();
    await expect(screen.getByRole("button", { name: "Undo" })).toBeVisible();
  },
};

export const InvalidPattern: Story = {
  args: {
    handlers: {
      ...meta.args.handlers,
      preview: async () => {
        throw new InvalidFindPatternError();
      },
    },
  },
  play: async () => {
    await userEvent.type(await screen.findByRole("textbox", { name: "Find" }), "(Acme{Enter}");
    await expect(await screen.findByRole("alert")).toBeVisible();
  },
};
