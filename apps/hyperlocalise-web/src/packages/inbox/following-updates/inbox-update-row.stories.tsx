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

import { List } from "@/components/ui/list";

import { InboxUpdateRow, type InboxUpdateLinkProps } from "./inbox-update-row";
import { arrangeInboxUpdates, type InboxNotification } from "./inbox-updates";
import { hoursFromNow, MIA, update } from "./inbox-updates.fixture";

function only(notification: InboxNotification) {
  const { needsYou, replies, news } = arrangeInboxUpdates([notification], Date.now());
  return [...needsYou, ...replies, ...news][0]!;
}

const renderLink = ({ children, ...link }: InboxUpdateLinkProps) => (
  <a href="/inbox" {...link}>
    {children}
  </a>
);

const meta = {
  title: "Packages/Inbox/Following updates/Inbox update row",
  component: InboxUpdateRow,
  parameters: { layout: "padded" },
  decorators: [
    (Story) => (
      <List variant="rows" aria-label="Updates">
        <Story />
      </List>
    ),
  ],
  args: {
    update: only(
      update("sent_back", {
        title: "Checkout title",
        answer: "Keep it shorter.",
        hoursAgo: 2,
        actor: MIA,
      }),
    ),
    audience: "member",
    now: Date.now(),
    renderLink,
    actionLink: <a href="/string" />,
    onRead: fn(),
    onOpen: fn((event) => event.preventDefault()),
  },
} satisfies Meta<typeof InboxUpdateRow>;

export default meta;
type Story = StoryObj<typeof InboxUpdateRow>;

export const SentBack: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByText("Keep it shorter.")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Mark as read" }));
    await expect(args.onRead).toHaveBeenCalled();
    await userEvent.click(canvas.getByRole("link", { name: "Checkout title" }));
    await expect(args.onOpen).toHaveBeenCalled();
  },
};

export const Overdue: Story = {
  args: {
    update: only(
      update("job_overdue", {
        title: "Translate onboarding.json",
        hoursAgo: 1,
        task: { dueAt: hoursFromNow(-3) },
      }),
    ),
    actionLink: null,
  },
};

/** A cancelled task has no page to open for a vendor. */
export const WithoutLinks: Story = {
  args: {
    update: only(
      update("job_cancelled", {
        title: "Translate pricing.json",
        hoursAgo: 5,
        read: true,
        task: { status: "cancelled" },
      }),
    ),
    audience: "vendor",
    renderLink: null,
    actionLink: null,
  },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("link")).not.toBeInTheDocument();
  },
};
