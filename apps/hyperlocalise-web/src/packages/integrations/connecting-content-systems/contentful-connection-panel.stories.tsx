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

import {
  ExpandableStory,
  serviceFixture,
} from "@/packages/integrations/browsing-integrations/connections.fixture";

import {
  ContentfulConnectionPanel,
  type ContentfulConnection,
  type ContentfulConnectionForm,
} from "./contentful-connection-panel";

const connection: ContentfulConnection = {
  id: "1",
  displayName: "Help center",
  spaceId: "acme",
  environmentId: "master",
  maskedTokenSuffix: "wxyz",
  validationStatus: "connected",
  validationMessage: null,
  webhook: {
    providerWebhookId: "webhook_1",
    url: "https://app.example.com/webhooks/contentful",
    lastDeliveredAt: null,
    lastError: null,
  },
};

const form: ContentfulConnectionForm = {
  displayName: "Help center",
  spaceId: "acme",
  environmentId: "master",
  contentTypeIds: ["page"],
  accessToken: "",
};

const meta = {
  title: "Packages/Integrations/Connecting content systems/Contentful",
  component: ContentfulConnectionPanel,
  args: {
    service: serviceFixture("Contentful", "Entries and content types"),
    connection,
    isLoading: false,
    canManage: true,
    expanded: false,
    form,
    contentTypes: {
      isLoading: false,
      error: null,
      data: [
        { id: "page", name: "Page" },
        { id: "post", name: "Post" },
      ],
    },
    webhookSecret: "",
    onExpandedChange: fn(),
    onFormChange: fn(),
    onSave: fn(async () => {}),
    onDisconnect: fn(async () => {}),
  },
  render: (args) => (
    <ExpandableStory>
      {(state) => <ContentfulConnectionPanel {...args} {...state} />}
    </ExpandableStory>
  ),
  parameters: { layout: "padded" },
} satisfies Meta<typeof ContentfulConnectionPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NotConnected: Story = {
  args: {
    connection: null,
    form: { ...form, spaceId: "", contentTypeIds: [] },
    contentTypes: { isLoading: false, error: null },
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Connect" }));
    await expect(await canvas.findByRole("button", { name: "Save connection" })).toBeDisabled();
  },
};

export const Connected: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Manage" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Post" }));
    await expect(args.onFormChange).toHaveBeenCalledWith(
      expect.objectContaining({ contentTypeIds: ["page", "post"] }),
    );
    await userEvent.click(canvas.getByRole("button", { name: "Update connection" }));
    await expect(args.onSave).toHaveBeenCalled();
  },
};

/** The secret of a new webhook is shown once. */
export const NewWebhook: Story = {
  args: { webhookSecret: "example-secret" },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Manage" }));
    await waitFor(() => expect(canvas.getByText(/example-secret/)).toBeVisible());
  },
};

export const ContentTypesLoading: Story = {
  args: { contentTypes: { isLoading: true, error: null } },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Manage" }));
  },
};

export const ContentTypesFailed: Story = {
  args: { contentTypes: { isLoading: false, error: new Error("Contentful rejected the token.") } },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Manage" }));
    await waitFor(() => expect(canvas.getByText("Contentful rejected the token.")).toBeVisible());
  },
};

export const Disconnect: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Manage" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Disconnect" }));
    await userEvent.click(await screen.findByRole("button", { name: "Disconnect Contentful" }));
    await waitFor(() => expect(args.onDisconnect).toHaveBeenCalled());
  },
};

export const ReadOnly: Story = { args: { canManage: false } };

export const Loading: Story = { args: { isLoading: true } };

export const LastTestFailed: Story = {
  args: {
    connection: {
      ...connection,
      validationStatus: "error",
      validationMessage: "Contentful didn't accept the token.",
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Couldn't connect")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Reconnect" }));
    await waitFor(() =>
      expect(canvas.getByText("Contentful didn't accept the token.")).toBeVisible(),
    );
  },
};
