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
import { expect, fn, screen, waitFor, within } from "storybook/test";

import { SignIns, type SignIn } from "./sign-ins";

const signIns: SignIn[] = [
  {
    id: "session_1",
    isCurrent: true,
    device: null,
    userAgent:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36",
    signedInAt: "2026-12-29T08:15:00.000Z",
  },
  {
    id: "session_2",
    isCurrent: false,
    device: { name: "Studio MacBook Pro", platform: "darwin" },
    userAgent: null,
    signedInAt: "2026-12-21T09:00:00.000Z",
  },
  {
    id: "session_3",
    isCurrent: false,
    device: null,
    userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:146.0) Gecko/20100101 Firefox/146.0",
    signedInAt: "2026-11-30T14:30:00.000Z",
  },
];

const meta = {
  title: "Packages/Workspace/Managing sign-ins/SignIns",
  component: SignIns,
  tags: ["autodocs"],
  args: {
    signIns,
    onRetry: fn(),
    onSignOut: fn(async () => {}),
    onSignOutOthers: fn(async () => {}),
  },
} satisfies Meta<typeof SignIns>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A desktop app has the name of its computer. A browser has only its own name and system. */
export const Default: Story = {};

export const OnlyThisBrowser: Story = { args: { signIns: signIns.slice(0, 1) } };

export const Loading: Story = { args: { signIns: undefined } };

export const LoadFailed: Story = { args: { signIns: undefined, loadFailed: true } };

/** Unsent changes stay on the computer unless the person ticks the box. */
export const SignOutDesktopApp: Story = {
  tags: ["!autodocs"],
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Sign out Studio MacBook Pro" }));
    const dialog = within(await screen.findByRole("alertdialog"));
    const erase = dialog.getByRole("checkbox");
    await expect(erase).not.toBeChecked();
    await userEvent.click(erase);
    await expect(dialog.getByText(/unsent changes are lost for good/)).toBeVisible();
    await expect(args.onSignOut).not.toHaveBeenCalled();
  },
};

/** A browser has nothing to erase. The row says "Signed out" for a moment. */
export const SignOutBrowser: Story = {
  tags: ["!autodocs"],
  render: function Render(args) {
    const [current, setCurrent] = useState(signIns);
    return (
      <SignIns
        {...args}
        signIns={current}
        onSignOut={async (id) => setCurrent((all) => all.filter((signIn) => signIn.id !== id))}
      />
    );
  },
  play: async ({ canvas, userEvent }) => {
    const name = "Sign out Firefox on Windows";
    await userEvent.click(canvas.getByRole("button", { name }));
    const dialog = within(await screen.findByRole("alertdialog"));
    await expect(dialog.queryByRole("checkbox")).toBeNull();
    await userEvent.click(dialog.getByRole("button", { name }));
    await waitFor(() => expect(canvas.getByText("Signed out")).toBeVisible());
    await waitFor(() => expect(canvas.getAllByRole("listitem")).toHaveLength(2), { timeout: 4000 });
  },
};

export const SignOutEverywhereElse: Story = {
  tags: ["!autodocs"],
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Sign out everywhere else" }));
    const dialog = within(await screen.findByRole("alertdialog"));
    await waitFor(() => expect(dialog.getByText(/This browser stays signed in/)).toBeVisible());
  },
};

/** The question stays open with the reason. */
export const SignOutFailed: Story = {
  tags: ["!autodocs"],
  args: {
    onSignOut: fn(async () => {
      throw new Error("The sign-in service could not be reached");
    }),
  },
  play: async ({ canvas, userEvent }) => {
    const name = "Sign out Firefox on Windows";
    await userEvent.click(canvas.getByRole("button", { name }));
    const dialog = within(await screen.findByRole("alertdialog"));
    await userEvent.click(dialog.getByRole("button", { name }));
    await waitFor(() =>
      expect(dialog.getByText("Couldn't sign out Firefox on Windows")).toBeVisible(),
    );
  },
};
