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
import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, screen, userEvent } from "storybook/test";

import { SendTranslationDialog, type TranslationDestination } from "./send-translation-dialog";

const SOURCE_PATH = "content/product/checkout/release-notes-2026-Q4-final.docx";

const WEBSITE: TranslationDestination = {
  id: "project_en",
  name: "Product website (English source)",
  icon: null,
  sourceLocale: "en-US",
  keepsApprovedOnSourceChange: false,
};
const EMAILS: TranslationDestination = {
  id: "project_fr",
  name: "Lifecycle emails",
  icon: null,
  sourceLocale: "fr-FR",
  keepsApprovedOnSourceChange: true,
};

const meta = {
  title: "Packages/Files/Sending translations/Send Translation Dialog",
  component: SendTranslationDialog,
  parameters: { layout: "fullscreen" },
  args: {
    open: true,
    onOpenChange: fn(),
    sourcePath: SOURCE_PATH,
    destinations: [WEBSITE, EMAILS],
    destination: WEBSITE,
    onDestinationChange: fn(),
    destinationFile: { state: "ready", file: null },
    onSend: fn(),
  },
  render: function Example({ destination: first, ...args }) {
    const [destination, setDestination] = useState(first);
    return (
      <SendTranslationDialog
        {...args}
        destination={destination}
        onDestinationChange={setDestination}
      />
    );
  },
} satisfies Meta<typeof SendTranslationDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Shows which translation goes where, and when the file was sent there before. */
export const SentBefore: Story = {
  args: {
    lastSend: { locale: "en-US", sentAt: "2026-11-10T13:56:58.674Z", changedSinceSent: true },
  },
  play: async ({ args }) => {
    await expect(await screen.findByText("Last sent")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Send" }));
    await expect(args.onSend).toHaveBeenCalledWith(undefined);
  },
};

/** Another project brings its own source language, and says what happens to approved work. */
export const AnotherProject: Story = {
  play: async () => {
    await userEvent.click(await screen.findByRole("button", { name: /^Project:/ }));
    await userEvent.click(await screen.findByRole("option", { name: /Lifecycle emails/ }));
    await expect(await screen.findByText(/stay approved/)).toBeInTheDocument();
  },
};

/** What the project has at that path is named before it is replaced. */
export const ReplacesAFile: Story = {
  args: {
    destinationFile: {
      state: "ready",
      file: {
        state: "other",
        path: SOURCE_PATH,
        addedAt: "2026-11-03T09:30:00.000Z",
        versionId: "version_1",
        addedBy: "Mei Chen",
        sentFrom: null,
      },
    },
  },
  play: async ({ args }) => {
    await expect(await screen.findByText(/uploaded by Mei Chen/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Send and replace" }));
    await expect(args.onSend).toHaveBeenCalledWith("version_1");
  },
};

/** The strings that still need an approved translation are listed. */
export const NotApproved: Story = {
  args: {
    failure: {
      kind: "not_approved",
      locale: "en-US",
      missingCount: 23,
      totalCount: 40,
      missingStrings: [
        { key: "1", sourceText: "季度报告" },
        { key: "2", sourceText: "联系我们" },
        { key: "3", sourceText: "请在结账前检查您的订单" },
      ],
    },
  },
  play: async () => {
    await expect(await screen.findByRole("alert")).toHaveTextContent("23 of 40 strings");
  },
};

/** Nothing is sent before people know what is there now. */
export const NotChecked: Story = {
  args: { destinationFile: { state: "failed", onRetry: fn() } },
  play: async () => {
    await expect(await screen.findByRole("button", { name: "Send" })).toBeDisabled();
  },
};

export const Loading: Story = {
  args: { destinations: null, destination: null },
};

export const NoProjects: Story = { args: { destinations: [], destination: null } };

export const NotLoaded: Story = {
  args: {
    destinations: null,
    destination: null,
    loadFailure: { reason: "The server took too long to answer.", retrying: false, onRetry: fn() },
  },
};
