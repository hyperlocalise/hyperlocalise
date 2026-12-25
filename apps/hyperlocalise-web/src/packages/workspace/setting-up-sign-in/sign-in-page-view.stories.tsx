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

import { SignInPageView } from "./sign-in-page-view";
import { emptySignInFixture, signInFixture } from "./sign-in.fixture";

const meta = {
  title: "Packages/Workspace/Setting up sign-in/Sign-in page",
  component: SignInPageView,
  parameters: { layout: "padded" },
  args: {
    setup: signInFixture,
    isError: false,
    onRetry: fn(),
    onOpenSetup: fn(async () => {}),
    renderContactLink: () => <a href="#contact" />,
  },
} satisfies Meta<typeof SignInPageView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Connected: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Manage User sync (SCIM)" }));
    await expect(args.onOpenSetup).toHaveBeenCalledWith("user_sync");
  },
};

export const NothingConnected: Story = {
  args: { setup: emptySignInFixture },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Set up single sign-on" }));
    await expect(args.onOpenSetup).toHaveBeenCalledWith("single_sign_on");
  },
};

export const NotOnEnterprise: Story = {
  args: { setup: { ...emptySignInFixture, available: false } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "Contact sales" })).toBeVisible();
    await expect(canvas.queryByRole("button")).toBeNull();
  },
};

/** The reason is shown under the button that was pressed. */
export const SetupPageDidNotOpen: Story = {
  args: {
    setup: emptySignInFixture,
    onOpenSetup: fn(async () => {
      throw new Error("The setup page is not answering. Try again in a few minutes.");
    }),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Verify domain" }));
    await expect(await canvas.findByText("Couldn't open the setup page")).toBeVisible();
  },
};

export const Loading: Story = { args: { setup: undefined } };

export const DidNotLoad: Story = { args: { setup: undefined, isError: true } };
