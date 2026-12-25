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
import { expect, fn } from "storybook/test";

import { ViewOnlyFields } from "@/components/ui/view-only-fields";
import {
  hyperlabAudiencesFixture,
  hyperlabJapanAudience,
} from "@/packages/hyperlab/showing-pages/hyperlab.fixture";
import { sampleLink } from "@/packages/hyperlab/showing-pages/loaded.fixture";

import { HyperlabAudienceSelector } from "./audience-selector";

const meta = {
  title: "Packages/Hyperlab/Building audiences/HyperlabAudienceSelector",
  component: HyperlabAudienceSelector,
  tags: ["autodocs"],
  args: {
    audiences: hyperlabAudiencesFixture,
    value: hyperlabJapanAudience.id,
    onChange: fn(),
    renderAudienceLink: () => sampleLink,
  },
} satisfies Meta<typeof HyperlabAudienceSelector>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Visitors in Japan")).toBeInTheDocument();
  },
};

export const Everyone: Story = {
  args: { value: "" },
};

/** For people who may only look at it. */
export const ViewOnly: Story = {
  args: { hint: "Archived experiments can't be changed." },
  decorators: [
    (Story) => (
      <ViewOnlyFields>
        <Story />
      </ViewOnlyFields>
    ),
  ],
};
