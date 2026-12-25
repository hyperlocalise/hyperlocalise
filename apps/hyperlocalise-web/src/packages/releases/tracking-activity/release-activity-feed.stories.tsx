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

import {
  ADA,
  GRACE,
  releaseFixture,
} from "@/packages/releases/comparing-releases/release-comparisons.fixture";

import { EMPTY_ACTIVITY_FILTERS, type ReleaseActivityEntry } from "./release-activity";
import { ReleaseActivity } from "./release-activity-feed";

const WEB = { id: "dist_1", name: "Website production" };

const entries: ReleaseActivityEntry[] = [
  {
    category: "publishing",
    id: "release_24",
    at: "2026-11-24T09:30:00.000000Z",
    actor: ADA,
    distribution: WEB,
    release: releaseFixture(24),
  },
  {
    category: "experiments",
    id: "event_3",
    at: "2026-11-24T08:00:00.000000Z",
    actor: GRACE,
    experiment: { id: "experiment_1", name: "Checkout copy" },
    eventType: "hyperlab_experiment_status_changed",
    part: null,
    status: "active",
  },
  {
    category: "distributions",
    id: "event_2",
    at: "2026-11-23T14:00:00.000000Z",
    actor: GRACE,
    distribution: WEB,
    kind: "updated",
    details: { changedFields: ["name", "locales"] },
  },
  {
    category: "distributions",
    id: "event_1",
    at: "2026-11-23T12:00:00.000000Z",
    actor: null,
    distribution: WEB,
    kind: "moved",
    details: { fromDestination: null, toDestination: "Own bucket" },
  },
];

const meta = {
  title: "Packages/Releases/Tracking activity/Activity",
  component: ReleaseActivity,
  args: {
    entries,
    people: [ADA, GRACE],
    distributions: [WEB],
    showsExperiments: true,
    filters: EMPTY_ACTIVITY_FILTERS,
    timeZone: "UTC",
    isRefreshing: false,
    older: { isLoading: false, hasFailed: false, onLoad: fn() },
    renderEntryLink: ({ entry, ...link }) => <a href={`#${entry.id}`} {...link} />,
    onFiltersChange: fn(),
  },
} satisfies Meta<typeof ReleaseActivity>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Load older activity" }));
    await expect(args.older?.onLoad).toHaveBeenCalled();
  },
};

export const OlderNotLoaded: Story = {
  args: { older: { isLoading: false, hasFailed: true, onLoad: fn() } },
};

export const FirstUse: Story = { args: { entries: [], people: [] } };

export const NoMatches: Story = {
  args: { entries: [], filters: { ...EMPTY_ACTIVITY_FILTERS, category: "experiments" } },
};
