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
import { expect, fn } from "storybook/test";

import { DictionaryImportResult } from "./dictionary-import-result";

const meta = {
  title: "Packages/Dictionaries/Adding words/Import result",
  component: DictionaryImportResult,
  // It sits in the corner of the window.
  parameters: { layout: "fullscreen", docs: { story: { inline: false, height: "24rem" } } },
  args: {
    fileName: "brand-terms.csv",
    summary: {
      imported: 212,
      skipped: 6,
      duplicates: 4,
      invalid: 2,
      locales: ["en-US", "de-DE"],
      skippedLines: [
        { line: 3, locale: "en-US", word: "AuthKit", reason: "already_in_dictionary" },
        { line: 9, locale: "en-US", word: "Harmonia", reason: "duplicate_in_file" },
        { line: 14, locale: "de-DE", word: "C++", reason: "invalid_characters" },
        {
          line: 27,
          locale: "de-DE",
          word: "Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft",
          reason: "too_long",
        },
        { line: 31, locale: "de-DE", word: "iPhone", reason: "already_in_dictionary" },
      ],
    },
    onDismiss: fn(),
  },
} satisfies Meta<typeof DictionaryImportResult>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Which lines were left out, and why. */
export const SomeSkipped: Story = {
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByText("Line 3")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Hide skipped" }));
    await expect(canvas.queryByText("Line 3")).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Show skipped" }));
  },
};

export const EveryWordAdded: Story = {
  args: {
    summary: {
      imported: 212,
      skipped: 0,
      duplicates: 0,
      invalid: 0,
      locales: ["en-US"],
      skippedLines: [],
    },
  },
};
