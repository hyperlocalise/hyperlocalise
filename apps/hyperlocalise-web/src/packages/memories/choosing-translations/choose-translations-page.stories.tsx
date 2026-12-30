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
import { expect, fn, waitFor } from "storybook/test";

import { ChooseTranslationsPage } from "./choose-translations-page";
import { KEEP_ALL } from "./differing-texts";
import {
  differingSummary,
  differingTexts,
  openText,
  saveText,
  worstCaseTexts,
} from "./differing-texts.fixture";
import { ChoosingStore } from "./store/choosing-store";

function startedStore() {
  const store = new ChoosingStore();
  store.start();
  return store;
}

const meta = {
  title: "Packages/Memories/Choosing translations/Page",
  component: ChooseTranslationsPage,
  parameters: { layout: "padded" },
  args: {
    memory: { name: "Product UI", canReview: true },
    texts: differingTexts,
    summary: differingSummary,
    language: null,
    onLanguageChange: fn(),
    isRetrying: false,
    onRetry: fn(),
    hasMore: false,
    onLoadMore: fn(),
    isOutdated: (): boolean => false,
    memoryLink: <a href="#memory" />,
    onDecide: fn(async () => ({ archived: 1, archivedAt: "2026-12-30T01:00:00.123456Z" })),
    onUndo: fn(async () => null),
    onArchiveDrafts: fn(async () => ({ archived: 2, archivedAt: "2026-12-30T01:00:00.123456Z" })),
    onReload: fn(async () => {}),
  },
} satisfies Meta<typeof ChooseTranslationsPage>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The first screen: one button for the texts where only drafts differ. */
export const EasyPart: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await expect(canvas.getByRole("heading", { level: 2 })).toHaveTextContent(
      "1 text has one approved translation. Archive its drafts?",
    );
    await userEvent.click(canvas.getByRole("button", { name: "Archive 2 drafts" }));
    await expect(args.onArchiveDrafts).toHaveBeenCalled();
    await waitFor(() => expect(canvas.getByText("2 drafts archived")).toBeVisible());
    await expect(args.onReload).toHaveBeenCalled();
  },
};

/** Two approved translations. Nothing is chosen, because one text can need two. */
export const TwoApproved: Story = {
  args: { store: startedStore() },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: /Choose one to keep/ })).toBeDisabled();
    await expect(canvas.getByRole("radio", { name: "Offen" })).not.toBeChecked();
  },
};

/** The only approved translation is chosen, and the words that differ from it are marked. */
export const OneApproved: Story = {
  args: { texts: [saveText], summary: { ...differingSummary, texts: 1, draftTexts: 0 } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("radio", { name: /bevor du gehst/ })).toBeChecked();
    await expect(canvas.getByRole("button", { name: /Keep it, archive 2 others/ })).toBeEnabled();
  },
};

/** Every choice, Skip and Undo from the keyboard. */
export const ByKeyboard: Story = {
  args: { store: startedStore() },
  play: async ({ canvas, userEvent, args }) => {
    const question = () => canvas.getByRole("heading", { level: 2 });
    await expect(question()).toHaveTextContent("Open");
    await userEvent.keyboard("{ArrowDown}{ArrowDown}{Enter}");
    await waitFor(() =>
      expect(args.onDecide).toHaveBeenLastCalledWith({
        id: "open",
        revision: "open-1",
        keepEntryId: "open-2",
      }),
    );
    await expect(question()).toHaveTextContent("Save your changes");
    await expect(question().firstChild).toHaveFocus();
    await userEvent.keyboard("s");
    await expect(question()).toHaveTextContent("Check out");
    await userEvent.keyboard("b");
    await waitFor(() =>
      expect(args.onDecide).toHaveBeenLastCalledWith({
        id: "checkout",
        revision: "checkout-1",
        keepEntryId: null,
      }),
    );
    await expect(canvas.getByText("2 of 3 decided")).toBeVisible();
    await userEvent.keyboard("z");
    await expect(question()).toHaveTextContent("Check out");
    await waitFor(() => expect(args.onUndo).toHaveBeenCalled());
    await expect(canvas.getByText("1 of 3 decided")).toBeVisible();
  },
};

/** After a click on a translation, Enter keeps it and the arrow keys move one at a time. */
export const ByPointerThenKeyboard: Story = {
  args: { store: startedStore() },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByText("Öffnen"));
    await userEvent.keyboard("{ArrowDown}");
    await expect(canvas.getByRole("radio", { name: "Offen" })).toBeChecked();
    await userEvent.keyboard("{Enter}");
    await waitFor(() =>
      expect(args.onDecide).toHaveBeenLastCalledWith(
        expect.objectContaining({ keepEntryId: "open-2" }),
      ),
    );
  },
};

/** The text comes back, with why it was not saved. */
export const NotSaved: Story = {
  args: {
    store: startedStore(),
    isOutdated: () => true,
    onDecide: fn(async () => {
      throw new Error("The translations of this text changed after they were loaded");
    }),
  },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: /Keep both/ }));
    await expect(await canvas.findByText("Couldn't save your choice for “Open”")).toBeVisible();
    await expect(canvas.getByRole("heading", { level: 2 })).toHaveTextContent("Open");
    await userEvent.click(canvas.getByRole("button", { name: "Reload" }));
    await expect(args.onReload).toHaveBeenCalled();
  },
};

export const Settled: Story = {
  args: {
    store: (() => {
      const store = startedStore();
      store.decide([openText, saveText], openText.id, KEEP_ALL, false);
      store.decide([openText, saveText], saveText.id, "save-1", false);
      return store;
    })(),
    texts: [openText, saveText],
    summary: { ...differingSummary, texts: 2 },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Every text is settled")).toBeVisible();
    await expect(canvas.getByText(/You archived 2 entries/)).toBeVisible();
  },
};

const worstCase = {
  memory: {
    name: "Northwind Industries Holdings: Customer Communication (Legal, Checkout and Delivery) 2019-2026",
    canReview: true,
  },
  texts: worstCaseTexts,
  summary: {
    texts: 12480,
    draftTexts: 11999,
    drafts: 1204518,
    languages: ["de-DE", "ar-SA", "zh-Hant-HK"].map((targetLocale) => ({
      targetLocale,
      texts: 4160,
    })),
  },
};

function storeAt(id: string) {
  const store = startedStore();
  store.open(id, false);
  return store;
}

/** A legal text, a key without a break and a count in the millions. */
export const WorstCase: Story = { args: { ...worstCase, store: startedStore() } };

/** Seven translations, some of which differ only in spaces or capitals. */
export const AlmostTheSame: Story = {
  args: { ...worstCase, store: storeAt("save-as"), language: "de-DE" },
};

export const RightToLeft: Story = { args: { ...worstCase, store: storeAt("rtl") } };

export const HugeOffer: Story = { args: worstCase };

export const NothingToChoose: Story = {
  args: { texts: [], summary: { texts: 0, draftTexts: 0, drafts: 0, languages: [] } },
};

export const Loading: Story = { args: { memory: null, texts: null, summary: null } };

export const LoadFailed: Story = {
  args: { texts: null, summary: null, loadError: "The service did not answer." },
};

export const ReadOnly: Story = {
  args: { memory: { name: "Product UI", canReview: false }, texts: null, summary: null },
};
