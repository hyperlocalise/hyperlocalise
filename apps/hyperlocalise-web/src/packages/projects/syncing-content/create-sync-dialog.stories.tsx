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

import {
  brazeContent,
  connections,
  customerIoContent,
  googleDriveContent,
  hubspotContent,
  intercomContent,
  iterableContent,
  loopsContent,
  mailchimpContent,
  notionContent,
  sanityContent,
  storyblokContent,
  webflowContent,
  zendeskContent,
} from "./content-sync.fixture";
import { CreateSyncDialog } from "./create-sync-dialog";

const loaded = { data: connections, isLoaded: true, isPrevious: false, isError: false };

const meta = {
  title: "Packages/Projects/Syncing content/Create Sync Dialog",
  component: CreateSyncDialog,
  args: {
    connections: loaded,
    content: { items: [], isLoading: false, isError: false },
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

/** Zendesk brings in the whole help center until people choose sections. */
export const Zendesk: Story = {
  args: { content: zendeskContent },
  play: async ({ args }) => {
    const body = within(document.body);
    const dialog = await openDialog();
    await userEvent.click(dialog.getByRole("combobox", { name: "Service" }));
    await userEvent.click(await body.findByRole("option", { name: /Zendesk/ }));
    await userEvent.click(dialog.getByRole("button", { name: "Sections: All sections" }));
    await userEvent.click(await body.findByRole("option", { name: /First steps/ }));
    await userEvent.click(body.getByRole("option", { name: /Invoices and refunds/ }));
    await userEvent.keyboard("{Escape}");
    await userEvent.click(await dialog.findByRole("checkbox", { name: /published yet/ }));
    await userEvent.click(dialog.getByRole("button", { name: "Add sync" }));
    await waitFor(() =>
      expect(args.onCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          provider: "zendesk",
          connectionId: "help-1",
          items: [
            { kind: "section", id: "501", title: "First steps" },
            { kind: "section", id: "601", title: "Invoices and refunds" },
          ],
          includeDrafts: true,
          publishTranslations: false,
        }),
      ),
    );
  },
};

/** Notion asks which pages and databases to bring in. Pages without a title still get a name. */
export const Notion: Story = {
  args: { content: notionContent },
  play: async ({ args }) => {
    const body = within(document.body);
    const dialog = await openDialog();
    await userEvent.click(dialog.getByRole("combobox", { name: "Service" }));
    await userEvent.click(await body.findByRole("option", { name: /Notion/ }));
    await userEvent.click(dialog.getByRole("button", { name: "Add sync" }));
    await expect(await dialog.findByText("Choose what to bring in.")).toBeInTheDocument();
    await expect(args.onCreate).not.toHaveBeenCalled();
    await userEvent.click(dialog.getByRole("button", { name: /^Pages and databases:/ }));
    await userEvent.click(await body.findByRole("option", { name: /Handbook/ }));
    await expect(body.getByRole("option", { name: /Untitled/ })).toBeInTheDocument();
    await userEvent.click(body.getByRole("option", { name: /Help articles/ }));
    await userEvent.keyboard("{Escape}");
    await userEvent.click(dialog.getByRole("button", { name: "Add sync" }));
    await waitFor(() =>
      expect(args.onCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          provider: "notion",
          items: [
            { kind: "page", id: "page-1", title: "Handbook" },
            { kind: "database", id: "db-1", title: "Help articles" },
          ],
        }),
      ),
    );
  },
};

/** Intercom asks for a Help Center first. Another Help Center has other collections. */
export const Intercom: Story = {
  args: { content: intercomContent },
  play: async ({ args }) => {
    const body = within(document.body);
    const dialog = await openDialog();
    await userEvent.click(dialog.getByRole("combobox", { name: "Service" }));
    await userEvent.click(await body.findByRole("option", { name: /Intercom/ }));
    await expect(await dialog.findByRole("button", { name: /^Collections:/ })).toBeDisabled();
    await userEvent.click(dialog.getByRole("button", { name: "Add sync" }));
    await expect(await dialog.findByText("Choose a Help Center.")).toBeInTheDocument();
    await userEvent.click(dialog.getByRole("button", { name: /^Help Center:/ }));
    await userEvent.click(await body.findByRole("option", { name: /Harbour Help/ }));
    await userEvent.click(
      await dialog.findByRole("button", { name: "Collections: All collections" }),
    );
    await userEvent.click(await body.findByRole("option", { name: /Visits/ }));
    await userEvent.keyboard("{Escape}");
    await userEvent.click(dialog.getByRole("button", { name: "Add sync" }));
    await waitFor(() =>
      expect(args.onCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          provider: "intercom",
          container: { id: "77", title: "Harbour Help" },
          items: [{ kind: "collection", id: "11", title: "Visits" }],
        }),
      ),
    );
  },
};

