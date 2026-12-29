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
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import { Text } from "@/components/ui/typography";
import {
  createAssignmentRule,
  createDefaultConfig,
} from "@/lib/visual-workflows/catalog/node-catalog";
import type {
  VisualCatalogType,
  VisualNodeConfig,
  VisualWorkflowRfNode,
} from "@/lib/visual-workflows/schema/types";

import { StepIssueDestinationField } from "@/packages/workflows/setting-up-steps/step-issue-destination-field";

import type { StepResources } from "./step-resources";
import { StepSettings, type ConnectedStepFields, type WebhookUrl } from "./step-settings";

const RESOURCES: StepResources = {
  projects: [
    { id: "project_web", name: "Website" },
    { id: "project_app", name: "Mobile app" },
  ],
  projectsLoading: false,
  members: [{ userId: "user_1", workosUserId: "workos_1", label: "Aiko Tanaka" }],
  teams: [{ id: "team_1", label: "Japanese reviewers" }],
  taskTeams: [{ id: "team_1", label: "Japanese reviewers" }],
  modelKeys: [],
  defaultModelKey: null,
  machineTranslationEngines: [],
  machineTranslationEnginesKnown: true,
  defaultTranslationChoice: null,
  modelKeysKnown: true,
  modelKeysLoading: false,
  repositories: [],
  gitlabProjects: [],
  bitbucketRepositories: [],
  workflows: [],
  githubConnected: false,
  gitlabConnected: false,
  bitbucketConnected: false,
  resourceOptionsFor: () => [],
};

const CONNECTED_FIELDS: ConnectedStepFields = {
  channelField: () => null,
  issueDestinationField: (field) => (
    <StepIssueDestinationField
      {...field}
      destinations={{
        kind: "ready",
        options: [
          { value: "team-1", key: "LOC", name: "Localization" },
          { value: "team-2", key: "WEB", name: "Website" },
        ],
      }}
      onConnect={fn()}
    />
  ),
  workWhatLine: () => null,
  taskSplitField: () => null,
  sourceUploadFields: () => null,
  testDataPanel: () => <Text>The step's test data goes here.</Text>,
};

function step(
  type: VisualCatalogType,
  config: VisualNodeConfig = createDefaultConfig(type),
): VisualWorkflowRfNode {
  return {
    id: "step",
    type,
    position: { x: 0, y: 0 },
    data: { catalogType: type, config, runStatus: "idle" },
  };
}

const onBack = fn();
const onChangeConfig = fn();

function SettingsStory({
  type,
  config,
  webhookUrl = { status: "unsaved" },
}: {
  type: VisualCatalogType;
  config?: VisualNodeConfig;
  webhookUrl?: WebhookUrl;
}) {
  const [node, setNode] = useState(() => step(type, config));
  return (
    <StepSettings
      node={node}
      nodes={[node]}
      resources={RESOURCES}
      connectedFields={CONNECTED_FIELDS}
      webhookUrl={webhookUrl}
      jobTemplates={[]}
      onCreateJobTemplate={async () => ({ ok: false, error: "not_available" })}
      issues={[]}
      testData={{}}
      onChangeTestData={fn()}
      onChangeContract={fn()}
      onBack={onBack}
      onChangeConfig={(config) => {
        onChangeConfig(config);
        setNode((current) => ({ ...current, data: { ...current.data, config } }));
      }}
      onChangeNodeType={(next) => setNode(step(next))}
      onDeleteNode={fn()}
    />
  );
}

const meta = {
  title: "Packages/Workflows/Changing step settings",
  decorators: [
    (Story) => (
      <main className="flex h-screen max-w-md flex-col">
        <Story />
      </main>
    ),
  ],
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** A step that calls a web address. */
export const HttpRequest: Story = {
  render: () => <SettingsStory type="action.http" />,
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("tab", { name: "Outputs" }));
    await waitFor(() =>
      expect(canvas.getByRole("tab", { name: "Outputs" })).toHaveAttribute("aria-selected", "true"),
    );
  },
};

/** A trigger whose address is there once the workflow is saved. */
export const Webhook: Story = {
  render: () => (
    <SettingsStory
      type="trigger.webhook"
      webhookUrl={{ status: "ready", url: "https://example.com/hooks/abc123" }}
    />
  ),
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(
        within(canvasElement).getByDisplayValue("https://example.com/hooks/abc123"),
      ).toBeVisible(),
    );
  },
};

export const WebhookNotSaved: Story = {
  render: () => <SettingsStory type="trigger.webhook" />,
};

/** Any task can be applied from the workspace's templates; here there are none yet. */
export const NoJobTemplates: Story = {
  render: () => <SettingsStory type="action.apply_job_template" />,
};

/** The teams or projects to choose from show once Linear or Jira is picked. */
export const CreateIssue: Story = {
  render: () => <SettingsStory type="action.create_issue" />,
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("combobox", { name: "Create in" }));
    await userEvent.click(await screen.findByRole("option", { name: "Linear" }));
    await userEvent.click(await canvas.findByRole("combobox", { name: "Team" }));
    await userEvent.click(await screen.findByRole("option", { name: /Localization/ }));
    await waitFor(() =>
      expect(onChangeConfig).toHaveBeenLastCalledWith(
        expect.objectContaining({ tracker: "linear", destination: "team-1" }),
      ),
    );
  },
};

/** The first rule that fits wins, so the rules have numbers and people put them in order. */
export const AssignmentRules: Story = {
  render: () => (
    <SettingsStory
      type="action.pick_assignee"
      config={{
        ...(createDefaultConfig("action.pick_assignee") as Extract<
          VisualNodeConfig,
          { kind: "action.pick_assignee" }
        >),
        rules: [
          { id: "fr", name: "", locales: "fr-FR", assigneeIds: ["workos_1"] },
          { id: "legal", name: "Legal texts", locales: "de-DE, ja-JP", assigneeIds: ["workos_1"] },
          { id: "new", name: "", locales: "es-ES", assigneeIds: [] },
        ].map((rule) => ({ ...createAssignmentRule(), ...rule })),
      }}
    />
  ),
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Move Legal texts up" }));
    await expect(onChangeConfig).toHaveBeenLastCalledWith(
      expect.objectContaining({
        rules: [
          expect.objectContaining({ id: "legal" }),
          expect.objectContaining({ id: "fr" }),
          expect.objectContaining({ id: "new" }),
        ],
      }),
    );
  },
};

/** The fields of an object, each with a type and a value. */
export const ObjectFields: Story = {
  render: () => (
    <SettingsStory
      type="logic.create_object"
      config={{
        kind: "logic.create_object",
        fields: [
          { id: "title", name: "title", type: "string", defaultValue: "" },
          { id: "count", name: "count", type: "number", defaultValue: 0 },
          { id: "language", name: "language", type: "string" },
        ],
      }}
    />
  ),
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Move count up" }));
    await expect(canvas.getByRole("textbox", { name: "Object field 1 name" })).toHaveValue("count");
  },
};
