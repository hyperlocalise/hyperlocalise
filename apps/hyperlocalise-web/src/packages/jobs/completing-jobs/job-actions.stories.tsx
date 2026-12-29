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
import { expect, fn, screen } from "storybook/test";

import { JobActions, RetryJobButton } from "./job-actions";

const meta = {
  title: "Packages/Jobs/Completing jobs/Job Actions",
  component: JobActions,
  tags: ["autodocs"],
  args: { editorLink: <a href="#editor" /> },
} satisfies Meta<typeof JobActions>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Someone who only translates the job. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "Open editor" })).toHaveAttribute(
      "href",
      "#editor",
    );
    await expect(canvas.queryByRole("button", { name: "More job actions" })).toBeNull();
  },
};

/** A task for a group: claiming it comes before opening the editor. */
export const Claimable: Story = {
  args: { onClaim: fn(), editorIsSecondary: true },
};

export const Claimed: Story = { args: { onRelease: fn(), onMarkDone: fn() } };

/** A manager's buttons. The rare ones are in the menu. */
export const Manager: Story = {
  args: { onAct: fn(), onMarkDone: fn(), onCancel: fn(), onMarkFailed: fn() },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "More job actions" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Mark as failed" }));
    await expect(args.onMarkFailed).toHaveBeenCalled();
    await expect(args.onAct).toHaveBeenCalled();
  },
};

export const Done: Story = { args: { onReopen: fn() } };

export const Failed: Story = {
  args: { editorIsSecondary: true, retry: <RetryJobButton prominent onRetry={fn()} /> },
};

/** A job that finished without two of its languages. */
export const PartlyFinished: Story = {
  args: { retry: <RetryJobButton languageCount={2} onRetry={fn()} /> },
};

export const Retrying: Story = {
  args: {
    disabled: true,
    editorIsSecondary: true,
    onCancel: fn(),
    retry: <RetryJobButton prominent pending disabled onRetry={fn()} />,
  },
};

/** Everything at once, in a narrow window. */
export const Everything: Story = {
  args: {
    external: { url: "https://crowdin.example/jobs/1284", providerName: "crowdin" },
    editorIsSecondary: true,
    onClaim: fn(),
    onRelease: fn(),
    onMarkDone: fn(),
    onReopen: fn(),
    onCancel: fn(),
    onUndoTranslations: fn(),
    onMarkFailed: fn(),
    retry: <RetryJobButton onRetry={fn()} />,
  },
  globals: { viewport: { value: "mobile1" } },
};
