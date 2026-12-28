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
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import type { AvailabilityPeriod } from "./availability";
import { MyAvailability } from "./my-availability";

const awayNow: AvailabilityPeriod = {
  id: "period_1",
  kind: "away",
  startsOn: "2026-12-24",
  endsOn: "2027-01-02",
  isNow: true,
};
const freeLater: AvailabilityPeriod = {
  id: "period_2",
  kind: "has_time",
  startsOn: "2027-01-11",
  endsOn: "2027-01-22",
  isNow: false,
};

const meta = {
  title: "Packages/Workspace/Sharing availability/MyAvailability",
  component: MyAvailability,
  tags: ["autodocs"],
  args: {
    periods: [],
    onRetry: fn(),
    onAdd: fn(async () => {}),
    onRemove: fn<(periodId: string) => Promise<unknown>>(async () => {}),
  },
} satisfies Meta<typeof MyAvailability>;

export default meta;
type Story = StoryObj<typeof meta>;

async function openDialog(canvas: ReturnType<typeof within>, name: RegExp) {
  await userEvent.click(await canvas.findByRole("button", { name }));
  return within(await screen.findByRole("dialog", { name: "Your availability" }));
}

export const NothingSaid: Story = {};

export const Away: Story = { args: { periods: [awayNow, freeLater] } };

export const Dialog: Story = {
  tags: ["!autodocs"],
  args: { periods: [awayNow, freeLater] },
  play: async ({ canvas }) => {
    const dialog = await openDialog(canvas, /Away until/);
    await expect(dialog.getAllByRole("listitem")).toHaveLength(2);
    await userEvent.click(dialog.getByRole("button", { name: "Add" }));
    await waitFor(() =>
      expect(dialog.getByText("Choose the first and the last day.")).toBeVisible(),
    );
  },
};

/** The first day is today already, so the last day is enough. */
export const SayYouAreAway: Story = {
  tags: ["!autodocs"],
  play: async ({ canvas, args }) => {
    const dialog = await openDialog(canvas, /Availability/);
    const lastDay = dialog.getByLabelText("Last day");
    await userEvent.type(lastDay, "12/31/2099");
    await userEvent.tab();
    await waitFor(() => expect(dialog.getByRole("button", { name: "Add" })).toBeEnabled());
    await userEvent.click(dialog.getByRole("button", { name: "Add" }));
    await waitFor(() =>
      expect(args.onAdd).toHaveBeenCalledWith(
        expect.objectContaining({ kind: "away", endsOn: "2099-12-31" }),
      ),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  },
};

export const Remove: Story = {
  tags: ["!autodocs"],
  render: function Render(args) {
    const [periods, setPeriods] = useState([awayNow, freeLater]);
    return (
      <MyAvailability
        {...args}
        periods={periods}
        onRemove={async (id) => setPeriods((all) => all.filter((period) => period.id !== id))}
      />
    );
  },
  play: async ({ canvas }) => {
    const dialog = await openDialog(canvas, /Away until/);
    await userEvent.click(dialog.getByRole("button", { name: /^Remove Away/ }));
    await waitFor(() => expect(dialog.getAllByRole("listitem")).toHaveLength(1));
  },
};

/** The dialog stays open with what was typed. */
export const SaveFailed: Story = {
  tags: ["!autodocs"],
  args: {
    periods: [awayNow],
    onRemove: fn(async () => {
      throw new Error("The server could not be reached.");
    }),
  },
  play: async ({ canvas }) => {
    const dialog = await openDialog(canvas, /Away until/);
    await userEvent.click(dialog.getByRole("button", { name: /^Remove Away/ }));
    await waitFor(() => expect(dialog.getByText("Couldn't save your availability")).toBeVisible());
  },
};

export const LoadFailed: Story = {
  tags: ["!autodocs"],
  args: { periods: undefined, loadFailed: true },
  play: async ({ canvas }) => {
    const dialog = await openDialog(canvas, /Availability/);
    await waitFor(() => expect(dialog.getByText("Couldn't load your availability")).toBeVisible());
  },
};
