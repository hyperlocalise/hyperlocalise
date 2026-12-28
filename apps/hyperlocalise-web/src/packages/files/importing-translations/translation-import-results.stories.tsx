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
import { expect } from "storybook/test";

import {
  TranslationImportResults,
  TranslationImportsTitleIcon,
  type TranslationImportResult,
} from "./translation-import-results";

const RESULT: TranslationImportResult = {
  key: "fr",
  sourcePath: "checkout/acme-checkout.xliff",
  locale: "fr-FR",
  importId: "file_fr",
  startError: null,
  state: { status: "queued" },
};

const meta = {
  title: "Packages/Files/Importing translations/Translation Import Results",
  component: TranslationImportResults,
  parameters: { layout: "padded" },
  args: {
    results: [
      RESULT,
      {
        ...RESULT,
        key: "de",
        locale: "de-DE",
        state: {
          status: "imported",
          imported: 1284,
          unchanged: 97,
          empty: 12,
          unmatched: 31,
          hidden: 4,
          locked: 9,
          equalToSource: 18,
          keptApproved: 206,
          qaMustFix: 7,
        },
      },
      {
        ...RESULT,
        key: "es",
        locale: "es-419",
        state: { status: "failed", error: "file_not_utf8" },
      },
    ],
    renderEditorLink: ({ locale }) => <a href={`#${locale}`} />,
  },
} satisfies Meta<typeof TranslationImportResults>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Skipped strings of every kind count together. */
export const EveryState: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/1,284 imported/)).toBeVisible();
    await expect(canvas.getAllByRole("link", { name: /Open in editor/ })).toHaveLength(1);
  },
};

/** The mark beside the title of the dialog. */
export const TitleIcons: Story = {
  render: () => (
    <>
      <TranslationImportsTitleIcon phase="working" />
      <TranslationImportsTitleIcon phase="done" />
      <TranslationImportsTitleIcon phase="failed" />
    </>
  ),
};