/** Datasets often have the same name, so the menu lists them under their project. */
export const Sanity: Story = {
  args: { content: sanityContent },
  play: async ({ args }) => {
    const body = within(document.body);
    const dialog = await openDialog();
    await userEvent.click(dialog.getByRole("combobox", { name: "Service" }));
    await userEvent.click(await body.findByRole("option", { name: /Sanity/ }));
    await userEvent.click(await dialog.findByRole("button", { name: /^Dataset:/ }));
    await expect(await body.findByText("Travel")).toBeInTheDocument();
    await userEvent.click(body.getByRole("option", { name: "staging" }));
    await userEvent.click(await dialog.findByRole("button", { name: /^Document types:/ }));
    await userEvent.click(await body.findByRole("option", { name: /Blog post/ }));
    await userEvent.keyboard("{Escape}");
    await userEvent.click(dialog.getByRole("button", { name: "Add sync" }));
    await waitFor(() =>
      expect(args.onCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          container: { id: "ab1/staging", title: "Harbour / staging" },
          items: [{ kind: "document_type", id: "blogPost", title: "Blog post" }],
        }),
      ),
    );
  },
};

/** Webflow asks which collections to bring in. */
export const Webflow: Story = {
  args: { content: webflowContent },
  play: async ({ args }) => {
    const body = within(document.body);
    const dialog = await openDialog();
    await userEvent.click(dialog.getByRole("combobox", { name: "Service" }));
    await userEvent.click(await body.findByRole("option", { name: /Webflow/ }));
    await userEvent.click(dialog.getByRole("button", { name: "Add sync" }));
    await expect(await dialog.findByText("Choose what to bring in.")).toBeInTheDocument();
    await userEvent.click(dialog.getByRole("button", { name: /^Collections:/ }));
    await userEvent.click(await body.findByRole("option", { name: /Blog posts/ }));
    await userEvent.keyboard("{Escape}");
    await userEvent.click(dialog.getByRole("button", { name: "Add sync" }));
    await waitFor(() =>
      expect(args.onCreate).toHaveBeenCalledWith(
        expect.objectContaining({ provider: "webflow", connectionId: "site-1" }),
      ),
    );
  },
};

/** Storyblok brings in every story until people choose folders. */
export const Storyblok: Story = {
  args: { content: storyblokContent },
  play: async () => {
    const body = within(document.body);
    const dialog = await openDialog();
    await userEvent.click(dialog.getByRole("combobox", { name: "Service" }));
    await userEvent.click(await body.findByRole("option", { name: /Storyblok/ }));
    await userEvent.click(
      dialog.getByRole("button", { name: "Folders: Everything in the connection" }),
    );
    await expect(await body.findByText("archive/harbour")).toBeInTheDocument();
  },
};

/** Braze has several kinds of messages, listed under their own headings. */
export const Braze: Story = {
  args: { content: brazeContent },
  play: async ({ args }) => {
    const body = within(document.body);
    const dialog = await openDialog();
    await userEvent.click(dialog.getByRole("combobox", { name: "Service" }));
    await userEvent.click(await body.findByRole("option", { name: /Braze/ }));
    await userEvent.click(dialog.getByRole("button", { name: "Messages: Choose messages" }));
    await expect(await body.findByText("Content Blocks")).toBeInTheDocument();
    await userEvent.click(body.getByRole("option", { name: "Welcome" }));
    await userEvent.click(body.getByRole("option", { name: "Summer sale" }));
    await userEvent.keyboard("{Escape}");
    await userEvent.click(dialog.getByRole("button", { name: "Add sync" }));
    await waitFor(() =>
      expect(args.onCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          provider: "braze",
          items: [
            { kind: "template", id: "t-1", title: "Welcome" },
            { kind: "campaign", id: "c-1", title: "Summer sale" },
          ],
        }),
      ),
    );
  },
};

/** The help says that Iterable uses a translation from the next send. */
export const Iterable: Story = {
  args: { content: iterableContent },
  play: async () => {
    const body = within(document.body);
    const dialog = await openDialog();
    await userEvent.click(dialog.getByRole("combobox", { name: "Service" }));
    await userEvent.click(await body.findByRole("option", { name: /Iterable/ }));
    await expect(await dialog.findByText(/from the next send/)).toBeInTheDocument();
    await userEvent.click(dialog.getByRole("button", { name: /^Messages:/ }));
    await expect(await body.findByText("Snippets")).toBeInTheDocument();
  },
};

/** Two kinds of messages can have the same number, and choosing one leaves the other alone. */
export const CustomerIo: Story = {
  args: { content: customerIoContent },
  play: async ({ args }) => {
    const body = within(document.body);
    const dialog = await openDialog();
    await userEvent.click(dialog.getByRole("combobox", { name: "Service" }));
    await userEvent.click(await body.findByRole("option", { name: /Customer\.io/ }));
    await userEvent.click(dialog.getByRole("button", { name: /^Messages:/ }));
    await userEvent.click(await body.findByRole("option", { name: "Onboarding" }));
    await userEvent.click(body.getByRole("option", { name: "Receipt" }));
    await userEvent.click(body.getByRole("option", { name: "Onboarding" }));
    await userEvent.keyboard("{Escape}");
    await userEvent.click(dialog.getByRole("button", { name: "Add sync" }));
    await waitFor(() =>
      expect(args.onCreate).toHaveBeenCalledWith(
        expect.objectContaining({ items: [{ kind: "transactional", id: "3", title: "Receipt" }] }),
      ),
    );
  },
};

