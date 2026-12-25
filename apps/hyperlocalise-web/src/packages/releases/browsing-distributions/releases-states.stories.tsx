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
import { fn } from "storybook/test";

import { Button } from "@/components/ui/button";

import { paginate } from "./release-pages";
import {
  ReleasesAccessDenied,
  ReleasesEmpty,
  ReleasesFirstUse,
  ReleasesLoadError,
  ReleasesLoadingRows,
  ReleasesNoMatches,
  ReleasesPagination,
} from "./releases-states";

const meta = {
  title: "Packages/Releases/Browsing distributions/States",
  component: ReleasesEmpty,
  args: { title: "No releases yet", description: "Publish a release to see it here." },
} satisfies Meta<typeof ReleasesEmpty>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {};

export const FirstUse: Story = {
  render: () => (
    <ReleasesFirstUse
      title="Send translations to your apps"
      description="A distribution delivers strings without a new app version."
      action={<Button type="button">New distribution</Button>}
    />
  ),
};

export const Loading: Story = { render: () => <ReleasesLoadingRows /> };

export const NotLoaded: Story = { render: () => <ReleasesLoadError onRetry={fn()} /> };

export const NoMatches: Story = { render: () => <ReleasesNoMatches onClear={fn()} /> };

export const AccessDenied: Story = { render: () => <ReleasesAccessDenied /> };

export const Pages: Story = {
  render: () => (
    <ReleasesPagination
      page={paginate(
        Array.from({ length: 124 }, (_, index) => index),
        2,
      )}
      onPageChange={fn()}
    />
  ),
};
