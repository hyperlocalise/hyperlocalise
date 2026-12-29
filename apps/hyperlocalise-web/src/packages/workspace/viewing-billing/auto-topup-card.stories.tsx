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

import { AutoTopupCard, AutoTopupLoadError } from "./auto-topup-card";

const settings = { enabled: true, thresholdUsd: 5, amountUsd: 20, monthlyLimitUsd: 100 };
const on = { hasPaymentMethod: true, paused: false, settings, chargedThisMonthUsd: 40 };

const meta = {
  title: "Packages/Workspace/Viewing billing/Auto top-up",
  component: AutoTopupCard,
  parameters: { layout: "padded" },
  args: {
    autoTopup: on,
    canManageBilling: true,
    onSave: fn(async () => {}),
    onOpenPortal: fn(async () => {}),
  },
} satisfies Meta<typeof AutoTopupCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const On: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("textbox", { name: "Buy" })).toHaveValue("20");
    await expect(canvas.getByText("$40.00 charged this month")).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
  },
};

/** The amounts show once it is ticked, and nothing is bought until people save. */
export const TurnOn: Story = {
  args: { autoTopup: { ...on, settings: null, chargedThisMonthUsd: null } },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("checkbox", { name: "Buy AI credit automatically" }));
    const amount = canvas.getByRole("textbox", { name: "Buy" });
    await userEvent.clear(amount);
    await userEvent.type(amount, "50");
    await userEvent.click(canvas.getByRole("button", { name: "Save" }));
    await expect(args.onSave).toHaveBeenCalledWith({
      enabled: true,
      thresholdUsd: 5,
      amountUsd: 50,
      monthlyLimitUsd: null,
    });
  },
};

/** Turning it off keeps the saved amounts. */
export const TurnOff: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("checkbox", { name: "Buy AI credit automatically" }));
    await userEvent.click(canvas.getByRole("button", { name: "Save" }));
    await expect(args.onSave).toHaveBeenCalledWith({ ...settings, enabled: false });
  },
};

export const WrongAmounts: Story = {
  play: async ({ args, canvas, userEvent }) => {
    const amount = canvas.getByRole("textbox", { name: "Buy" });
    await userEvent.clear(amount);
    await userEvent.type(amount, "5");
    const limit = canvas.getByRole("textbox", { name: "Monthly limit Optional" });
    await userEvent.clear(limit);
    await userEvent.type(limit, "3");
    await userEvent.click(canvas.getByRole("button", { name: "Save" }));
    await expect(canvas.getByText("Enter whole dollars, from $10.00 to $1,000.00.")).toBeVisible();
    await expect(canvas.getByText(/at least what you buy each time/)).toBeVisible();
    await expect(args.onSave).not.toHaveBeenCalled();
  },
};

export const NotSaved: Story = {
  args: {
    onSave: fn(async () => {
      throw new Error("Billing is unavailable");
    }),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole("textbox", { name: "Buy" }), "0");
    await userEvent.type(canvas.getByRole("textbox", { name: "Monthly limit Optional" }), "0");
    await userEvent.click(canvas.getByRole("button", { name: "Save" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Billing is unavailable");
  },
};

export const NoCard: Story = {
  args: {
    autoTopup: {
      hasPaymentMethod: false,
      paused: false,
      settings: null,
      chargedThisMonthUsd: null,
    },
  },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.queryByRole("checkbox")).not.toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Add a card" }));
    await expect(args.onOpenPortal).toHaveBeenCalled();
  },
};

/** The card was removed after it was turned on. It can still be turned off. */
export const CardRemoved: Story = { args: { autoTopup: { ...on, hasPaymentMethod: false } } };

export const Paused: Story = { args: { autoTopup: { ...on, paused: true } } };

export const ReadOnly: Story = {
  args: { canManageBilling: false },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Buys $20.00 when less than $5.00 is left.")).toBeVisible();
    await expect(canvas.queryByRole("checkbox")).not.toBeInTheDocument();
  },
};

export const NotLoaded: Story = { render: () => <AutoTopupLoadError onRetry={fn()} /> };
