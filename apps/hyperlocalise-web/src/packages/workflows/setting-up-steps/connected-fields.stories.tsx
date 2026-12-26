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
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import { createDefaultConfig } from "@/lib/visual-workflows/catalog/node-catalog";
import type { BoundPort } from "@/packages/workflows/using-earlier-steps/bound-field";

import { CredentialField } from "./credential-field";
import { StepChannelField } from "./step-channel-field";
import { StepIssueDestinationField, type IssueDestinations } from "./step-issue-destination-field";
import { StepDataPanel, WorkflowJsonField, WorkflowJsonValue } from "./step-data-panel";

const PORT: BoundPort = {
  id: "channelId",
  type: "string",
  required: true,
  fields: [],
  stepTitle: () => "Create job",
};

const meta = {
  title: "Packages/Workflows/Setting up steps/Connected fields",
  decorators: [
    (Story) => (
      <main className="max-w-md p-6">
        <Story />
      </main>
    ),
  ],
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

function ChannelStory({ listed }: { listed: boolean }) {
  const [value, setValue] = useState("");
  return (
    <StepChannelField
      id="channel"
      label="Channel ID"
      value={value}
      onChange={setValue}
      port={PORT}
      channels={
        listed
          ? [
              { id: "C1", name: "localization", isPrivate: false },
              { id: "C2", name: "launch", isPrivate: true },
            ]
          : []
      }
    />
  );
}

export const SlackChannel: Story = {
  render: () => <ChannelStory listed />,
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("combobox"));
    await userEvent.click(await screen.findByRole("option", { name: "#localization" }));
    await expect(canvas.getByRole("combobox")).toHaveTextContent("#localization");
  },
};

/** Slack isn't connected, so the channel is typed. */
export const SlackChannelTyped: Story = {
  render: () => <ChannelStory listed={false} />,
};

const onConnect = fn();

function DestinationStory({
  tracker,
  destinations,
}: {
  tracker: "linear" | "jira";
  destinations: IssueDestinations;
}) {
  const [value, setValue] = useState("");
  return (
    <StepIssueDestinationField
      id="destination"
      tracker={tracker}
      value={value}
      onChange={setValue}
      port={{ ...PORT, id: "destination" }}
      destinations={destinations}
      onConnect={onConnect}
    />
  );
}

export const LinearTeam: Story = {
  render: () => (
    <DestinationStory
      tracker="linear"
      destinations={{
        kind: "ready",
        options: [
          { value: "team-1", key: "LOC", name: "Localization" },
          { value: "team-2", key: "WEB", name: "Website" },
        ],
      }}
    />
  ),
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("combobox"));
    await userEvent.click(await screen.findByRole("option", { name: /Website/ }));
    await expect(canvas.getByRole("combobox")).toHaveTextContent("Website");
  },
};

/** The person has projects in two Jira sites, so each project names its site. */
export const JiraProject: Story = {
  render: () => (
    <DestinationStory
      tracker="jira"
      destinations={{
        kind: "ready",
        options: [
          { value: "a:1", key: "LOC", name: "Localization", siteName: "acme" },
          { value: "b:1", key: "LOC", name: "Localization", siteName: "acme-labs" },
        ],
      }}
    />
  ),
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("combobox"));
    await userEvent.click(await screen.findByRole("option", { name: /acme-labs/ }));
    await expect(canvas.getByRole("combobox")).toHaveTextContent("acme-labs");
  },
};

export const JiraNotConnected: Story = {
  render: () => <DestinationStory tracker="jira" destinations={{ kind: "not_connected" }} />,
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Connect Jira" }));
    await expect(onConnect).toHaveBeenCalled();
  },
};

const onSave = fn(async () => "new");

function CredentialStory() {
  const [value, setValue] = useState<string>();
  return (
    <CredentialField
      credentials={[{ id: "crm", name: "CRM key" }]}
      value={value}
      onChange={setValue}
      onSave={onSave}
    />
  );
}

export const Credential: Story = {
  render: () => <CredentialStory />,
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByText("Add credential"));
    await userEvent.type(canvas.getByLabelText("Credential name"), "CMS key");
    await userEvent.type(canvas.getByLabelText("Secret value"), "secret");
    await userEvent.click(canvas.getByRole("button", { name: "Save credential" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ name: "CMS key", value: "secret" }));
  },
};

/** What an HTTP step's own form doesn't show: the secret it sends. */
export const StepSecrets: Story = {
  render: () => (
    <StepDataPanel
      section="settings"
      node={{
        id: "request",
        type: "action.http",
        position: { x: 0, y: 0 },
        data: {
          catalogType: "action.http",
          config: createDefaultConfig("action.http"),
          runStatus: "idle",
        },
      }}
      edges={[]}
      onChange={() => {}}
      credentialField={(field) => (
        <CredentialField
          {...field}
          credentials={[{ id: "crm", name: "CRM key" }]}
          onSave={onSave}
        />
      )}
    />
  ),
};

function JsonStory() {
  const [value, setValue] = useState<unknown>({ fileId: "file_1" });
  return (
    <div className="grid gap-4">
      <WorkflowJsonField
        label="Values"
        value={value}
        validate={(next) => typeof next === "object"}
        onChange={setValue}
      />
      <WorkflowJsonValue value={value} />
    </div>
  );
}

export const Json: Story = {
  render: () => <JsonStory />,
};
