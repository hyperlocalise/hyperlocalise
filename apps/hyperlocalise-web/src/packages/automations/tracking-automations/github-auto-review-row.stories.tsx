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
import { expect, within } from "storybook/test";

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
    onSave: async () => {},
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

export const Loading: Story = { args: { settings: undefined, isLoading: true } };
