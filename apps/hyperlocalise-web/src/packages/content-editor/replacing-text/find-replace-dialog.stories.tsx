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
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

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
    const key = await screen.findByText(/app\.title/);
    await waitFor(() => expect(key).toBeVisible());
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
    const problem = await screen.findByText("The regular expression is not valid.");
    await waitFor(() => expect(problem).toBeVisible());
  },
};

const LONG_PATH =
  "apps/customer-facing-billing-and-payments/src/locales/northwind-industries-holdings/checkout.en-US.json";

/** Long keys and texts wrap, and each reason to leave strings alone has its count. */
export const ManyMatches: Story = {
  args: {
    handlers: {
      ...meta.args.handlers,
      preview: async () => ({
        ...PREVIEW,
        matches: [
          {
            externalStringId: "long",
            key: "checkout.payment.reconciliation.failed_with_reference_and_contact_details",
            sourcePath: LONG_PATH,
            sourceText:
              "Your payment to Acme couldn't be reconciled with invoice {invoice}. Contact billing@northwind-industries-holdings.example.com.",
            targetText:
              "Ihre Zahlung an Acme konnte der Rechnung {invoice} nicht zugeordnet werden. Schreiben Sie an billing@northwind-industries-holdings.example.com.",
            replacedText:
              "Ihre Zahlung an Nova konnte der Rechnung {invoice} nicht zugeordnet werden. Schreiben Sie an billing@northwind-industries-holdings.example.com.",
            matchCount: 1,
          },
          ...PREVIEW.matches,
        ],
        stringCount: 1284,
        replaceableCount: 1102,
        skipped: { locked: 96, hidden: 1, approved: 61, qa: 12, sourceReview: 12 },
        truncated: true,
      }),
    },
  },
  play: async () => {
    await userEvent.type(await screen.findByRole("textbox", { name: "Find" }), "Acme{Enter}");
    const key = await screen.findByText(/checkout\.payment/);
    await waitFor(() => expect(key).toBeVisible());
  },
};

export const AskBeforeReplaceAll: Story = {
  play: async () => {
    await userEvent.type(await screen.findByRole("textbox", { name: "Find" }), "Acme{Enter}");
    await userEvent.click(await screen.findByRole("button", { name: "Replace all (1)" }));
    const question = await screen.findByRole("alertdialog", { name: "Replace in 1 string?" });
    await waitFor(() => expect(question).toBeVisible());
  },
};
