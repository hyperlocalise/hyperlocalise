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
import { expect, fn, userEvent } from "storybook/test";

import { ContentEditorTmSearchBody } from "./tm-search";
import { ContentEditorTmSearchContext, type ContentEditorTmSearch } from "./tm-search-context";

const found: ContentEditorTmSearch = {
  search: async () => ({
    translationMemoryEntries: [
      {
        id: "entry",
        memoryName: "Product memory",
        sourceText: "Save your changes",
        targetText: "Speichere deine Änderungen",
        sourceLocale: "en",
        targetLocale: "de",
        updatedAt: "2026-12-03T10:00:00.000Z",
        modifiedByName: "Ada Lovelace",
        needsReview: true,
      },
    ],
    glossaryTerms: [
      {
        conceptId: "changes",
        glossaryId: "glossary-product",
        glossaryName: "Product terms",
        sourceTerm: "changes",
        targetTerm: "Modifikationen",
        forbidden: true,
      },
    ],
    translatedStrings: [
      {
        translationKeyId: "settings.changes",
        key: "settings.changes",
        sourceText: "Discard changes",
        targetText: "Änderungen verwerfen",
        updatedAt: "2026-12-01T10:00:00.000Z",
      },
    ],
  }),
};
const nothing: ContentEditorTmSearch = {
  search: async () => ({ translationMemoryEntries: [], glossaryTerms: [], translatedStrings: [] }),
};
const broken: ContentEditorTmSearch = { search: () => Promise.reject(new Error("offline")) };

const meta = {
  title: "Packages/Content editor/Reusing translations/Memory Search",
  component: ContentEditorTmSearchBody,
  args: { onInsert: fn() },
} satisfies Meta<typeof ContentEditorTmSearchBody>;

export default meta;
type Story = StoryObj<typeof meta>;

const story = (search: ContentEditorTmSearch, result: RegExp): Story => ({
  render: (args) => (
    <ContentEditorTmSearchContext value={search}>
      <ContentEditorTmSearchBody {...args} />
    </ContentEditorTmSearchContext>
  ),
  play: async ({ canvas }) => {
    await userEvent.type(canvas.getByLabelText("Word or phrase"), "changes{Enter}");
    await expect((await canvas.findAllByText(result))[0]).toBeVisible();
  },
});

export const Results: Story = story(found, /Product memory/);

export const NoResults: Story = story(nothing, /changes/);

export const Failed: Story = story(broken, /Couldn't/);
