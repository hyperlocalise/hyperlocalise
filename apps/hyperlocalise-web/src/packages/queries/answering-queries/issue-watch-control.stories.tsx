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
import { expect, fn } from "storybook/test";

import { FailureNotice } from "@/components/ui/failure-notice";

import { issueSubscribersFixture } from "./answered-query.fixture";
import { IssueWatchControl } from "./issue-watch-control";

const meta = {
  title: "Packages/Queries/Answering queries/Issue Watch Control",
  component: IssueWatchControl,
  tags: ["autodocs"],
  args: {
    isWatching: true,
    subscribers: issueSubscribersFixture.slice(0, 2),
    onWatchingChange: fn(),
  },
  render: function Render({ isWatching: initial, onWatchingChange, ...args }) {
    const [isWatching, setIsWatching] = useState(initial);
    return (
      <IssueWatchControl
        {...args}
        isWatching={isWatching}
        onWatchingChange={(next) => {
          onWatchingChange(next);
          setIsWatching(next);
        }}
      />
    );
  },
} satisfies Meta<typeof IssueWatchControl>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Subscribed: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await expect(canvas.getByRole("img", { name: "Mina Chen" })).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Unsubscribe" }));
    await expect(args.onWatchingChange).toHaveBeenCalledWith(false);
    await expect(canvas.getByRole("button", { name: "Subscribe" })).toBeInTheDocument();
  },
};

export const NotSubscribed: Story = { args: { isWatching: false } };

/** The first three have a picture, and a number stands for the others. */
export const ManySubscribers: Story = {
  args: { subscribers: issueSubscribersFixture },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("+2")).toBeInTheDocument();
  },
};

export const Disabled: Story = { args: { isWatching: false, disabled: true } };

export const NotSaved: Story = {
  args: { failureNotice: <FailureNotice title="Couldn't unsubscribe from this query" /> },
};
