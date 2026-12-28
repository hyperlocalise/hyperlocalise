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
import { expect, fn, waitFor, within } from "storybook/test";

import { GithubAutoReviewRow } from "./github-auto-review-row";

const meta = {
  title: "Packages/Automations/Tracking automations/GitHub Auto-review",
  component: GithubAutoReviewRow,
  tags: ["autodocs"],
  args: {
    settings: {
      enabled: true,
      additionalPrompt: "Focus on ICU message syntax.",
      githubInstallationRepositoryIds: ["repo-1"],
      repositories: [
        { id: "repo-1", fullName: "acme/app", enabled: true, archived: false },
        { id: "repo-2", fullName: "acme/old-app", enabled: true, archived: true },
      ],
    },
    isLoading: false,
    onSave: fn(async () => {}),
    renderIntegrationsLink: (label) => <a href="#integrations">{label}</a>,
  },
} satisfies Meta<typeof GithubAutoReviewRow>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One row above the list. */
export const Default: Story = {};

/** The settings open in a side panel. */
export const Settings: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Configure" }));
    const body = within(canvasElement.ownerDocument.body);
    await expect(await body.findByText("acme/app")).toBeInTheDocument();
    await expect(body.queryByText("acme/old-app")).not.toBeInTheDocument();
  },
};

/** The switches save at once, and the prompt with Save in its field. */
export const EachSaved: Story = {
  play: async ({ args, canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Configure" }));
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await body.findByRole("switch", { name: "acme/app" }));
    await waitFor(() => expect(body.getByText("Saved")).toBeVisible());
    await expect(args.onSave).toHaveBeenLastCalledWith({
      enabled: true,
      additionalPrompt: "Focus on ICU message syntax.",
      githubInstallationRepositoryIds: [],
    });
    const prompt = body.getByRole("textbox", { name: "Additional prompt" });
    await userEvent.clear(prompt);
    await userEvent.type(prompt, "Check dates.");
    await userEvent.click(body.getByRole("button", { name: "Save Additional prompt" }));
    await waitFor(() =>
      expect(args.onSave).toHaveBeenLastCalledWith({
        enabled: true,
        additionalPrompt: "Check dates.",
        githubInstallationRepositoryIds: [],
      }),
    );
  },
};

/** Closing asks first while a prompt is typed and not saved. */
export const AsksBeforeClosing: Story = {
  tags: ["!autodocs"],
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Configure" }));
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.type(await body.findByRole("textbox", { name: "Additional prompt" }), " More");
    await userEvent.keyboard("{Escape}");
    await userEvent.click(await body.findByRole("button", { name: "Keep editing" }));
    await waitFor(() =>
      expect(body.getByRole("textbox", { name: "Additional prompt" })).toHaveValue(
        "Focus on ICU message syntax. More",
      ),
    );
    await userEvent.keyboard("{Escape}");
    await userEvent.click(await body.findByRole("button", { name: "Discard" }));
    await waitFor(() => expect(body.queryByRole("dialog")).not.toBeInTheDocument());
  },
};

export const SaveFailed: Story = {
  args: { onSave: fn(() => Promise.reject(new Error("GitHub is not connected."))) },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Configure" }));
    const body = within(canvasElement.ownerDocument.body);
    const enabled = await body.findByRole("switch", { name: "Turn on Auto-review" });
    await userEvent.click(enabled);
    await expect(await body.findByText("GitHub is not connected.")).toBeVisible();
    await expect(enabled).toBeChecked();
    await expect(body.getByRole("button", { name: "Try again" })).toBeVisible();
  },
};

export const Loading: Story = { args: { settings: undefined, isLoading: true } };
