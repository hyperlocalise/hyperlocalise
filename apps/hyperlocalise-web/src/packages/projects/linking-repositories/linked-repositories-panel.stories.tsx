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
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import { LinkedRepositoriesPanel } from "./linked-repositories-panel";

const meta = {
  title: "Packages/Projects/Linking repositories/Code repositories",
  component: LinkedRepositoriesPanel,
  args: {
    linked: {
      source: "project",
      editable: true,
      repositories: [
        { provider: "bitbucket", fullName: "acme/web", label: "Web", pathHint: "src/**" },
        { provider: "github", fullName: "acme/ios", label: null, pathHint: null },
      ],
    },
    isLoading: false,
    isError: false,
    connected: {
      repositories: [
        {
          selectionKey: "gitlab:acme/docs",
          provider: "gitlab",
          fullName: "acme/docs",
          name: "docs",
          defaultBranch: "main",
          enabled: true,
          archived: false,
        },
      ],
      isLoading: false,
      isError: false,
    },
    canManage: true,
    onRetry: fn(),
    onSave: fn(async () => {}),
  },
} satisfies Meta<typeof LinkedRepositoriesPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Add repository" }));
    await userEvent.click(await screen.findByRole("option", { name: "acme/docs" }));
    await waitFor(() => expect(canvas.getByText("Added")).toBeVisible());
    await userEvent.click(canvas.getByRole("button", { name: "Move acme/docs up" }));
    await waitFor(() => expect(canvas.getByText("Moved")).toBeVisible());
    await expect(args.onSave).toHaveBeenLastCalledWith([
      { provider: "bitbucket", fullName: "acme/web", label: "Web", pathHint: "src/**" },
      { provider: "gitlab", fullName: "acme/docs", label: null, pathHint: null },
      { provider: "github", fullName: "acme/ios", label: null, pathHint: null },
    ]);
  },
};

/** Its texts come back with it. */
export const RemovedAndBack: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Remove acme/web" }));
    await waitFor(() => expect(canvas.getByText("Removed")).toBeVisible());
    await waitFor(() =>
      expect(args.onSave).toHaveBeenLastCalledWith([
        { provider: "github", fullName: "acme/ios", label: null, pathHint: null },
      ]),
    );
    await userEvent.click(canvas.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(canvas.getByText("Restored")).toBeVisible());
    await expect(args.onSave).toHaveBeenLastCalledWith(meta.args.linked.repositories);
  },
};

/** A repository that couldn't be removed is still linked, so it doesn't say "Removed". */
export const RemoveFailed: Story = {
  args: { onSave: fn(() => Promise.reject(new Error("You are offline"))) },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Remove acme/web" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("You are offline");
    await expect(canvas.queryByText("Removed")).not.toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Remove acme/web" })).toBeVisible();
  },
};

/** Two texts that are saved right after each other are both kept. */
export const TextsInTurn: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.type(canvas.getByRole("textbox", { name: "Label for acme/ios" }), "iOS{Enter}");
    await userEvent.type(
      canvas.getByRole("textbox", { name: "File patterns for acme/ios" }),
      "ios/**{Enter}",
    );
    await waitFor(() =>
      expect(args.onSave).toHaveBeenLastCalledWith([
        meta.args.linked.repositories[0],
        { provider: "github", fullName: "acme/ios", label: "iOS", pathHint: "ios/**" },
      ]),
    );
  },
};

/** People who can't change them read the values, and who to ask. */
export const ViewOnly: Story = {
  args: { canManage: false },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/Ask an admin or localization manager/)).toBeVisible();
    await expect(canvas.getByText(/src\/\*\*/)).toBeVisible();
    await expect(canvas.queryByRole("textbox")).toBeNull();
  },
};

/** Without repositories of its own, a project searches the workspace's. */
export const FromTheWorkspace: Story = {
  args: {
    linked: {
      source: "workspace",
      editable: true,
      repositories: [{ provider: "github", fullName: "acme/api", label: null, pathHint: null }],
    },
  },
};

export const SaveFailed: Story = {
  args: { onSave: fn(() => Promise.reject(new Error("acme/ios was disconnected."))) },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Move acme/ios up" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("acme/ios was disconnected.");
  },
};

export const Loading: Story = { args: { linked: undefined, isLoading: true } };

export const LoadFailed: Story = { args: { linked: undefined, isError: true } };
