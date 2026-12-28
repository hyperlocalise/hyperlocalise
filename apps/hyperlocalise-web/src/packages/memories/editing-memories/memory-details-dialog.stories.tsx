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
import { expect, fn, screen } from "storybook/test";

import { MemoryDetailsDialog } from "./memory-details-dialog";

const memory = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Product UI",
  description: "Core product translations for the web app and onboarding emails.",
  sourceLocales: ["en-US"],
  sourceLocale: "en-US",
  targetLocales: ["de-DE", "fr-FR"],
};

const meta = {
  title: "Packages/Memories/Editing memories/Details dialog",
  component: MemoryDetailsDialog,
  args: { memory, isSaving: false, error: null, onSave: fn(), onClose: fn() },
} satisfies Meta<typeof MemoryDetailsDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async () => {
    await screen.findByRole("dialog", { name: "Translation memory details" });
    // An entry has fixed the source locale, so there is nothing to press.
    await expect(screen.queryByRole("button", { name: /^Source language/ })).toBeNull();
  },
};

export const WithoutEntries: Story = {
  args: { memory: { ...memory, sourceLocales: [] } },
};

export const SeveralSourceLocales: Story = {
  args: { memory: { ...memory, sourceLocales: ["en-US", "ja-JP"] } },
};

export const DescriptionTooLong: Story = {
  play: async ({ userEvent }) => {
    const description = await screen.findByRole("textbox", { name: /^Description/ });
    await userEvent.type(description, " More words.".repeat(20));
    await expect(await screen.findByText("Use 280 characters or fewer.")).toBeInTheDocument();
  },
};

export const NotSaved: Story = { args: { error: "A memory with this name already exists." } };
