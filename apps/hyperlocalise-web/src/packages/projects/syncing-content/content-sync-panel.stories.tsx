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
import { useState } from "react";
import { expect, fn, waitFor, within } from "storybook/test";

import type { ContentSync, SyncConnections, SyncRun } from "./content-sync";
import { ContentSyncPanel } from "./content-sync-panel";
import { ContentSyncRuns } from "./content-sync-runs";

const run: SyncRun = {
  id: "run_1",
  provider: "gitlab",
  trigger: "manual",
  status: "succeeded",
  pulled: { uploaded: 3, skipped: 1, failed: 0, unmatched: 0 },
  hiddenKeys: [],
  clashes: [],
  written: 2,
  sourceWritten: null,
  heldBack: 1,
  listsHeldBack: null,
  conflicts: null,
  notSent: null,
  pushError: null,
  pullRequestUrl: "https://gitlab.com/acme/app/-/merge_requests/7",
  errorCode: null,
  errorMessage: null,
  startedAt: "2026-11-04T00:30:00.000Z",
};

const contentSync = {
  sync: {
    schedule: "hourly",
    nextRunAt: "2026-11-04T01:00:00.000Z",
    syncConfig: {
      provider: "gitlab",
      connectionId: "42",
      resourceKey: "acme/app",
      providerFolder: "locales",
      projectFolder: "gitlab/acme/app",
      branch: "release",
      pathTemplate: "{{locale}}.json",
    },
  },
  runs: [
    {
      ...run,
      id: "run_3",
      clashes: [{ path: "locales/de.json", keys: ["checkout.pay", "checkout.back"], keyCount: 5 }],
    },
    {
      ...run,
      id: "run_2",
      trigger: "scheduled",
      status: "failed",
      pullRequestUrl: null,
      errorMessage: "GitLab answered that the branch release is protected.",
    },
    run,
  ],
} satisfies ContentSync;

const connections: SyncConnections = {
  connections: [
    {
      provider: "gitlab",
      connectionId: "42",
      resourceKey: "acme/app",
      canRead: true,
      canSend: true,
    },
    {
      provider: "gitlab",
      connectionId: "43",
      resourceKey: "acme/web",
      canRead: true,
      canSend: false,
    },
  ],
  gitlab: { connected: true, available: true, connectionId: null, tokenCanSend: true },
  gitlabConnections: [],
  bitbucket: { connected: false, needsReconnect: false, available: false },
};

const meta = {
  title: "Packages/Projects/Syncing content/Content sync",
  component: ContentSyncPanel,
  args: {
    contentSync,
    isLoading: false,
    loadError: null,
    connections: { data: connections, isLoaded: true, isPrevious: false, isError: false },
    draft: null,
    canManage: true,
    renderIntegrationsLink: (props) => <a href="#integrations" {...props} />,
    onDraftChange: fn(),
    onRetry: fn(),
    onReload: fn(async () => {}),
    onSave: fn(async () => {}),
    onSyncNow: fn(async () => {}),
    onRemove: fn(async () => {}),
  },
} satisfies Meta<typeof ContentSyncPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Sync now" }));
    await expect(args.onSyncNow).toHaveBeenCalled();
    await waitFor(() => expect(args.onReload).toHaveBeenCalled());
  },
};

/** The app keeps what people change, so a story does too. */
export const Edited: Story = {
  render: function Render(args) {
    const [draft, setDraft] = useState(args.draft);
    return <ContentSyncPanel {...args} draft={draft} onDraftChange={setDraft} />;
  },
  play: async ({ args, canvas, userEvent }) => {
    const branch = canvas.getByRole("textbox", { name: "Branch" });
    await userEvent.clear(branch);
    await userEvent.type(branch, "main");
    await expect(canvas.getByRole("button", { name: "Sync now" })).toBeDisabled();
    await userEvent.click(canvas.getByRole("button", { name: /^Save/ }));
    await expect(args.onSave).toHaveBeenCalledWith(expect.objectContaining({ branch: "main" }));
    await expect(await canvas.findByText("Saved")).toBeInTheDocument();
  },
};

export const NotSetUp: Story = { args: { contentSync: { sync: null, runs: [] } } };

/** A GitHub sync can also start on a push. */
export const NewGitHubSync: Story = {
  args: {
    contentSync: { sync: null, runs: [] },
    connections: {
      data: {
        ...connections,
        connections: [
          { provider: "github", connectionId: "ios", resourceKey: "acme/ios-app", branch: "main" },
          ...connections.connections,
        ],
      },
      isLoaded: true,
      isPrevious: false,
      isError: false,
    },
  },
  render: Edited.render,
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("combobox", { name: "Repository" }));
    await userEvent.click(
      await within(document.body).findByRole("option", { name: "acme/ios-app" }),
    );
    await userEvent.type(canvas.getByRole("textbox", { name: "Repository folder" }), "Resources");
    await userEvent.type(
      canvas.getByRole("textbox", { name: "Language file paths" }),
      "{{{{locale}}.strings",
    );
    await userEvent.click(canvas.getByRole("switch", { name: "Sync on push" }));
    await userEvent.click(canvas.getByRole("button", { name: /^Save/ }));
    await expect(args.onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: "github",
        projectFolder: "github/acme/ios-app",
        syncOnPush: true,
      }),
    );
  },
};

export const NothingConnected: Story = {
  args: {
    contentSync: { sync: null, runs: [] },
    connections: {
      data: {
        connections: [],
        gitlab: { connected: false, available: false, connectionId: null, tokenCanSend: null },
        gitlabConnections: [],
        bitbucket: { connected: false, needsReconnect: false, available: false },
      },
      isLoaded: true,
      isPrevious: false,
      isError: false,
    },
  },
};

export const ReadOnly: Story = { args: { canManage: false } };

export const Loading: Story = { args: { contentSync: undefined, isLoading: true } };

export const LoadFailed: Story = {
  args: { contentSync: undefined, loadError: "Couldn't load the content sync" },
};

export const Runs: Story = {
  render: () => <ContentSyncRuns runs={contentSync.runs} />,
};