/** Loops brings in every email until people choose some. */
export const Loops: Story = {
  args: { content: loopsContent },
  play: async () => {
    const body = within(document.body);
    const dialog = await openDialog();
    await userEvent.click(dialog.getByRole("combobox", { name: "Service" }));
    await userEvent.click(await body.findByRole("option", { name: /Loops/ }));
    await userEvent.click(dialog.getByRole("button", { name: "Messages: Every email" }));
    await expect(await body.findByText("Workflows")).toBeInTheDocument();
  },
};

export const HubSpot: Story = {
  args: { content: hubspotContent },
  play: async ({ args }) => {
    const body = within(document.body);
    const dialog = await openDialog();
    await userEvent.click(dialog.getByRole("combobox", { name: "Service" }));
    await userEvent.click(await body.findByRole("option", { name: /HubSpot/ }));
    await userEvent.click(dialog.getByRole("button", { name: "Add sync" }));
    await expect(await dialog.findByText("Choose what to bring in.")).toBeInTheDocument();
    await expect(args.onCreate).not.toHaveBeenCalled();
    await userEvent.click(dialog.getByRole("button", { name: /^Emails, blog posts and forms:/ }));
    await userEvent.click(await body.findByRole("option", { name: "Launch" }));
    await userEvent.click(body.getByRole("option", { name: "Newsletter sign-up" }));
  },
};

/** Mailchimp brings in everything until people choose something. */
export const Mailchimp: Story = {
  args: { content: mailchimpContent },
  play: async ({ args }) => {
    const body = within(document.body);
    const dialog = await openDialog();
    await userEvent.click(dialog.getByRole("combobox", { name: "Service" }));
    await userEvent.click(await body.findByRole("option", { name: /Mailchimp/ }));
    await userEvent.click(dialog.getByRole("button", { name: "Add sync" }));
    await waitFor(() =>
      expect(args.onCreate).toHaveBeenCalledWith(
        expect.objectContaining({ provider: "mailchimp", items: [] }),
      ),
    );
  },
};

/** The account has to be connected again, which people do in Integrations. */
export const GoogleDriveNeedsReconnect: Story = {
  args: { content: { ...googleDriveContent, items: [], isError: true } },
  play: async () => {
    const dialog = await openDialog();
    await userEvent.click(dialog.getByRole("combobox", { name: "Service" }));
    await userEvent.click(await within(document.body).findByRole("option", { name: /Drive/ }));
    await expect(await dialog.findByText(/[Cc]onnect .* again/)).toBeInTheDocument();
    await expect(dialog.getByRole("link", { name: "Open Integrations" })).toBeInTheDocument();
  },
};

/** Folders can have the same name, so the menu shows where each one is. */
export const GoogleDrive: Story = {
  args: {
    content: googleDriveContent,
    connections: {
      ...loaded,
      data: {
        ...connections,
        services: {
          ...connections.services,
          google_drive: { status: "connected", connections: [] },
        },
      },
    },
  },
  play: async () => {
    const body = within(document.body);
    const dialog = await openDialog();
    await userEvent.click(dialog.getByRole("combobox", { name: "Service" }));
    await userEvent.click(await body.findByRole("option", { name: /Drive/ }));
    await userEvent.click(dialog.getByRole("button", { name: /^Folders and files:/ }));
    await expect(await body.findByText("Marketing / Campaigns / Website")).toBeInTheDocument();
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
      commitMessage: "WEB-12 Update translations",
      contentTypeIds: [],
      container: null,
      items: [],
      includeDrafts: false,
      publishTranslations: false,
      includeSubpages: false,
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
        services: {
          zendesk: { status: "not_connected", connections: [] },
          notion: { status: "not_connected", connections: [] },
          google_drive: { status: "not_connected", connections: [] },
          intercom: { status: "not_connected", connections: [] },
          sanity: { status: "not_connected", connections: [] },
          webflow: { status: "not_connected", connections: [] },
          storyblok: { status: "not_connected", connections: [] },
          braze: { status: "not_connected", connections: [] },
          iterable: { status: "not_connected", connections: [] },
          customer_io: { status: "not_connected", connections: [] },
          loops: { status: "not_connected", connections: [] },
          hubspot: { status: "not_connected", connections: [] },
          mailchimp: { status: "not_connected", connections: [] },
        },
        account: null,
      },
    },
  },
};

export const Loading: Story = {
  args: { connections: { data: undefined, isLoaded: false, isPrevious: false, isError: false } },
};
