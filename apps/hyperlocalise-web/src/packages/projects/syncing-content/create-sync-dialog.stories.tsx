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
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { connections } from "./content-sync.fixture";
import { CreateSyncDialog } from "./create-sync-dialog";

const loaded = { data: connections, isLoaded: true, isPrevious: false, isError: false };

const meta = {
  title: "Packages/Projects/Syncing content/Create Sync Dialog",
  component: CreateSyncDialog,
  args: {
    connections: loaded,
    draft: null,
    renderIntegrationsLink: (props) => <a href="#integrations" {...props} />,
    onDraftChange: fn(),
    onClose: fn(),
    onCreate: fn(async () => {}),
  },
  /** The app keeps what people choose, so a story does too. */
  render: function Render(args) {
    const [draft, setDraft] = useState(args.draft);
    return <CreateSyncDialog {...args} draft={draft} onDraftChange={setDraft} />;
  },
} satisfies Meta<typeof CreateSyncDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

const openDialog = async () => within(await within(document.body).findByRole("dialog"));

/** Starts with the first service that is set up. The project folder follows the repository. */
export const Default: Story = {
  play: async ({ args }) => {
    const dialog = await openDialog();
    await userEvent.click(dialog.getByRole("button", { name: /^Repository:/ }));
    await userEvent.click(
      await within(document.body).findByRole("option", { name: /acme\/ios-app/ }),
    );
    await userEvent.type(dialog.getByRole("textbox", { name: "Repository folder" }), "Resources");
    await userEvent.type(
      dialog.getByRole("textbox", { name: "Language files" }),
      "{{{{locale}}.strings",
    );
    await userEvent.click(dialog.getByRole("checkbox", { name: /pushes to the branch/ }));
    await userEvent.click(dialog.getByRole("button", { name: "Add sync" }));
    await expect(args.onCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: "github",
        projectFolder: "github/acme/ios-app",
        syncOnPush: true,
      }),
    );
  },
};

/** Contentful starts with the first connection, and asks which content types to bring in. */
export const Contentful: Story = {
  play: async ({ args }) => {
    const body = within(document.body);
    const dialog = await openDialog();
    await userEvent.click(dialog.getByRole("combobox", { name: "Service" }));
    await userEvent.click(await body.findByRole("option", { name: /Contentful/ }));
    await userEvent.click(dialog.getByRole("button", { name: "Add sync" }));
    await expect(
      await dialog.findByText("Choose which content types to bring in."),
    ).toBeInTheDocument();
    await userEvent.click(dialog.getByRole("button", { name: /^Content types:/ }));
    await userEvent.click(await body.findByRole("option", { name: /Landing page/ }));
    await userEvent.click(body.getByRole("option", { name: /Blog post/ }));
    await userEvent.keyboard("{Escape}");
    await userEvent.click(
      await dialog.findByRole("checkbox", { name: "Run each time someone publishes an entry" }),
    );
    await expect(
      dialog.getByText("First sync when the next entry is published."),
    ).toBeInTheDocument();
    await userEvent.click(dialog.getByRole("button", { name: "Add sync" }));
    await waitFor(() =>
      expect(args.onCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          provider: "contentful",
          syncOnPush: true,
          connectionId: "space-1",
          projectFolder: "contentful/Marketing-site",
          contentTypeIds: ["landingPage", "blogPost"],
        }),
      ),
    );
  },
};

/** Says what is missing once people try to add it. */
export const NotFilledIn: Story = {
  play: async ({ args }) => {
    const dialog = await openDialog();
    await userEvent.click(dialog.getByRole("button", { name: "Add sync" }));
    await expect(await dialog.findByText("Choose a repository.")).toBeInTheDocument();
    await expect(args.onCreate).not.toHaveBeenCalled();
  },
};

export const CreateFails: Story = {
  args: {
    draft: {
      provider: "gitlab",
      connectionId: "43",
      resourceKey: "acme/web",
      providerFolder: "locales",
      projectFolder: "gitlab/acme/web",
      branch: "release/2026-12-holiday-campaign-and-checkout",
      pathTemplate: "**/{{locale}}/*.json",
      contentTypeIds: [],
      gitlabConnectionId: "",
      syncOnPush: true,
      importExistingTranslations: true,
      approveExistingTranslations: false,
      schedule: "daily",
    },
    onCreate: fn(async () => {
      throw new Error("Another sync in this project uses this project folder.");
    }),
  },
  play: async () => {
    const dialog = await openDialog();
    await expect(dialog.getByRole("checkbox", { name: /pushes to the branch/ })).toBeChecked();
    await expect(dialog.getByText(/at least the Maintainer role/)).toBeInTheDocument();
    await userEvent.click(dialog.getByRole("button", { name: "Add sync" }));
    await expect(await dialog.findByText(/uses this project folder/)).toBeInTheDocument();
  },
};

/** Closing asks first when something was chosen. */
export const Discard: Story = {
  play: async ({ args }) => {
    const dialog = await openDialog();
    await userEvent.type(dialog.getByRole("textbox", { name: "Branch" }), "main");
    await userEvent.click(dialog.getByRole("button", { name: "Cancel" }));
    const question = await within(document.body).findByRole("alertdialog");
    await userEvent.click(within(question).getByRole("button", { name: "Discard" }));
    await waitFor(() => expect(args.onClose).toHaveBeenCalled());
  },
};

export const NothingConnected: Story = {
  args: {
    connections: {
      ...loaded,
      data: {
        connections: [],
        gitlab: { connected: false, available: false, connectionId: null, tokenCanSend: null },
        gitlabConnections: [],
        bitbucket: { connected: false, needsReconnect: false, available: false },
        contentful: { connections: [], connectionId: null, contentTypes: null },
      },
    },
  },
};

export const Loading: Story = {
  args: { connections: { data: undefined, isLoaded: false, isPrevious: false, isError: false } },
};
