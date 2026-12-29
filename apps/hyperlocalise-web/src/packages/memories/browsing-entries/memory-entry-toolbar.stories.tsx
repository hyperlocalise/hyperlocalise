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
import { expect, fn, screen, waitFor } from "storybook/test";

import type { MemoryEntryFilters } from "./memory-entry-filters";
import { MemoryEntryToolbar } from "./memory-entry-toolbar";

const meta = {
  title: "Packages/Memories/Browsing entries/Toolbar",
  component: MemoryEntryToolbar,
  args: {
    state: { search: "", sort: "created_at", sortDir: "desc" },
    searchDraft: "",
    localeOptions: ["en-US", "fr-FR", "ja-JP"],
    providers: ["phrase", "crowdin"],
    members: [{ userId: "ada", displayName: "Ada Lovelace" }],
    membersLoading: false,
    onSearchDraftChange: fn(),
    onStateChange: fn(),
    onClearFilters: fn(),
    reviewCounts: { pending: 12, rejected: 3 },
    usage: {
      countedSince: "2026-01-05T00:00:00.000Z",
      unusedKnownFrom: "2026-07-05T00:00:00.000Z",
    },
  },
  render: function Render(args) {
    const [state, setState] = useState<MemoryEntryFilters>(args.state);
    return (
      <MemoryEntryToolbar
        {...args}
        state={state}
        onStateChange={(patch) => {
          args.onStateChange(patch);
          setState((current) => ({ ...current, ...patch }));
        }}
      />
    );
  },
} satisfies Meta<typeof MemoryEntryToolbar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /Drafts/ }));
    await expect(args.onStateChange).toHaveBeenCalledWith({ reviewStatus: "pending" });
  },
};

/** The filters that are on show below, each with a way to take it off. */
export const Filtered: Story = {
  args: {
    state: {
      search: "",
      sort: "updated_at",
      sortDir: "asc",
      targetLocale: "fr-FR",
      origin: "import",
      createdByUserId: "ada",
      sameAsSource: true,
    },
  },
};

/** Opens the menu with every field to filter by. */
export const FilterMenu: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /Filter/ }));
    const locale = await screen.findByText("Target language");
    await waitFor(() => expect(locale).toBeVisible());
  },
};
