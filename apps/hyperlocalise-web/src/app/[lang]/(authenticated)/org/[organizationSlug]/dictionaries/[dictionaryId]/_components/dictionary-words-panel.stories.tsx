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
import { useState, type ComponentProps } from "react";
import { expect, screen, userEvent, within } from "storybook/test";

import type { DictionaryWord } from "@/lib/spellcheck-dictionary/client";

import { DictionaryVariantsPanel } from "./dictionary-variants-panel";
import { DictionaryWordsPanel } from "./dictionary-words-panel";

const WORDS: DictionaryWord[] = [
  ["AuthKit", false],
  ["iPhone", true],
  ["Hyper Localise", true],
  ["Node.js", false],
  ["AT&T", false],
].map(([word, matchCase], index) => ({
  id: `word-${index}`,
  locale: "en-US",
  word: String(word),
  matchCase: Boolean(matchCase),
  source: "manual",
  createdBy: { userId: "user-1", name: "Mai Tran" },
  createdAt: "2026-01-05T00:00:00.000Z",
}));

/** The word list next to the setting that shares it, as on the dictionary page. */
function WordsWithVariants({ words: initialWords, canEdit, loadError = null }: Args) {
  const [words, setWords] = useState(initialWords);
  const [shared, setShared] = useState(true);
  const variants = ["en-AU", "en-GB"];

  return (
    <div className="grid gap-8 p-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <DictionaryWordsPanel
        locale="en-US"
        words={words}
        total={words.length}
        localeTotal={words.length}
        loading={false}
        loadError={loadError}
        canEdit={canEdit}
        query=""
        sort="az"
        onQueryChange={() => {}}
        onSortChange={() => {}}
        onRemove={() => {}}
        removing={false}
        sharedVariants={shared ? variants : null}
        onMatchCaseChange={(word, matchCase) =>
          setWords((current) =>
            current.map((entry) => (entry.id === word.id ? { ...entry, matchCase } : entry)),
          )
        }
        matchCasePending={false}
        moveLocales={["de-DE", "fr-FR"]}
        onBulkDelete={async () => {}}
        onBulkMove={async () => {}}
        bulkPending={null}
        hasMore={false}
        loadingMore={false}
        pageSize={100}
        onLoadMore={() => {}}
      />
      <DictionaryVariantsPanel
        groups={[{ key: "en-Latn", base: "en-US", variants, shared }]}
        canEdit={canEdit}
        pending={false}
        onChange={(_base, next) => setShared(next)}
      />
    </div>
  );
}

type Args = {
  words: DictionaryWord[];
  canEdit: boolean;
  loadError?: ComponentProps<typeof DictionaryWordsPanel>["loadError"];
};

const meta = {
  title: "App/Dictionaries/Words",
  component: WordsWithVariants,
  parameters: { layout: "fullscreen" },
  args: { words: WORDS, canEdit: true },
} satisfies Meta<typeof WordsWithVariants>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Grid: Story = {};

export const WordDetails: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: /iPhone.*Match case/ }),
    );
    await expect(await screen.findByRole("switch", { name: "Match case" })).toBeChecked();
  },
};

export const Table: Story = {
  args: {
    words: Array.from({ length: 40 }, (_, index) => ({
      ...WORDS[index % WORDS.length]!,
      id: `word-${index}`,
      word: `${WORDS[index % WORDS.length]!.word}${index}`,
    })),
  },
};

export const SelectedRows: Story = {
  args: Table.args,
  play: async ({ canvas, userEvent }) => {
    // The first checkbox selects every word shown.
    const rows = await canvas.findAllByRole("checkbox");
    await userEvent.click(rows[1]!);
    await userEvent.keyboard("{Shift>}");
    await userEvent.click(rows[4]!);
    await userEvent.keyboard("{/Shift}");
    const bar = within(canvas.getByRole("toolbar", { name: "Actions for selected rows" }));
    await expect(bar.getByText("4 selected")).toBeInTheDocument();
  },
};

/** The words failed to load, which is not the same as a locale without words. */
export const LoadFailed: Story = {
  args: { words: [], loadError: { more: false, retrying: false, onRetry: () => {} } },
};

/** The words that did load stay when the next page fails. */
export const LoadMoreFailed: Story = {
  args: { loadError: { more: true, retrying: false, onRetry: () => {} } },
};

export const ReadOnly: Story = { args: { canEdit: false } };
