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
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { useDoneMark } from "@/components/ui/done-mark";
import { useSelectionResult } from "@/components/ui/selection-result";
import { useRemovedRow } from "@/hooks/use-removed-row";
import type { DictionaryWord } from "./dictionary-word";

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

const wordKey = (word: DictionaryWord) => word.id;

/** The word list next to the setting that shares it, as on the dictionary page. */
function WordsWithVariants({ words: initialWords, canEdit, loadError = null }: Args) {
  const [words, setWords] = useState(initialWords);
  const [shared, setShared] = useState(true);
  const removed = useRemovedRow(words, wordKey);
  const done = useDoneMark();
  const bulkResult = useSelectionResult();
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
        onRemove={(word) => {
          removed.remove(word, "Removed", { canUndo: true });
          setWords((current) => current.filter((entry) => entry.id !== word.id));
        }}
        removing={false}
        removed={removed}
        onRestore={(word) => {
          removed.clear();
          setWords((current) => [word, ...current]);
          done.show("Restored", word.word);
        }}
        restoring={false}
        done={done}
        sharedVariants={shared ? variants : null}
        onMatchCaseChange={(word, matchCase) =>
          setWords((current) =>
            current.map((entry) => (entry.id === word.id ? { ...entry, matchCase } : entry)),
          )
        }
        matchCasePending={false}
        moveLocales={["de-DE", "fr-FR"]}
        onBulkDelete={async (ids) => {
          const deleted = words.filter((entry) => ids.includes(entry.id));
          setWords((current) => current.filter((entry) => !ids.includes(entry.id)));
          bulkResult.show({
            title: `Removed ${ids.length} words from en-US`,
            action: {
              label: "Undo",
              onClick: () => {
                bulkResult.clear();
                setWords((current) => [...deleted, ...current]);
              },
            },
          });
        }}
        onBulkMove={async () => {}}
        bulkPending={null}
        bulkResult={bulkResult}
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
  title: "Packages/Dictionaries/Editing dictionaries/Words",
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

/** A removed word stays where it was, so Undo is where people just clicked. */
export const WordJustRemoved: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Remove Hyper Localise" }));
    await waitFor(() => expect(canvas.getByText("Removed")).toBeVisible());
    await expect(canvas.getAllByRole("listitem")[2]).toHaveTextContent("Hyper Localise");
  },
};

/** Undo puts the word back and says so on it. */
export const WordRestored: Story = {
  play: async (context) => {
    const { canvas, userEvent } = context;
    await WordJustRemoved.play?.(context);
    await userEvent.click(canvas.getByRole("button", { name: "Undo removing Hyper Localise" }));
    await waitFor(() => expect(canvas.getByText("Restored")).toBeVisible());
  },
};

/** What happened to the selected words, and the way back, in the bar people used. */
export const SelectedWordsDeleted: Story = {
  args: Table.args,
  play: async (context) => {
    const { canvas, userEvent } = context;
    await SelectedRows.play?.(context);
    await userEvent.click(canvas.getByRole("button", { name: "Delete" }));
    const bar = within(canvas.getByRole("toolbar", { name: "Actions for selected rows" }));
    await expect(bar.getByText("Removed 4 words from en-US")).toBeInTheDocument();
    await expect(bar.getByRole("button", { name: "Undo" })).toBeInTheDocument();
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
