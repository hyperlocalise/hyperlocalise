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
import { expect, screen, userEvent, waitFor } from "storybook/test";

import { DueDate, DueDateIcon } from "./due-date";
import { DescriptionItem, DescriptionList } from "./description-list";
import { PropertyPill } from "./property-menu";

const NOW = Date.parse("2026-06-10T12:00:00Z");
const OVERDUE = "2026-06-07T15:00:00Z";
const SOON = "2026-06-10T17:00:00Z";
const UPCOMING = "2026-06-18T12:00:00Z";

const meta = {
  title: "UI/DueDate",
  component: DueDate,
  subcomponents: { DueDateIcon },
  tags: ["autodocs"],
  args: {
    value: SOON,
    now: NOW,
    closed: false,
    fallback: "—",
    showIcon: true,
    showTooltip: true,
  },
  argTypes: { value: { control: "text" }, now: { control: false } },
} satisfies Meta<typeof DueDate>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Hover the date to see its time, and how far away it is. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await userEvent.hover(canvas.getByText(/^Today/));
    await waitFor(() => expect(screen.getByRole("tooltip")).toHaveTextContent("in 5 hours"));
  },
};

/**
 * Grey until 24 hours before, then amber, then red with the word "Overdue". The time shows on the last
 * two days, unless the work is due by the end of the day. Another year is written out.
 */
export const Urgency: Story = {
  render: () => (
    <DescriptionList>
      <DescriptionItem label="Overdue">
        <DueDate value={OVERDUE} now={NOW} />
      </DescriptionItem>
      <DescriptionItem label="Within 24 hours">
        <DueDate value={SOON} now={NOW} />
      </DescriptionItem>
      <DescriptionItem label="Later">
        <DueDate value={UPCOMING} now={NOW} />
      </DescriptionItem>
      <DescriptionItem label="Next year">
        <DueDate value="2027-02-01T12:00:00Z" now={NOW} />
      </DescriptionItem>
    </DescriptionList>
  ),
};

/** `closed` keeps the date of finished or cancelled work, without a warning. */
export const Closed: Story = { args: { value: OVERDUE, closed: true } };

/** `fallback` shows where there is no due date. */
export const NoDate: Story = { args: { value: null } };

/** In a control with its own place for an icon, use `DueDateIcon` there and turn the date's own off. */
export const InAPill: Story = {
  render: () => (
    <PropertyPill icon={<DueDateIcon value={OVERDUE} now={NOW} />}>
      <DueDate value={OVERDUE} now={NOW} showIcon={false} showTooltip={false} />
    </PropertyPill>
  ),
};
