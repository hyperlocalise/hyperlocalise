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
import type { ComponentProps } from "react";
import { expect, fn } from "storybook/test";

import { GlossaryActivityFeed } from "./glossary-activity-feed";
import { glossaryHistoryFixture } from "./glossary-history.fixture";
import { useGlossaryActivityFilters } from "./use-glossary-activity-filters";

function Example(props: Omit<ComponentProps<typeof GlossaryActivityFeed>, "filters">) {
  const filters = useGlossaryActivityFilters();
  return <GlossaryActivityFeed {...props} filters={filters} />;
}

const meta = {
  title: "Packages/Glossaries/Tracking glossary changes/Activity",
  component: Example,
  parameters: { layout: "padded" },
  args: {
    actors: [
      { userId: "user-1", displayName: "Ada Lovelace" },
      { userId: "user-2", displayName: "Lena Vogel" },
    ],
    actorsLoading: false,
    events: glossaryHistoryFixture,
    status: "ready",
    restarted: false,
    onRetry: fn(),
    hasMore: true,
    loadingMore: false,
    onLoadMore: fn(),
    exporting: false,
    onExport: fn(),
    now: Date.parse("2026-08-19T15:00:00.000Z"),
    links: {
      importReport: (runId) => <a href={`/org/acme/glossaries/glossary-1/imports/${runId}`} />,
      concept: (conceptId) => <a href={`/org/acme/glossaries/glossary-1/concepts/${conceptId}`} />,
    },
  },
} satisfies Meta<typeof Example>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByRole("link", { name: "Report" })).toHaveAttribute(
      "href",
      "/org/acme/glossaries/glossary-1/imports/run-1",
    );
    await userEvent.click(canvas.getByRole("button", { name: "Load more" }));
    await expect(args.onLoadMore).toHaveBeenCalledOnce();
  },
};

export const Empty: Story = { args: { events: [], hasMore: false } };

export const NotLoaded: Story = { args: { events: [], hasMore: false, status: "failed" } };

/** A TMS keeps the history of its own glossaries. */
export const Unavailable: Story = { args: { events: [], hasMore: false, status: "unavailable" } };
