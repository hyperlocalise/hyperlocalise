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
import { XCircleIcon } from "@phosphor-icons/react";
import { InProgressIcon, InboxIcon } from "@/components/ui/app-icons";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, screen, userEvent, waitFor } from "storybook/test";

import { HoverCard, HoverCardContent, HoverCardTrigger } from "./hover-card";
import {
  HoverPreview,
  HoverPreviewNote,
  HoverPreviewRow,
  HoverPreviewSection,
  HoverPreviewSkeleton,
} from "./hover-preview";
import { Shortcut } from "./shortcuts/shortcut";

const meta = {
  title: "UI/Hover Preview",
  component: HoverPreview,
  subcomponents: {
    HoverPreviewSection,
    HoverPreviewRow,
    HoverPreviewNote,
    HoverPreviewSkeleton,
  },
  tags: ["autodocs"],
  args: { title: "My Jobs", children: null },
  argTypes: { shortcut: { control: false }, children: { control: false } },
  render: (args) => (
    <HoverCard openDelay={0}>
      <HoverCardTrigger href="#jobs" aria-label="My Jobs">
        <InboxIcon className="size-5" />
      </HoverCardTrigger>
      <HoverCardContent side="inline-end" align="start" width="lg" padding="1u">
        <HoverPreview {...args} />
      </HoverCardContent>
    </HoverCard>
  ),
  play: async ({ canvas, args }) => {
    await userEvent.hover(canvas.getByRole("link", { name: "My Jobs" }));
    await waitFor(() => expect(screen.getByText(args.title as string)).toBeVisible());
  },
} satisfies Meta<typeof HoverPreview>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Name the page, then list what needs someone. Every row opens the thing itself. */
export const Default: Story = {
  args: {
    shortcut: <Shortcut keys="g>j" />,
    children: (
      <>
        <HoverPreviewSection label="Needs attention" count={1}>
          <HoverPreviewRow
            render={<a href="#checkout" />}
            icon={<XCircleIcon weight="fill" className="size-4 text-destructive" aria-hidden />}
            title="Checkout strings"
            detail="Translation · Mobile app · German"
            meta="Due today"
          />
        </HoverPreviewSection>
        <HoverPreviewSection label="In progress" count={12}>
          <HoverPreviewRow
            render={<a href="#release-notes" />}
            icon={<InProgressIcon weight="fill" className="size-4 text-info" aria-hidden />}
            title="A long title is cut off, because a preview is a glance and the page has the rest"
            detail="Review · Website · French"
            meta="3h"
          />
        </HoverPreviewSection>
      </>
    ),
  },
};

/** One line when there is nothing to do. The card still opens, because it also names the icon. */
export const NothingToDo: Story = {
  args: { children: <HoverPreviewNote>No open jobs assigned to you.</HoverPreviewNote> },
};

/** The shape of the rows to come. */
export const Loading: Story = {
  args: { children: <HoverPreviewSkeleton label="Loading" /> },
};
