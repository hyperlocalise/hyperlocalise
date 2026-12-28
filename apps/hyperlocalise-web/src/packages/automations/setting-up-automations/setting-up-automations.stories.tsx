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
import { expect, fn, userEvent } from "storybook/test";

import {
  createDefaultWorkspaceAutomationFormState,
  type WorkspaceAutomationFormState,
} from "@/lib/agents/workspace-automation-view-model";

import type { AutomationConnections } from "./automation-connections";
import { AutomationEditor } from "./automation-editor";

const CONNECTIONS: AutomationConnections = {
  projects: [
    {
      id: "project_web",
      name: "Website",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR", "ja-JP"],
    },
  ],
  projectsLoading: false,
  projectsFailed: false,
  repositories: [],
  gitlabProjects: [],
  gitlabProjectsFailed: false,
  bitbucketRepositories: [],
  bitbucketRepositoriesFailed: false,
  crowdinLiveProjects: [],
  contentfulConnections: [],
  webflowConnections: [],
  storyblokConnections: [],
  zendeskConnections: [],
  mcpServerConnections: [],
  semrushConnections: [],
  zernioConnections: [],
  githubConnected: false,
  gitlabConnected: false,
  bitbucketConnected: false,
  crowdinConnected: false,
  slackConnected: false,
  emailConnected: true,
  emailProviderConnected: true,
  ahrefsConnected: false,
  intercomConnected: false,
  googleDriveConnected: false,
  sanityConnected: false,
  webflowConnected: false,
  storyblokConnected: false,
  zendeskConnected: false,
  notionConnected: false,
  brazeConnected: false,
  customerIoConnected: false,
  iterableConnected: false,
  loopsConnected: false,
  hubspotConnected: false,
  mailchimpConnected: false,
  skillConnections: { email: true, slack: false },
};

const onChange = fn();

function EditorStory({
  errors = {},
  mode = "create",
  ...initial
}: Partial<WorkspaceAutomationFormState> & {
  errors?: Record<string, string | undefined>;
  mode?: "create" | "detail";
}) {
  const [form, setForm] = useState<WorkspaceAutomationFormState>(() => ({
    ...createDefaultWorkspaceAutomationFormState(),
    ...initial,
  }));
  return (
    <AutomationEditor
      form={form}
      errors={errors}
      mode={mode}
      connections={CONNECTIONS}
      onChange={(next) => {
        onChange(next);
        setForm(next);
      }}
      renderTriggerSettings={() => null}
      renderToolSettings={() => null}
      renderToolValues={() => null}
      renderIntegrationsLink={(words) => <a href="#integrations">{words}</a>}
      guidelineLink={<a href="#guideline">Guideline</a>}
    />
  );
}

const meta = {
  title: "Packages/Automations/Setting up automations",
  decorators: [
    (Story) => (
      <main className="p-6">
        <Story />
      </main>
    ),
  ],
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const NewAutomation: Story = {
  render: () => <EditorStory />,
  play: async ({ canvas }) => {
    await userEvent.type(await canvas.findByRole("textbox", { name: "Automation name" }), "Digest");
    await expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ name: "Digest" }));
  },
};

/** Slack is chosen, but the workspace hasn't connected it. */
export const ToolNotConnected: Story = {
  render: () => (
    <EditorStory name="Weekly digest" instructions="Say what is untranslated." slackEnabled />
  ),
};

/** A saved automation also shows its runs. */
export const SavedAutomation: Story = {
  render: () => (
    <EditorStory
      mode="detail"
      name="Weekly digest"
      instructions="Say what is untranslated."
      emailEnabled
    />
  ),
  play: async ({ canvas }) => {
    const history = await canvas.findByRole("tab", { name: "Run History" });
    await userEvent.click(history);
    await expect(history).toHaveAttribute("aria-selected", "true");
  },
};

export const WithProblems: Story = {
  render: () => (
    <EditorStory
      errors={{ name: "Name is required.", instructions: "Instructions are required." }}
    />
  ),
};
