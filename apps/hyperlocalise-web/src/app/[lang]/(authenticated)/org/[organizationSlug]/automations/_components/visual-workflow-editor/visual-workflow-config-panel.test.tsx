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
// @vitest-environment happy-dom

import type { MachineTranslationChoice } from "@/lib/providers/shared/model-preferences";
import { useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ModelChoice } from "@/lib/providers/shared/model-preferences";
import type { Editor } from "@tiptap/core";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  createDefaultConfig,
  getVisualNodeDimensions,
} from "@/lib/visual-workflows/catalog/node-catalog";
import type {
  VisualAssignmentRule,
  VisualNodeConfig,
  VisualObjectField,
  VisualTranslationModel,
  VisualWorkflowRfNode,
} from "@/lib/visual-workflows/schema/types";

import { VisualWorkflowConfigPanel } from "./visual-workflow-config-panel";

const resourceOptionsMock = vi.hoisted(() => ({
  resourceOptionsFor: vi.fn(() => [{ id: "repo-1", label: "acme/web", resourceKey: "acme/web" }]),
  projectsLoading: false,
  noProjects: false,
  modelKeys: [{ provider: "anthropic", defaultModel: "claude-sonnet-5" }] as {
    provider: string;
    defaultModel: string;
  }[],
  machineTranslationEngines: [] as MachineTranslationChoice[],
  defaultTranslationChoice: null as ModelChoice | null,
  repositories: [{ id: "repo-1", fullName: "acme/web", enabled: true, archived: false }],
  gitlabProjects: [{ id: 42, pathWithNamespace: "acme/platform" }],
  bitbucketRepositories: [{ uuid: "{r1}", fullName: "acme/site" }],
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: { project: { files: async () => ({ files: [] }) } },
    loading: false,
  }),
}));

vi.mock("./visual-workflow-resource-options", () => ({
  useVisualWorkflowResourceOptions: () => ({
    projects:
      resourceOptionsMock.projectsLoading || resourceOptionsMock.noProjects
        ? []
        : [
            { id: "project-1", name: "Acme", source: "native", sourceLocale: "en-US" },
            { id: "project-en", name: "Website", source: "native", sourceLocale: "en-US" },
          ],
    projectsLoading: resourceOptionsMock.projectsLoading,
    members: [
      { userId: "11111111-1111-4111-8111-111111111111", workosUserId: "user_1", label: "Ana" },
    ],
    teams: [{ id: "22222222-2222-4222-8222-222222222222", label: "Reviewers" }],
    workflows: [
      {
        id: "11111111-1111-4111-8111-111111111111",
        name: "Enrich customer",
        publishedVersion: 3,
        publishedDefinition: {
          version: 3,
          nodes: [
            {
              id: "trigger",
              type: "trigger.manual",
              position: { x: 0, y: 0 },
              config: { kind: "trigger.manual" },
              outputFields: [{ path: "customerId", type: "string" }],
            },
            {
              id: "return",
              type: "flow.return",
              position: { x: 320, y: 0 },
              config: {
                kind: "flow.return",
                outputs: [{ id: "result-id", name: "result", type: "object" }],
              },
            },
          ],
          edges: [],
        },
      },
    ],
    resourceOptionsFor: resourceOptionsMock.resourceOptionsFor,
    repositories: resourceOptionsMock.repositories,
    gitlabProjects: resourceOptionsMock.gitlabProjects,
    bitbucketRepositories: resourceOptionsMock.bitbucketRepositories,
    modelKeys: resourceOptionsMock.modelKeys,
    defaultModelKey: resourceOptionsMock.modelKeys[0] ?? null,
    machineTranslationEngines: resourceOptionsMock.machineTranslationEngines,
    machineTranslationEnginesKnown: true,
    defaultTranslationChoice: resourceOptionsMock.defaultTranslationChoice,
    modelKeysLoading: false,
    modelKeysKnown: true,
  }),
}));

/** Replaces the text of a setting's rich text box, as typing over all of it would. */
function replaceText(textbox: HTMLElement, text: string) {
  const editor = (textbox as HTMLElement & { editor?: Editor }).editor;
  if (!editor) throw new Error("not a rich text box");
  act(() => {
    editor.chain().selectAll().insertContent(text).run();
  });
}

function renderPanel(ui: ReactNode) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(ui, {
    wrapper: ({ children }) => (
      <IntlProvider locale="en" messages={{}}>
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      </IntlProvider>
    ),
  });
}

function slackNode(id = "slack"): VisualWorkflowRfNode {
  return {
    id,
    type: "action.notify_slack",
    position: { x: 0, y: 0 },
    ...getVisualNodeDimensions("action.notify_slack"),
    data: {
      catalogType: "action.notify_slack",
      config: createDefaultConfig("action.notify_slack"),
      runStatus: "idle",
    },
  };
}

function triggerNode(type: VisualWorkflowRfNode["type"] = "trigger.manual"): VisualWorkflowRfNode {
  return {
    id: "t",
    type,
    position: { x: 0, y: 0 },
    ...getVisualNodeDimensions(type),
    data: {
      catalogType: type,
      config: createDefaultConfig(type),
      runStatus: "idle",
    },
  };
}

function waitNode(
  config: Extract<VisualWorkflowRfNode["data"]["config"], { kind: "flow.wait" }> = {
    kind: "flow.wait",
    mode: "duration",
    durationMs: 60_000,
  },
): VisualWorkflowRfNode {
  return {
    id: "wait",
    type: "flow.wait",
    position: { x: 0, y: 0 },
    ...getVisualNodeDimensions("flow.wait"),
    data: {
      catalogType: "flow.wait",
      config,
      runStatus: "idle",
    },
  };
}

function humanApprovalNode(): VisualWorkflowRfNode {
  return {
    id: "approval",
    type: "flow.human_approval",
    position: { x: 0, y: 0 },
    ...getVisualNodeDimensions("flow.human_approval"),
    data: {
      catalogType: "flow.human_approval",
      config: {
        kind: "flow.human_approval",
        reviewerType: "user",
        reviewerId: "user_1",
        prompt: "Approve this translation?",
      },
      runStatus: "idle",
    },
  };
}

function mergeNode(): VisualWorkflowRfNode {
  return {
    id: "merge",
    type: "logic.merge",
    position: { x: 0, y: 0 },
    ...getVisualNodeDimensions("logic.merge"),
    data: {
      catalogType: "logic.merge",
      config: {
        kind: "logic.merge",
        mode: "all",
        inputs: [
          { id: "email", name: "Email" },
          { id: "slack", name: "Slack" },
        ],
      },
      runStatus: "idle",
    },
  };
}

function sequenceNode(): VisualWorkflowRfNode {
  return {
    id: "sequence",
    type: "logic.sequence",
    position: { x: 0, y: 0 },
    ...getVisualNodeDimensions("logic.sequence"),
    data: {
      catalogType: "logic.sequence",
      config: {
        kind: "logic.sequence",
        outputs: [
          { id: "email", label: "Email" },
          { id: "slack", label: "Slack" },
        ],
      },
      runStatus: "idle",
    },
  };
}

function terminalNode(
  type: "flow.stop" | "flow.return" | "flow.fail",
  config: Extract<
    VisualWorkflowRfNode["data"]["config"],
    { kind: "flow.stop" | "flow.return" | "flow.fail" }
  >,
): VisualWorkflowRfNode {
  return {
    id: "terminal",
    type,
    position: { x: 0, y: 0 },
    ...getVisualNodeDimensions(type),
    data: { catalogType: type, config, runStatus: "idle" },
  };
}

function pickAssigneeCrowdinNode(id: string, fallbackAssigneeIds: string[]): VisualWorkflowRfNode {
  const config = createDefaultConfig("action.pick_assignee");
  if (config.kind !== "action.pick_assignee") {
    throw new Error("expected pick assignee config");
  }
  return {
    id,
    type: "action.pick_assignee",
    position: { x: 0, y: 0 },
    ...getVisualNodeDimensions("action.pick_assignee"),
    data: {
      catalogType: "action.pick_assignee",
      config: {
        ...config,
        peopleSource: "crowdin",
        fallbackAssigneeIds,
      },
      runStatus: "idle",
    },
  };
}

function callWorkflowNode(): VisualWorkflowRfNode {
  return {
    id: "call",
    type: "flow.call_workflow",
    position: { x: 0, y: 0 },
    ...getVisualNodeDimensions("flow.call_workflow"),
    data: {
      catalogType: "flow.call_workflow",
      config: {
        kind: "flow.call_workflow",
        workflowId: "11111111-1111-4111-8111-111111111111",
        version: 3,
        inputFields: [{ id: "customerId", name: "customerId", type: "string", required: true }],
        outputFields: [{ id: "result-id", name: "result", type: "object", required: true }],
        onError: "stop",
      },
      runStatus: "idle",
    },
  };
}

describe("VisualWorkflowConfigPanel", () => {
  it.each(["outputs", "errors"] as const)(
    "can omit Update Job %s again without clearing stored job data",
    async (field) => {
      let saved: VisualNodeConfig = createDefaultConfig("action.update_job");
      function Harness() {
        const [config, setConfig] = useState<VisualNodeConfig>({
          ...createDefaultConfig("action.update_job"),
          [field]: { ready: true },
        });
        const node = triggerNode("action.update_job");
        return (
          <VisualWorkflowConfigPanel
            node={{ ...node, data: { ...node.data, config } }}
            issues={[]}
            onBack={vi.fn()}
            onChangeNodeType={vi.fn()}
            onDeleteNode={vi.fn()}
            onChangeConfig={(next) => {
              saved = next;
              setConfig(next);
            }}
          />
        );
      }
      renderPanel(<Harness />);
      const textbox = screen.getByRole("textbox", {
        name: field === "outputs" ? "Outputs (optional)" : "Errors (optional)",
      });
      const editor = (textbox as HTMLElement & { editor: Editor }).editor;
      act(() => {
        editor.commands.clearContent();
      });
      await waitFor(() => expect(JSON.parse(JSON.stringify(saved))).not.toHaveProperty(field));
      expect(textbox).not.toHaveAttribute("aria-invalid", "true");
      replaceText(textbox, "null");
      await waitFor(() => expect(saved).toHaveProperty(field, null));
      replaceText(textbox, '{"ready":false}');
      await waitFor(() => expect(saved).toHaveProperty(field, { ready: false }));
      replaceText(textbox, "{");
      expect(saved).toHaveProperty(field, { ready: false });
      act(() => {
        editor.commands.clearContent();
      });
      await waitFor(() => expect(JSON.parse(JSON.stringify(saved))).not.toHaveProperty(field));
      cleanup();
    },
  );
  it("lets operators change the trigger type and delete the step", async () => {
    const user = userEvent.setup();
    const onChangeNodeType = vi.fn();
    const onDeleteNode = vi.fn();

    renderPanel(
      <VisualWorkflowConfigPanel
        node={triggerNode()}
        issues={[]}
        onBack={vi.fn()}
        onChangeConfig={vi.fn()}
        onChangeNodeType={onChangeNodeType}
        onDeleteNode={onDeleteNode}
      />,
    );

    await user.click(screen.getByRole("combobox", { name: "Trigger" }));
    await user.click(await screen.findByRole("option", { name: "GitHub" }));
    expect(onChangeNodeType).toHaveBeenCalledWith("trigger.github");

    // Delete sits in the panel's header beside Back, in the destructive style. Both are icons
    // that keep their names.
    const deleteStep = screen.getByRole("button", { name: "Delete step" });
    const back = screen.getByRole("button", { name: "Back" });
    expect(deleteStep.parentElement).toContainElement(back);
    expect(deleteStep).toHaveClass("text-destructive");
    expect(deleteStep).toHaveTextContent("");
    expect(back).toHaveTextContent("");
    await user.click(deleteStep);
    expect(onDeleteNode).toHaveBeenCalledOnce();
  });

  it("keeps Switch case ids when the case value changes", async () => {
    const user = userEvent.setup();
    const onChangeConfig = vi.fn();
    const node: VisualWorkflowRfNode = {
      id: "sw",
      type: "logic.switch",
      position: { x: 0, y: 0 },
      ...getVisualNodeDimensions("logic.switch"),
      data: {
        catalogType: "logic.switch",
        config: {
          kind: "logic.switch",
          expression: "status",
          cases: [
            { id: "case-pending", value: "pending" },
            { id: "case-ready", value: "ready" },
          ],
        },
        runStatus: "idle",
      },
    };

    renderPanel(
      <VisualWorkflowConfigPanel
        node={node}
        issues={[]}
        onBack={vi.fn()}
        onChangeConfig={onChangeConfig}
        onChangeNodeType={vi.fn()}
        onDeleteNode={vi.fn()}
      />,
    );

    await user.type(screen.getByPlaceholderText("Case 1"), "x");
    expect(onChangeConfig).toHaveBeenCalled();
    const lastConfig = onChangeConfig.mock.calls.at(-1)?.[0];
    expect(lastConfig).toMatchObject({
      kind: "logic.switch",
      cases: [
        { id: "case-pending", value: "pendingx" },
        { id: "case-ready", value: "ready" },
      ],
    });
  });

  it("persists default content sync resource options into node config", async () => {
    const onChangeConfig = vi.fn();
    renderPanel(
      <VisualWorkflowConfigPanel
        node={triggerNode("action.content_sync")}
        organizationSlug="acme"
        issues={[]}
        onBack={vi.fn()}
        onChangeConfig={onChangeConfig}
        onChangeNodeType={vi.fn()}
        onDeleteNode={vi.fn()}
      />,
    );

    await vi.waitFor(() => {
      expect(onChangeConfig).toHaveBeenCalled();
    });

    expect(onChangeConfig.mock.calls.at(-1)?.[0]).toMatchObject({
      kind: "action.content_sync",
      connectionId: "repo-1",
      resourceKey: "acme/web",
      projectFolder: "github/acme/web",
    });
  });

  it("shows labeled pickers for content sync instead of raw ids", () => {
    renderPanel(
      <VisualWorkflowConfigPanel
        node={triggerNode("action.content_sync")}
        organizationSlug="acme"
        issues={[]}
        onBack={vi.fn()}
        onChangeConfig={vi.fn()}
        onChangeNodeType={vi.fn()}
        onDeleteNode={vi.fn()}
      />,
    );

    expect(screen.getByRole("combobox", { name: "Project" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Source" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Resource" })).toBeInTheDocument();
    expect(screen.getByLabelText("Project folder")).toBeInTheDocument();
    expect(screen.queryByLabelText("GitHub repository ID")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Project ID Optional")).not.toBeInTheDocument();
  });

  it("shows the GitLab branch and language file path fields", async () => {
    const user = userEvent.setup();
    const onChangeConfig = vi.fn();
    const base = triggerNode("action.content_sync");
    const gitlabNode = {
      ...base,
      data: {
        ...base.data,
        config: {
          ...(base.data.config as Extract<
            VisualWorkflowRfNode["data"]["config"],
            { kind: "action.content_sync" }
          >),
          provider: "gitlab" as const,
        },
      },
    };
    renderPanel(
      <VisualWorkflowConfigPanel
        node={gitlabNode}
        organizationSlug="acme"
        issues={[]}
        onBack={vi.fn()}
        onChangeConfig={onChangeConfig}
        onChangeNodeType={vi.fn()}
        onDeleteNode={vi.fn()}
      />,
    );

    expect(screen.getByLabelText("Branch")).toHaveAttribute("placeholder", "Default branch");
    const paths = screen.getByLabelText("Language file paths");
    expect(paths).toHaveAttribute("placeholder", "for example {{locale}}.json");
    expect(screen.queryByLabelText(/language codes/i)).not.toBeInTheDocument();

    await user.type(paths, "x");
    expect(onChangeConfig.mock.calls.at(-1)?.[0].pathTemplate).toBe("x");

    await user.type(screen.getByLabelText(/^Commit message/), "y");
    expect(onChangeConfig.mock.calls.at(-1)?.[0].commitMessage).toBe("y");
  });

  it("offers Bitbucket as a content sync source with its language file path fields", async () => {
    const user = userEvent.setup();
    const onChangeConfig = vi.fn();
    resourceOptionsMock.resourceOptionsFor.mockImplementation((provider?: string) =>
      provider === "bitbucket"
        ? [{ id: "{r1}", label: "acme/site", resourceKey: "acme/site" }]
        : [{ id: "repo-1", label: "acme/web", resourceKey: "acme/web" }],
    );
    renderPanel(
      <VisualWorkflowConfigPanel
        node={triggerNode("action.content_sync")}
        organizationSlug="acme"
        issues={[]}
        onBack={vi.fn()}
        onChangeConfig={onChangeConfig}
        onChangeNodeType={vi.fn()}
        onDeleteNode={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("combobox", { name: "Source" }));
    await user.click(await screen.findByRole("option", { name: "Bitbucket" }));
    // Another source lists other repositories, so the chosen one is cleared.
    expect(onChangeConfig.mock.calls.at(-1)?.[0]).toMatchObject({
      provider: "bitbucket",
      connectionId: "",
      resourceKey: "",
    });

    const base = triggerNode("action.content_sync");
    const bitbucketNode = {
      ...base,
      data: {
        ...base.data,
        config: {
          ...(base.data.config as Extract<
            VisualWorkflowRfNode["data"]["config"],
            { kind: "action.content_sync" }
          >),
          provider: "bitbucket" as const,
          connectionId: "",
          resourceKey: "",
          projectFolder: "",
        },
      },
    };
    cleanup();
    renderPanel(
      <VisualWorkflowConfigPanel
        node={bitbucketNode}
        organizationSlug="acme"
        issues={[]}
        onBack={vi.fn()}
        onChangeConfig={onChangeConfig}
        onChangeNodeType={vi.fn()}
        onDeleteNode={vi.fn()}
      />,
    );
    expect(screen.getByLabelText("Language file paths")).toBeInTheDocument();
    await user.click(screen.getByRole("combobox", { name: "Resource" }));
    await user.click(await screen.findByRole("option", { name: "acme/site" }));
    expect(onChangeConfig.mock.calls.at(-1)?.[0]).toMatchObject({
      provider: "bitbucket",
      connectionId: "{r1}",
      resourceKey: "acme/site",
      projectFolder: "bitbucket/acme/site",
    });
    resourceOptionsMock.resourceOptionsFor.mockImplementation(() => [
      { id: "repo-1", label: "acme/web", resourceKey: "acme/web" },
    ]);
  });

  it("offers GitLab and Bitbucket repositories for find string context", async () => {
    const user = userEvent.setup();
    const onChangeConfig = vi.fn();
    renderPanel(
      <VisualWorkflowConfigPanel
        node={triggerNode("action.find_string_context")}
        organizationSlug="acme"
        issues={[]}
        onBack={vi.fn()}
        onChangeConfig={onChangeConfig}
        onChangeNodeType={vi.fn()}
        onDeleteNode={vi.fn()}
      />,
    );

    const repository = screen.getByRole("combobox", { name: "Code repository" });
    expect(repository).toHaveTextContent("All project repositories");
    await user.click(repository);
    expect(await screen.findByRole("option", { name: "acme/web" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "GitLab · acme/platform" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Bitbucket · acme/site" })).toBeInTheDocument();
    await user.click(screen.getByRole("option", { name: "GitLab · acme/platform" }));
    expect(onChangeConfig).toHaveBeenCalledWith(
      expect.objectContaining({ repositoryFullName: "gitlab:acme/platform" }),
    );
  });

  it("configures a Wait node and changes its mode", async () => {
    const user = userEvent.setup();
    const onChangeConfig = vi.fn();

    renderPanel(
      <VisualWorkflowConfigPanel
        node={waitNode()}
        issues={[]}
        onBack={vi.fn()}
        onChangeConfig={onChangeConfig}
        onChangeNodeType={vi.fn()}
        onDeleteNode={vi.fn()}
      />,
    );

    expect(screen.getByRole("textbox", { name: "Duration (ms)" })).toHaveTextContent("60000");

    await user.click(screen.getByRole("combobox", { name: "Wait mode" }));
    await user.click(await screen.findByRole("option", { name: "Until condition" }));

    expect(onChangeConfig).toHaveBeenCalledWith({
      kind: "flow.wait",
      mode: "condition",
      condition: "",
      pollingIntervalMs: 5_000,
      timeoutMs: 300_000,
    });
  });

  it("configures a Human Approval reviewer and protected request fields", async () => {
    const user = userEvent.setup();
    const onChangeConfig = vi.fn();

    renderPanel(
      <VisualWorkflowConfigPanel
        node={humanApprovalNode()}
        issues={[]}
        onBack={vi.fn()}
        onChangeConfig={onChangeConfig}
        onChangeNodeType={vi.fn()}
        onDeleteNode={vi.fn()}
      />,
    );

    expect(screen.getByRole("combobox", { name: "Reviewer or team ID" })).toHaveTextContent(
      "user_1",
    );
    expect(screen.getByRole("textbox", { name: "Approval request" })).toHaveTextContent(
      "Approve this translation?",
    );

    await user.click(screen.getByRole("combobox", { name: "Reviewer type" }));
    await user.click(await screen.findByRole("option", { name: "Team" }));

    expect(onChangeConfig).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "flow.human_approval", reviewerType: "team" }),
    );
  });

  it("sets how many hours a Human Approval reviewer has", () => {
    const onChangeConfig = vi.fn();

    renderPanel(
      <VisualWorkflowConfigPanel
        node={humanApprovalNode()}
        issues={[]}
        onBack={vi.fn()}
        onChangeConfig={onChangeConfig}
        onChangeNodeType={vi.fn()}
        onDeleteNode={vi.fn()}
      />,
    );

    fireEvent.change(screen.getByLabelText("Due in (hours)"), { target: { value: "48" } });

    expect(onChangeConfig).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: "flow.human_approval", dueInHours: 48 }),
    );
  });

  it("edits the bounded condition wait settings", async () => {
    const onChangeConfig = vi.fn();

    renderPanel(
      <VisualWorkflowConfigPanel
        node={waitNode({
          kind: "flow.wait",
          mode: "condition",
          condition: "status === 'ready'",
          pollingIntervalMs: 5_000,
          timeoutMs: 300_000,
        })}
        issues={[]}
        onBack={vi.fn()}
        onChangeConfig={onChangeConfig}
        onChangeNodeType={vi.fn()}
        onDeleteNode={vi.fn()}
      />,
    );

    expect(screen.getByRole("textbox", { name: "Condition" })).toHaveTextContent(
      "status === 'ready'",
    );
    expect(screen.getByRole("textbox", { name: "Polling interval (ms)" })).toHaveTextContent(
      "5000",
    );
    expect(screen.getByRole("textbox", { name: "Timeout (ms)" })).toHaveTextContent("300000");
    replaceText(screen.getByRole("textbox", { name: "Timeout (ms)" }), "600000");

    expect(onChangeConfig.mock.calls.at(-1)?.[0]).toMatchObject({
      kind: "flow.wait",
      mode: "condition",
      condition: "status === 'ready'",
      pollingIntervalMs: 5_000,
      timeoutMs: 600_000,
    });
  });

  it("edits an absolute Wait timestamp", async () => {
    const onChangeConfig = vi.fn();

    renderPanel(
      <VisualWorkflowConfigPanel
        node={waitNode({
          kind: "flow.wait",
          mode: "timestamp",
          timestamp: "2026-10-01T10:00:00.000Z",
        })}
        issues={[]}
        onBack={vi.fn()}
        onChangeConfig={onChangeConfig}
        onChangeNodeType={vi.fn()}
        onDeleteNode={vi.fn()}
      />,
    );

    const timestamp = screen.getByRole("textbox", { name: "Timestamp" });
    expect(timestamp).toHaveTextContent("2026-10-01T10:00:00.000Z");

    replaceText(timestamp, "2026-10-02T12:30:00.000Z");

    expect(onChangeConfig.mock.calls.at(-1)?.[0]).toEqual({
      kind: "flow.wait",
      mode: "timestamp",
      timestamp: "2026-10-02T12:30:00.000Z",
    });
  });

  it("renames a Merge input without changing its stable ID", () => {
    const onChangeConfig = vi.fn();

    renderPanel(
      <VisualWorkflowConfigPanel
        node={mergeNode()}
        issues={[]}
        onBack={vi.fn()}
        onChangeConfig={onChangeConfig}
        onChangeNodeType={vi.fn()}
        onDeleteNode={vi.fn()}
      />,
    );

    fireEvent.change(
      screen.getByRole("textbox", {
        name: "Input 1",
      }),
      {
        target: {
          value: "Customer email",
        },
      },
    );

    expect(onChangeConfig.mock.calls.at(-1)?.[0]).toMatchObject({
      kind: "logic.merge",
      inputs: [
        {
          id: "email",
          name: "Customer email",
        },
        {
          id: "slack",
          name: "Slack",
        },
      ],
    });
  });

  it("renames a Sequence output without changing its stable ID", () => {
    const onChangeConfig = vi.fn();

    renderPanel(
      <VisualWorkflowConfigPanel
        node={sequenceNode()}
        issues={[]}
        onBack={vi.fn()}
        onChangeConfig={onChangeConfig}
        onChangeNodeType={vi.fn()}
        onDeleteNode={vi.fn()}
      />,
    );

    fireEvent.change(
      screen.getByRole("textbox", {
        name: "Output 1",
      }),
      {
        target: {
          value: "Send customer email",
        },
      },
    );

    expect(onChangeConfig.mock.calls.at(-1)?.[0]).toMatchObject({
      kind: "logic.sequence",
      outputs: [
        {
          id: "email",
          label: "Send customer email",
        },
        {
          id: "slack",
          label: "Slack",
        },
      ],
    });
  });

  it("reorders Sequence outputs while preserving their stable IDs", async () => {
    const user = userEvent.setup();
    const onChangeConfig = vi.fn();

    renderPanel(
      <VisualWorkflowConfigPanel
        node={sequenceNode()}
        issues={[]}
        onBack={vi.fn()}
        onChangeConfig={onChangeConfig}
        onChangeNodeType={vi.fn()}
        onDeleteNode={vi.fn()}
      />,
    );

    await user.click(
      screen.getByRole("button", {
        name: "Move Slack up",
      }),
    );

    expect(onChangeConfig.mock.calls.at(-1)?.[0]).toMatchObject({
      kind: "logic.sequence",
      outputs: [
        {
          id: "slack",
          label: "Slack",
        },
        {
          id: "email",
          label: "Email",
        },
      ],
    });
  });

  it("removes a Sequence output by its position", async () => {
    const user = userEvent.setup();
    const onChangeConfig = vi.fn();

    renderPanel(
      <VisualWorkflowConfigPanel
        node={sequenceNode()}
        issues={[]}
        onBack={vi.fn()}
        onChangeConfig={onChangeConfig}
        onChangeNodeType={vi.fn()}
        onDeleteNode={vi.fn()}
      />,
    );

    await user.click(
      screen.getByRole("button", {
        name: "Remove output 1",
      }),
    );

    expect(onChangeConfig.mock.calls.at(-1)?.[0]).toMatchObject({
      kind: "logic.sequence",
      outputs: [
        {
          id: "slack",
          label: "Slack",
        },
      ],
    });
  });

  it("configures a Stop reason", async () => {
    const onChangeConfig = vi.fn();
    renderPanel(
      <VisualWorkflowConfigPanel
        node={terminalNode("flow.stop", { kind: "flow.stop", outcome: "completed" })}
        issues={[]}
        onBack={vi.fn()}
        onChangeConfig={onChangeConfig}
        onChangeNodeType={vi.fn()}
        onDeleteNode={vi.fn()}
      />,
    );

    fireEvent.change(screen.getByRole("textbox", { name: "Reason Optional" }), {
      target: { value: "Done early" },
    });
    expect(onChangeConfig.mock.calls.at(-1)?.[0]).toEqual({
      kind: "flow.stop",
      outcome: "completed",
      reason: "Done early",
    });
  });

  it("renames a Return output without changing its stable ID", async () => {
    const onChangeConfig = vi.fn();
    renderPanel(
      <VisualWorkflowConfigPanel
        node={terminalNode("flow.return", {
          kind: "flow.return",
          outputs: [{ id: "result-id", name: "result", type: "string" }],
        })}
        issues={[]}
        onBack={vi.fn()}
        onChangeConfig={onChangeConfig}
        onChangeNodeType={vi.fn()}
        onDeleteNode={vi.fn()}
      />,
    );

    fireEvent.change(screen.getByRole("textbox", { name: "Returned output 1" }), {
      target: { value: "orderId" },
    });
    expect(onChangeConfig).toHaveBeenLastCalledWith({
      kind: "flow.return",
      outputs: [{ id: "result-id", name: "orderId", type: "string" }],
    });
  });

  it("generates a unique Return output name after outputs are renamed", async () => {
    const user = userEvent.setup();
    const onChangeConfig = vi.fn();
    renderPanel(
      <VisualWorkflowConfigPanel
        node={terminalNode("flow.return", {
          kind: "flow.return",
          outputs: [{ id: "existing", name: "output2", type: "string" }],
        })}
        issues={[]}
        onBack={vi.fn()}
        onChangeConfig={onChangeConfig}
        onChangeNodeType={vi.fn()}
        onDeleteNode={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Add returned output" }));

    expect(onChangeConfig.mock.calls.at(-1)?.[0]).toMatchObject({
      outputs: [
        { id: "existing", name: "output2", type: "string" },
        { name: "output3", type: "unknown" },
      ],
    });
  });

  it("marks the settings an issue names", () => {
    const slack = slackNode();
    renderPanel(
      <VisualWorkflowConfigPanel
        node={slack}
        nodes={[slack]}
        issues={[
          { code: "invalid_node_config", nodeId: "slack", field: "channelId", reason: "required" },
          { code: "invalid_node_config", nodeId: "other", field: "message", reason: "required" },
        ]}
        onBack={vi.fn()}
        onChangeConfig={vi.fn()}
        onChangeContract={vi.fn()}
        onChangeNodeType={vi.fn()}
        onDeleteNode={vi.fn()}
      />,
    );

    expect(document.getElementById("vw-slack-channel")).toHaveAttribute("aria-invalid", "true");
    // An issue about another step's setting of the same name marks nothing here.
    expect(document.getElementById("vw-slack-message")).not.toHaveAttribute("aria-invalid");
  });

  describe("tabs", () => {
    function panel(
      node: VisualWorkflowRfNode,
      props: Partial<Parameters<typeof VisualWorkflowConfigPanel>[0]> = {},
    ) {
      return (
        <VisualWorkflowConfigPanel
          node={node}
          nodes={[node]}
          issues={[]}
          onBack={vi.fn()}
          onChangeConfig={vi.fn()}
          onChangeContract={vi.fn()}
          onChangeNodeType={vi.fn()}
          onDeleteNode={vi.fn()}
          {...props}
        />
      );
    }

    it("opens on the step's own form, with its outputs on a tab of their own", async () => {
      const user = userEvent.setup();
      renderPanel(panel(slackNode()));

      expect(screen.getByRole("tab", { name: "Configuration" })).toHaveAttribute(
        "aria-selected",
        "true",
      );
      expect(screen.queryByRole("tab", { name: "Inputs" })).not.toBeInTheDocument();
      expect(screen.getByLabelText("Slack channel ID")).toBeInTheDocument();
      expect(screen.queryByText("Output fields (path, type, optional)")).not.toBeInTheDocument();

      await user.click(screen.getByRole("tab", { name: "Outputs" }));
      expect(screen.getByText("Output fields (path, type, optional)")).toBeInTheDocument();
      // The tab names the part, so the part has no heading of its own.
      expect(screen.queryByRole("heading", { name: "Outputs" })).not.toBeInTheDocument();
    });

    it("keeps the chosen tab when another step is selected", async () => {
      const user = userEvent.setup();
      const { rerender } = renderPanel(panel(slackNode("first")));

      await user.click(screen.getByRole("tab", { name: "Outputs" }));
      rerender(panel(slackNode("second")));

      expect(screen.getByRole("tab", { name: "Outputs" })).toHaveAttribute("aria-selected", "true");
    });

    it("does not carry a typed Slack channel over to another Slack step", async () => {
      const user = userEvent.setup();
      const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      // The channels are already read, so the picker lists them without asking Slack.
      queryClient.setQueryData(
        ["visual-workflow-slack-channels", "acme"],
        [{ id: "C001", name: "general", isPrivate: false }],
      );
      const { rerender } = render(panel(slackNode("first"), { organizationSlug: "acme" }), {
        wrapper: ({ children }) => (
          <IntlProvider locale="en" messages={{}}>
            <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
          </IntlProvider>
        ),
      });

      await user.click(
        screen.getByRole("button", {
          name: "Type a channel ID or use a value from an earlier step",
        }),
      );
      expect(screen.getByRole("textbox", { name: "Slack channel ID" })).toBeInTheDocument();

      rerender(panel(slackNode("second"), { organizationSlug: "acme" }));
      expect(screen.getByRole("combobox", { name: "Channel" })).toBeInTheDocument();
      expect(screen.queryByRole("textbox", { name: "Slack channel ID" })).not.toBeInTheDocument();
    });

    it("shows the step's own form when an issue about a setting is picked", async () => {
      const user = userEvent.setup();
      const slack = slackNode();
      renderPanel(
        panel(slack, {
          issues: [
            {
              code: "invalid_node_config",
              nodeId: "slack",
              field: "channelId",
              reason: "required",
            },
          ],
          onSelectNode: vi.fn(),
        }),
      );

      await user.click(screen.getByRole("tab", { name: "Outputs" }));
      await user.click(screen.getByText("Slack channel ID is required."));

      expect(screen.getByRole("tab", { name: "Configuration" })).toHaveAttribute(
        "aria-selected",
        "true",
      );
      expect(screen.getByLabelText("Slack channel ID")).toHaveAttribute("aria-invalid", "true");
    });

    it("shows which step feeds a wired setting, and can disconnect it", async () => {
      const user = userEvent.setup();
      const onDisconnectInput = vi.fn();
      const http: VisualWorkflowRfNode = {
        id: "http",
        type: "action.http",
        position: { x: 0, y: 0 },
        ...getVisualNodeDimensions("action.http"),
        data: {
          catalogType: "action.http",
          config: createDefaultConfig("action.http"),
          runStatus: "idle",
        },
      };
      renderPanel(
        panel(slackNode(), {
          nodes: [http, slackNode()],
          edges: [
            {
              id: "wire",
              source: "http",
              target: "slack",
              sourceHandle: "json.reviewers",
              targetHandle: "message",
              data: { kind: "data" },
            },
          ],
          onDisconnectInput,
        }),
      );

      expect(screen.queryByRole("textbox", { name: "Message" })).not.toBeInTheDocument();
      expect(screen.getByText("HTTP Request")).toBeInTheDocument();
      expect(screen.getByText("› json › reviewers")).toBeInTheDocument();
      // The channel is still typed, and still has its port.
      expect(screen.getByRole("textbox", { name: "Slack channel ID" })).toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Disconnect" }));
      expect(onDisconnectInput).toHaveBeenCalledWith("message");
    });

    it("puts a field of an earlier step into a setting's text from the Insert menu", async () => {
      const user = userEvent.setup();
      const onChangeConfig = vi.fn();
      const http: VisualWorkflowRfNode = {
        id: "http",
        type: "action.http",
        position: { x: 0, y: 0 },
        ...getVisualNodeDimensions("action.http"),
        data: {
          catalogType: "action.http",
          config: createDefaultConfig("action.http"),
          runStatus: "idle",
        },
      };
      const slack = slackNode();
      slack.data.config = { ...slack.data.config, message: "Hi " } as typeof slack.data.config;
      renderPanel(
        panel(slack, {
          nodes: [http, slack],
          edges: [{ id: "e", source: "http", target: "slack", data: { kind: "execution" } }],
          allTestData: { http: { json: { reviewers: "ana@acme.dev" } } },
          onChangeConfig,
        }),
      );

      await user.click(screen.getByRole("button", { name: "Insert a field into Message" }));
      // The menu's contents are hidden from the test DOM's accessibility tree, as the app's other
      // pickers are.
      await user.type(
        await screen.findByRole("combobox", { name: "Find a field", hidden: true }),
        "review",
      );
      await user.click(
        await screen.findByRole("option", { name: /json\.reviewers/, hidden: true }),
      );

      expect(onChangeConfig).toHaveBeenCalledWith(
        expect.objectContaining({ message: "Hi {{ nodes.http.json.reviewers }}" }),
      );
    });

    it("shows the fields a setting reads as pills inside its text, and points at their steps", async () => {
      const user = userEvent.setup();
      const onPointStep = vi.fn();
      const onChangeConfig = vi.fn();
      const http: VisualWorkflowRfNode = {
        id: "http",
        type: "action.http",
        position: { x: 0, y: 0 },
        ...getVisualNodeDimensions("action.http"),
        data: {
          catalogType: "action.http",
          config: createDefaultConfig("action.http"),
          runStatus: "idle",
        },
      };
      const slack = slackNode();
      slack.data.config = {
        ...slack.data.config,
        message: "{{ nodes.http.json.count }} new strings",
      } as typeof slack.data.config;
      renderPanel(
        panel(slack, {
          nodes: [http, slack],
          edges: [{ id: "e", source: "http", target: "slack", data: { kind: "execution" } }],
          onPointStep,
          onChangeConfig,
        }),
      );

      const message = screen.getByRole("textbox", { name: "Message" });
      await waitFor(() => expect(message).toHaveTextContent("HTTP Request›json.count new strings"));
      const pill = screen.getByText("json.count").closest<HTMLElement>('[data-slot="field-pill"]')!;
      expect(pill).toHaveAttribute("aria-label", "HTTP Request › json › count");
      expect(pill).not.toHaveAttribute("data-broken");

      await user.hover(pill);
      expect(onPointStep).toHaveBeenLastCalledWith("http");
      await user.unhover(pill);
      expect(onPointStep).toHaveBeenLastCalledWith(null);

      // Editing the text around a pill keeps the reference as it was written.
      const editor = (message as HTMLElement & { editor?: Editor }).editor!;
      act(() => {
        editor.chain().focus("end").insertContent(" today").run();
      });
      expect(onChangeConfig).toHaveBeenLastCalledWith(
        expect.objectContaining({ message: "{{ nodes.http.json.count }} new strings today" }),
      );
    });

    it("marks a pill whose step does not run before this one", async () => {
      const http: VisualWorkflowRfNode = {
        id: "http",
        type: "action.http",
        position: { x: 0, y: 0 },
        ...getVisualNodeDimensions("action.http"),
        data: {
          catalogType: "action.http",
          config: createDefaultConfig("action.http"),
          runStatus: "idle",
        },
      };
      const slack = slackNode();
      slack.data.config = {
        ...slack.data.config,
        message: "{{ nodes.http.json.count }} and {{ nodes.gone.status }}",
      } as typeof slack.data.config;
      renderPanel(panel(slack, { nodes: [http, slack], edges: [] }));

      const message = screen.getByRole("textbox", { name: "Message" });
      await waitFor(() =>
        expect(message.querySelectorAll('[data-slot="field-pill"]')).toHaveLength(2),
      );
      const pills = message.querySelectorAll('[data-slot="field-pill"]');
      expect(pills[0]).toHaveAttribute("data-broken", "true");
      expect(pills[0]).toHaveAttribute(
        "aria-label",
        "HTTP Request › json › count cannot be read here: that step does not run before this one.",
      );
      expect(pills[1]).toHaveAttribute("data-broken", "true");
      expect(pills[1]).toHaveTextContent("gone›status");
    });

    it("turns a fixed value stored by an older version into the setting's own text", async () => {
      const user = userEvent.setup();
      const onChangeContract = vi.fn();
      const onChangeConfig = vi.fn();
      const slack = slackNode();
      slack.data.inputs = { channelId: { kind: "literal", value: "C123" } };
      renderPanel(panel(slack, { onChangeContract, onChangeConfig }));

      expect(screen.getByText("Fixed value")).toBeInTheDocument();
      expect(screen.getByText('› "C123"')).toBeInTheDocument();
      expect(screen.queryByRole("textbox", { name: "Slack channel ID" })).not.toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Edit as text" }));
      expect(onChangeConfig).toHaveBeenCalledWith(expect.objectContaining({ channelId: "C123" }));
      expect(onChangeContract).toHaveBeenCalledWith({ inputs: {} });
    });

    it("says so when a step has no settings", () => {
      const tryCatch: VisualWorkflowRfNode = {
        id: "tc",
        type: "logic.try_catch",
        position: { x: 0, y: 0 },
        data: {
          catalogType: "logic.try_catch",
          config: createDefaultConfig("logic.try_catch"),
          runStatus: "idle",
        },
      };
      renderPanel(panel(tryCatch));

      expect(
        screen.getByText("This step has nothing to set up. Its outputs are on the Outputs tab."),
      ).toBeInTheDocument();
    });

    it("keeps what happens on failure under its own heading", async () => {
      const user = userEvent.setup();
      renderPanel(panel(slackNode()));

      expect(screen.queryByRole("combobox", { name: "On error" })).not.toBeInTheDocument();
      const heading = screen.getByRole("button", { name: /If this step fails/ });
      expect(heading).toHaveTextContent("Stop workflow");

      await user.click(heading);
      expect(screen.getByRole("combobox", { name: "On error" })).toBeInTheDocument();
    });

    it("lists a step's wire-only inputs and asks for a wire", () => {
      const call: VisualWorkflowRfNode = {
        id: "call",
        type: "flow.call_workflow",
        position: { x: 0, y: 0 },
        ...getVisualNodeDimensions("flow.call_workflow"),
        data: {
          catalogType: "flow.call_workflow",
          config: {
            kind: "flow.call_workflow",
            workflowId: "11111111-1111-4111-8111-111111111111",
            version: 3,
            inputFields: [{ id: "customerId", name: "customerId", type: "string" }],
            outputFields: [],
          },
          runStatus: "idle",
        },
      };
      renderPanel(panel(call));

      expect(screen.getByText("Connect this on the canvas.")).toBeInTheDocument();
      expect(screen.getByText("customerId", { selector: "label" })).toBeInTheDocument();
    });

    it("has no tabs when the step's inputs and outputs cannot be changed", () => {
      renderPanel(panel(slackNode(), { onChangeContract: undefined }));

      expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Configure step" })).toBeInTheDocument();
      expect(screen.getByLabelText("Slack channel ID")).toBeInTheDocument();
    });
  });

  it("configures a controlled Fail code and message", () => {
    const onChangeConfig = vi.fn();
    renderPanel(
      <VisualWorkflowConfigPanel
        node={terminalNode("flow.fail", {
          kind: "flow.fail",
          errorCode: "WORKFLOW_FAILED",
          message: "Workflow failed",
        })}
        issues={[]}
        onBack={vi.fn()}
        onChangeConfig={onChangeConfig}
        onChangeNodeType={vi.fn()}
        onDeleteNode={vi.fn()}
      />,
    );

    fireEvent.change(screen.getByRole("textbox", { name: "Error code" }), {
      target: { value: "ORDER_REJECTED" },
    });
    expect(onChangeConfig).toHaveBeenLastCalledWith({
      kind: "flow.fail",
      errorCode: "ORDER_REJECTED",
      message: "Workflow failed",
    });
  });

  it("configures a published workflow and its immutable contract", async () => {
    const user = userEvent.setup();
    const onChangeConfig = vi.fn();
    const node = callWorkflowNode();
    // Pinned to a version that has since been republished.
    node.data = { ...node.data, config: { ...node.data.config, version: 2 } as never };
    renderPanel(
      <VisualWorkflowConfigPanel
        node={node}
        organizationSlug="acme"
        issues={[]}
        onBack={vi.fn()}
        onChangeConfig={onChangeConfig}
        onChangeNodeType={vi.fn()}
        onDeleteNode={vi.fn()}
      />,
    );

    expect(screen.getByText("customerId")).toBeInTheDocument();
    expect(screen.getByText("result")).toBeInTheDocument();
    expect(screen.getAllByText("object · required")).toHaveLength(1);

    fireEvent.change(screen.getByRole("spinbutton", { name: "Immutable version" }), {
      target: { value: "4" },
    });
    expect(onChangeConfig).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: "flow.call_workflow", version: 4 }),
    );

    const workflow = screen.getByRole("combobox", { name: "Published workflow" });
    expect(workflow).toHaveTextContent("Enrich customer · v2");
    await user.click(workflow);
    await user.click(await screen.findByRole("option", { name: "Enrich customer · v3" }));
    expect(onChangeConfig).toHaveBeenLastCalledWith({
      kind: "flow.call_workflow",
      workflowId: "11111111-1111-4111-8111-111111111111",
      version: 3,
      inputFields: [{ id: "customerId", name: "customerId", type: "string", required: true }],
      outputFields: [{ id: "result-id", name: "result", type: "object", required: true }],
      onError: "stop",
    });
  });

  it("edits Create Object fields without changing their stable IDs", async () => {
    const user = userEvent.setup();
    const onChangeConfig = vi.fn();
    const node: VisualWorkflowRfNode = {
      id: "create-object",
      type: "logic.create_object",
      position: { x: 0, y: 0 },
      ...getVisualNodeDimensions("logic.create_object"),
      data: {
        catalogType: "logic.create_object",
        config: {
          kind: "logic.create_object",
          fields: [
            { id: "customer", name: "customerId", type: "string" },
            { id: "locale", name: "locale", type: "string", defaultValue: "en" },
          ],
        },
        runStatus: "idle",
      },
    };
    renderPanel(
      <VisualWorkflowConfigPanel
        node={node}
        issues={[
          {
            code: "missing_required_input",
            nodeId: node.id,
            field: "value.customer",
            reason: "required",
          },
        ]}
        onBack={vi.fn()}
        onChangeConfig={onChangeConfig}
        onChangeNodeType={vi.fn()}
        onDeleteNode={vi.fn()}
      />,
    );

    const firstName = screen.getByRole("textbox", { name: "Object field 1 name" });
    expect(firstName).toHaveAttribute("aria-invalid", "true");
    fireEvent.change(firstName, { target: { value: "renamedCustomer" } });
    expect(onChangeConfig).toHaveBeenLastCalledWith(
      expect.objectContaining({
        fields: [
          expect.objectContaining({ id: "customer", name: "renamedCustomer" }),
          expect.objectContaining({ id: "locale" }),
        ],
      }),
    );

    await user.click(screen.getByRole("button", { name: "Move locale up" }));
    expect(onChangeConfig).toHaveBeenLastCalledWith(
      expect.objectContaining({
        fields: [
          expect.objectContaining({ id: "locale" }),
          expect.objectContaining({ id: "customer" }),
        ],
      }),
    );
    await user.click(screen.getByRole("button", { name: "Add object field" }));
    expect(onChangeConfig.mock.calls.at(-1)?.[0]).toMatchObject({
      fields: [
        expect.objectContaining({ id: "customer" }),
        expect.objectContaining({ id: "locale" }),
        expect.objectContaining({ name: "field3", type: "unknown" }),
      ],
    });
  });

  it("shows a wired Create Object field as a bound source and disables its default", () => {
    const source: VisualWorkflowRfNode = {
      id: "source",
      type: "logic.set",
      position: { x: 0, y: 0 },
      ...getVisualNodeDimensions("logic.set"),
      data: {
        catalogType: "logic.set",
        config: createDefaultConfig("logic.set"),
        runStatus: "idle",
      },
    };
    const node: VisualWorkflowRfNode = {
      id: "create-object",
      type: "logic.create_object",
      position: { x: 0, y: 0 },
      ...getVisualNodeDimensions("logic.create_object"),
      data: {
        catalogType: "logic.create_object",
        config: {
          kind: "logic.create_object",
          fields: [{ id: "customer", name: "customerId", type: "string" }],
        },
        runStatus: "idle",
      },
    };
    renderPanel(
      <VisualWorkflowConfigPanel
        node={node}
        nodes={[source, node]}
        edges={[
          {
            id: "wire",
            source: "source",
            target: "create-object",
            sourceHandle: "value",
            targetHandle: "value.customer",
            data: { kind: "data" },
          },
        ]}
        issues={[]}
        onBack={vi.fn()}
        onChangeConfig={vi.fn()}
        onChangeNodeType={vi.fn()}
        onDeleteNode={vi.fn()}
      />,
    );

    expect(screen.getByText("Set fields")).toBeInTheDocument();
    expect(screen.getByText("› value")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Use inline default" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    expect(
      screen.queryByRole("textbox", { name: "Object field 1 default" }),
    ).not.toBeInTheDocument();
  });

  it("configures Merge Objects ordering and conflict policy", async () => {
    const user = userEvent.setup();
    const onChangeConfig = vi.fn();
    const node: VisualWorkflowRfNode = {
      id: "merge-objects",
      type: "logic.merge_objects",
      position: { x: 0, y: 0 },
      ...getVisualNodeDimensions("logic.merge_objects"),
      data: {
        catalogType: "logic.merge_objects",
        config: {
          kind: "logic.merge_objects",
          inputs: [
            { id: "base", name: "Base" },
            { id: "override", name: "Override" },
          ],
          conflictPolicy: "reject",
        },
        runStatus: "idle",
      },
    };
    renderPanel(
      <VisualWorkflowConfigPanel
        node={node}
        issues={[]}
        onBack={vi.fn()}
        onChangeConfig={onChangeConfig}
        onChangeNodeType={vi.fn()}
        onDeleteNode={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("combobox", { name: "Conflict policy" }));
    await user.click(await screen.findByRole("option", { name: "Last object wins" }));
    expect(onChangeConfig).toHaveBeenLastCalledWith(
      expect.objectContaining({ conflictPolicy: "last_wins" }),
    );
    await user.click(screen.getByRole("button", { name: "Move Override up" }));
    expect(onChangeConfig).toHaveBeenLastCalledWith(
      expect.objectContaining({
        inputs: [
          expect.objectContaining({ id: "override" }),
          expect.objectContaining({ id: "base" }),
        ],
      }),
    );
    expect(screen.getByRole("button", { name: "Remove merge object 1" })).toBeDisabled();
  });

  it("keeps incomplete JSON object defaults while typing", () => {
    const onChangeConfig = vi.fn();

    function StatefulCreateObjectPanel() {
      const [config, setConfig] = useState<
        Extract<VisualNodeConfig, { kind: "logic.create_object" }>
      >({
        kind: "logic.create_object",
        fields: [{ id: "metadata", name: "metadata", type: "object", defaultValue: {} }],
      });
      const node: VisualWorkflowRfNode = {
        id: "create-object",
        type: "logic.create_object",
        position: { x: 0, y: 0 },
        ...getVisualNodeDimensions("logic.create_object"),
        data: {
          catalogType: "logic.create_object",
          config,
          runStatus: "idle",
        },
      };

      return (
        <VisualWorkflowConfigPanel
          node={node}
          issues={[]}
          onBack={vi.fn()}
          onChangeConfig={(next) => {
            onChangeConfig(next);
            if (next.kind === "logic.create_object") {
              setConfig(next);
            }
          }}
          onChangeNodeType={vi.fn()}
          onDeleteNode={vi.fn()}
        />
      );
    }

    renderPanel(<StatefulCreateObjectPanel />);

    const defaultInput = screen.getByRole("textbox", { name: "Object field 1 default" });
    expect(defaultInput).toHaveValue("{}");

    fireEvent.change(defaultInput, { target: { value: "{" } });
    expect(defaultInput).toHaveValue("{");
    expect(
      onChangeConfig.mock.calls.some(
        ([next]) =>
          next.kind === "logic.create_object" &&
          (next.fields[0] as VisualObjectField | undefined)?.defaultValue === "{",
      ),
    ).toBe(false);

    fireEvent.change(defaultInput, { target: { value: '{"locale":"en"}' } });
    expect(defaultInput).toHaveValue('{"locale":"en"}');
    expect(onChangeConfig).toHaveBeenLastCalledWith(
      expect.objectContaining({
        fields: [expect.objectContaining({ defaultValue: { locale: "en" } })],
      }),
    );
  });

  it("configures a Select Path and converts object and array path segments", () => {
    const onChangeConfig = vi.fn();
    const node: VisualWorkflowRfNode = {
      id: "select-path",
      type: "logic.select_path",
      position: { x: 0, y: 0 },
      ...getVisualNodeDimensions("logic.select_path"),
      data: {
        catalogType: "logic.select_path",
        config: {
          kind: "logic.select_path",
          path: ["customer", "orders", 0, "id"],
          outputType: "string",
          missingBehavior: "error",
        },
        runStatus: "idle",
      },
    };

    renderPanel(
      <VisualWorkflowConfigPanel
        node={node}
        issues={[]}
        onBack={vi.fn()}
        onChangeConfig={onChangeConfig}
        onChangeNodeType={vi.fn()}
        onDeleteNode={vi.fn()}
      />,
    );

    const path = screen.getByRole("textbox", { name: "Path" });
    expect(path).toHaveTextContent("customer.orders[0].id");
    replaceText(path, "items[2].locale");
    expect(onChangeConfig).toHaveBeenLastCalledWith(
      expect.objectContaining({ path: ["items", 2, "locale"] }),
    );
    expect(screen.getByLabelText("Output type")).toHaveTextContent("string");
    expect(screen.getByLabelText("When the path is missing")).toHaveTextContent("Fail the step");

    onChangeConfig.mockClear();
    replaceText(path, "items[");
    expect(path).toHaveTextContent("items[");
    expect(onChangeConfig).not.toHaveBeenCalled();
    replaceText(path, "customer.");
    expect(path).toHaveTextContent("customer.");
    expect(onChangeConfig).not.toHaveBeenCalled();
    replaceText(path, "customer.locale");
    expect(onChangeConfig).toHaveBeenLastCalledWith(
      expect.objectContaining({ path: ["customer", "locale"] }),
    );
  });

  it("configures ordered Coalesce inputs without changing their stable ids", async () => {
    const user = userEvent.setup();
    const onChangeConfig = vi.fn();

    function StatefulCoalescePanel() {
      const [config, setConfig] = useState<Extract<VisualNodeConfig, { kind: "logic.coalesce" }>>({
        kind: "logic.coalesce",
        inputs: [
          { id: "primary", name: "Primary", type: "string" },
          { id: "fallback", name: "Fallback", type: "string", defaultValue: "en" },
        ],
        treatNullAsMissing: true,
        treatEmptyStringAsMissing: false,
        treatEmptyArrayAsMissing: false,
        treatEmptyObjectAsMissing: false,
      });
      const node: VisualWorkflowRfNode = {
        id: "coalesce",
        type: "logic.coalesce",
        position: { x: 0, y: 0 },
        ...getVisualNodeDimensions("logic.coalesce"),
        data: {
          catalogType: "logic.coalesce",
          config,
          runStatus: "idle",
        },
      };

      return (
        <VisualWorkflowConfigPanel
          node={node}
          issues={[]}
          onBack={vi.fn()}
          onChangeConfig={(next) => {
            onChangeConfig(next);
            if (next.kind === "logic.coalesce") setConfig(next);
          }}
          onChangeNodeType={vi.fn()}
          onDeleteNode={vi.fn()}
        />
      );
    }

    renderPanel(<StatefulCoalescePanel />);

    await user.click(screen.getByRole("button", { name: "Move Fallback up" }));
    expect(onChangeConfig).toHaveBeenLastCalledWith(
      expect.objectContaining({
        inputs: [
          expect.objectContaining({ id: "fallback" }),
          expect.objectContaining({ id: "primary" }),
        ],
      }),
    );
    expect(screen.getByRole("textbox", { name: "Value 1 name" })).toHaveValue("Fallback");

    await user.click(screen.getByRole("button", { name: "Add value" }));
    expect(screen.getByRole("textbox", { name: "Value 3 name" })).toHaveValue("Value 3");

    await user.click(screen.getByRole("checkbox", { name: "Empty arrays" }));
    expect(onChangeConfig).toHaveBeenLastCalledWith(
      expect.objectContaining({ treatEmptyArrayAsMissing: true }),
    );
  });

  it("configures Compare operators while preserving stable operand ids", async () => {
    const user = userEvent.setup();
    const onChangeConfig = vi.fn();

    function StatefulComparePanel() {
      const [config, setConfig] = useState<Extract<VisualNodeConfig, { kind: "logic.compare" }>>({
        kind: "logic.compare",
        operator: "equal",
        operands: [
          { id: "left", name: "Left", type: "string" },
          { id: "right", name: "Right", type: "string" },
        ],
      });
      const node: VisualWorkflowRfNode = {
        id: "compare",
        type: "logic.compare",
        position: { x: 0, y: 0 },
        ...getVisualNodeDimensions("logic.compare"),
        data: { catalogType: "logic.compare", config, runStatus: "idle" },
      };
      return (
        <VisualWorkflowConfigPanel
          node={node}
          issues={[]}
          onBack={vi.fn()}
          onChangeConfig={(next) => {
            onChangeConfig(next);
            if (next.kind === "logic.compare") setConfig(next);
          }}
          onChangeNodeType={vi.fn()}
          onDeleteNode={vi.fn()}
        />
      );
    }

    renderPanel(<StatefulComparePanel />);
    expect(screen.getByRole("textbox", { name: "Value 1 name" })).toHaveValue("Left");
    expect(screen.getAllByText("Connect this on the canvas.")).toHaveLength(2);
    await user.click(screen.getByRole("combobox", { name: "Operator" }));
    await user.click(await screen.findByRole("option", { name: "AND" }));
    expect(onChangeConfig).toHaveBeenLastCalledWith(
      expect.objectContaining({
        operator: "and",
        operands: [
          expect.objectContaining({ id: "left", type: "boolean" }),
          expect.objectContaining({ id: "right", type: "boolean" }),
        ],
      }),
    );
    await user.click(screen.getByRole("button", { name: "Add condition" }));
    expect(screen.getByRole("textbox", { name: "Value 3 name" })).toHaveValue("Condition 3");
  });

  it("configures Parse JSON text through its typed input", () => {
    const onChangeConfig = vi.fn();
    const node: VisualWorkflowRfNode = {
      id: "parse-json",
      type: "logic.json_parse",
      position: { x: 0, y: 0 },
      ...getVisualNodeDimensions("logic.json_parse"),
      data: {
        catalogType: "logic.json_parse",
        config: { kind: "logic.json_parse", text: "{}" },
        runStatus: "idle",
      },
    };

    renderPanel(
      <VisualWorkflowConfigPanel
        node={node}
        issues={[]}
        onBack={vi.fn()}
        onChangeConfig={onChangeConfig}
        onChangeNodeType={vi.fn()}
        onDeleteNode={vi.fn()}
      />,
    );

    const text = screen.getByRole("textbox", { name: "JSON text" });
    replaceText(text, '{"name":"Ada"}');
    expect(onChangeConfig).toHaveBeenLastCalledWith({
      kind: "logic.json_parse",
      text: '{"name":"Ada"}',
    });
    expect(screen.getByText(/connect a string output/i)).toBeInTheDocument();
  });

  it("edits text templates while preserving stable placeholder IDs", () => {
    const onChangeConfig = vi.fn();

    function StatefulTextTemplatePanel() {
      const [config, setConfig] = useState<
        Extract<VisualNodeConfig, { kind: "logic.text_template" }>
      >({
        kind: "logic.text_template",
        template: "Hello, {{name}}!",
        placeholders: [
          {
            id: "11111111-1111-4111-8111-111111111111",
            name: "name",
            type: "string",
            missingBehavior: "required",
          },
        ],
      });
      return (
        <VisualWorkflowConfigPanel
          node={{
            id: "text-template",
            type: "logic.text_template",
            position: { x: 0, y: 0 },
            ...getVisualNodeDimensions("logic.text_template"),
            data: { catalogType: "logic.text_template", config, runStatus: "idle" },
          }}
          issues={[]}
          onBack={vi.fn()}
          onChangeConfig={(next) => {
            onChangeConfig(next);
            if (next.kind === "logic.text_template") setConfig(next);
          }}
          onChangeNodeType={vi.fn()}
          onDeleteNode={vi.fn()}
        />
      );
    }

    renderPanel(<StatefulTextTemplatePanel />);
    fireEvent.change(screen.getByRole("textbox", { name: "Template" }), {
      target: { value: "Welcome, {{customer}}!" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: "Placeholder 1 name" }), {
      target: { value: "customer" },
    });

    expect(onChangeConfig).toHaveBeenLastCalledWith(
      expect.objectContaining({
        template: "Welcome, {{customer}}!",
        placeholders: [
          expect.objectContaining({
            id: "11111111-1111-4111-8111-111111111111",
            name: "customer",
          }),
        ],
      }),
    );
    expect(screen.getByText("Connect this on the canvas.")).toBeInTheDocument();
    expect(screen.queryByText("11111111-1111-4111-8111-111111111111")).not.toBeInTheDocument();
  });

  it("edits and reorders concatenate segments without changing their IDs", async () => {
    const user = userEvent.setup();
    const onChangeConfig = vi.fn();

    function StatefulConcatenatePanel() {
      const [config, setConfig] = useState<
        Extract<VisualNodeConfig, { kind: "logic.concatenate" }>
      >({
        kind: "logic.concatenate",
        separator: " ",
        segments: [
          { id: "11111111-1111-4111-8111-111111111111", kind: "literal", value: "Hello" },
          {
            id: "22222222-2222-4222-8222-222222222222",
            kind: "input",
            name: "name",
            type: "string",
            missingBehavior: "required",
          },
        ],
      });
      return (
        <VisualWorkflowConfigPanel
          node={{
            id: "concatenate",
            type: "logic.concatenate",
            position: { x: 0, y: 0 },
            ...getVisualNodeDimensions("logic.concatenate"),
            data: { catalogType: "logic.concatenate", config, runStatus: "idle" },
          }}
          issues={[]}
          onBack={vi.fn()}
          onChangeConfig={(next) => {
            onChangeConfig(next);
            if (next.kind === "logic.concatenate") setConfig(next);
          }}
          onChangeNodeType={vi.fn()}
          onDeleteNode={vi.fn()}
        />
      );
    }

    renderPanel(<StatefulConcatenatePanel />);
    fireEvent.change(screen.getByRole("textbox", { name: "Separator" }), {
      target: { value: ", " },
    });
    await user.click(screen.getByRole("button", { name: "Move name up" }));

    expect(onChangeConfig).toHaveBeenLastCalledWith(
      expect.objectContaining({
        separator: ", ",
        segments: [
          expect.objectContaining({ id: "22222222-2222-4222-8222-222222222222" }),
          expect.objectContaining({ id: "11111111-1111-4111-8111-111111111111" }),
        ],
      }),
    );
    expect(screen.getByText("Connect this on the canvas.")).toBeInTheDocument();
    expect(screen.queryByText("22222222-2222-4222-8222-222222222222")).not.toBeInTheDocument();
  });

  it("keeps invalid Stringify JSON drafts without replacing the stored value", () => {
    const onChangeConfig = vi.fn();

    function StatefulStringifyPanel() {
      const [config, setConfig] = useState<
        Extract<VisualNodeConfig, { kind: "logic.json_stringify" }>
      >({ kind: "logic.json_stringify", value: { name: "Ada" } });
      return (
        <VisualWorkflowConfigPanel
          node={{
            id: "stringify-json",
            type: "logic.json_stringify",
            position: { x: 0, y: 0 },
            ...getVisualNodeDimensions("logic.json_stringify"),
            data: { catalogType: "logic.json_stringify", config, runStatus: "idle" },
          }}
          issues={[]}
          onBack={vi.fn()}
          onChangeConfig={(next) => {
            onChangeConfig(next);
            if (next.kind === "logic.json_stringify") setConfig(next);
          }}
          onChangeNodeType={vi.fn()}
          onDeleteNode={vi.fn()}
        />
      );
    }

    renderPanel(<StatefulStringifyPanel />);
    const value = screen.getByRole("textbox", { name: "Value" });
    replaceText(value, "{");
    expect(value).toHaveAttribute("aria-invalid", "true");
    expect(onChangeConfig).not.toHaveBeenCalled();

    replaceText(value, '["en","de"]');
    expect(onChangeConfig).toHaveBeenLastCalledWith({
      kind: "logic.json_stringify",
      value: ["en", "de"],
    });
  });

  it("requires an object in the Schema Validate schema editor", () => {
    const onChangeConfig = vi.fn();

    function StatefulSchemaPanel() {
      const [config, setConfig] = useState<
        Extract<VisualNodeConfig, { kind: "logic.schema_validate" }>
      >({ kind: "logic.schema_validate", value: { name: "Ada" }, schema: {} });
      return (
        <VisualWorkflowConfigPanel
          node={{
            id: "schema-validate",
            type: "logic.schema_validate",
            position: { x: 0, y: 0 },
            ...getVisualNodeDimensions("logic.schema_validate"),
            data: { catalogType: "logic.schema_validate", config, runStatus: "idle" },
          }}
          issues={[]}
          onBack={vi.fn()}
          onChangeConfig={(next) => {
            onChangeConfig(next);
            if (next.kind === "logic.schema_validate") setConfig(next);
          }}
          onChangeNodeType={vi.fn()}
          onDeleteNode={vi.fn()}
        />
      );
    }

    renderPanel(<StatefulSchemaPanel />);
    const schema = screen.getByRole("textbox", { name: "Schema" });
    replaceText(schema, "[]");
    expect(schema).toHaveAttribute("aria-invalid", "true");
    expect(onChangeConfig).not.toHaveBeenCalled();

    replaceText(schema, '{"type":"object"}');
    expect(onChangeConfig).toHaveBeenLastCalledWith({
      kind: "logic.schema_validate",
      value: { name: "Ada" },
      schema: { type: "object" },
    });
    expect(screen.getByText(/remote references are not supported/i)).toBeInTheDocument();
  });

  it("resets Crowdin people IDs when the saved value or selected step changes", () => {
    const first = pickAssigneeCrowdinNode("pick-a", ["12", "14"]);
    const { rerender } = renderPanel(
      <VisualWorkflowConfigPanel
        node={first}
        issues={[]}
        onBack={vi.fn()}
        onChangeConfig={vi.fn()}
        onChangeNodeType={vi.fn()}
        onDeleteNode={vi.fn()}
      />,
    );

    const fallback = () => document.getElementById("vw-pick-assignee-fallback");
    expect(fallback()).toHaveValue("12, 14");

    const firstConfig = first.data.config;
    if (firstConfig.kind !== "action.pick_assignee") {
      throw new Error("expected pick assignee config");
    }
    rerender(
      <VisualWorkflowConfigPanel
        node={{
          ...first,
          data: {
            ...first.data,
            config: {
              ...firstConfig,
              fallbackAssigneeIds: ["99", "100"],
            },
          },
        }}
        issues={[]}
        onBack={vi.fn()}
        onChangeConfig={vi.fn()}
        onChangeNodeType={vi.fn()}
        onDeleteNode={vi.fn()}
      />,
    );
    expect(fallback()).toHaveValue("99, 100");

    rerender(
      <VisualWorkflowConfigPanel
        node={pickAssigneeCrowdinNode("pick-b", ["7"])}
        issues={[]}
        onBack={vi.fn()}
        onChangeConfig={vi.fn()}
        onChangeNodeType={vi.fn()}
        onDeleteNode={vi.fn()}
      />,
    );
    expect(fallback()).toHaveValue("7");
  });

  it("does not offer the Job changed trigger's project as the project to send to", async () => {
    const user = userEvent.setup();
    const trigger: VisualWorkflowRfNode = {
      ...triggerNode("trigger.job_changed"),
      id: "trigger",
      data: {
        catalogType: "trigger.job_changed",
        config: {
          kind: "trigger.job_changed",
          eventTypes: ["job.status_changed"],
          projectId: "project-1",
        },
        runStatus: "idle",
      },
    };
    const send: VisualWorkflowRfNode = {
      id: "send",
      type: "action.translation_as_source",
      position: { x: 0, y: 0 },
      ...getVisualNodeDimensions("action.translation_as_source"),
      data: {
        catalogType: "action.translation_as_source",
        config: createDefaultConfig("action.translation_as_source"),
        runStatus: "idle",
      },
    };

    renderPanel(
      <VisualWorkflowConfigPanel
        node={send}
        nodes={[trigger, send]}
        issues={[]}
        onBack={vi.fn()}
        onChangeConfig={vi.fn()}
        onChangeNodeType={vi.fn()}
        onDeleteNode={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("combobox", { name: "Send to project" }));
    expect(screen.queryByRole("option", { name: "Acme (en-US)" })).not.toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Website (en-US)" })).toBeInTheDocument();
  });

  it("shows editable settings for file read, write, and convert nodes", () => {
    const fileNode = (
      type: "action.file_read" | "action.file_write" | "action.file_convert",
      config: VisualNodeConfig,
    ): VisualWorkflowRfNode => ({
      id: type,
      type,
      position: { x: 0, y: 0 },
      ...getVisualNodeDimensions(type),
      data: { catalogType: type, config, runStatus: "idle" },
    });
    const panel = (node: VisualWorkflowRfNode) => (
      <VisualWorkflowConfigPanel
        node={node}
        issues={[]}
        onBack={vi.fn()}
        onChangeConfig={vi.fn()}
        onChangeNodeType={vi.fn()}
        onDeleteNode={vi.fn()}
      />
    );

    const { rerender } = renderPanel(
      panel(
        fileNode("action.file_read", {
          kind: "action.file_read",
          fileId: "file_source",
          encoding: "utf-8",
        }),
      ),
    );
    expect(screen.getByRole("textbox", { name: "Source file ID" })).toHaveTextContent(
      "file_source",
    );
    expect(screen.getByRole("combobox", { name: "Encoding" })).toHaveTextContent("utf-8");

    rerender(
      panel(
        fileNode("action.file_write", {
          kind: "action.file_write",
          content: "Hello",
          filename: "messages.json",
          contentType: "application/json",
          encoding: "utf-8",
          locale: "en-AU",
        }),
      ),
    );
    expect(screen.getByRole("textbox", { name: "Content" })).toHaveTextContent("Hello");
    expect(screen.getByRole("textbox", { name: "Filename" })).toHaveTextContent("messages.json");
    expect(screen.getByRole("textbox", { name: "Content type" })).toHaveTextContent(
      "application/json",
    );

    rerender(
      panel(
        fileNode("action.file_convert", {
          kind: "action.file_convert",
          fileId: "file_source",
          targetFormat: "yaml",
          filename: "messages.yaml",
          locale: "en-AU",
        }),
      ),
    );
    expect(screen.getByRole("combobox", { name: "Target format" })).toHaveTextContent("YAML");
    expect(screen.getByRole("textbox", { name: "Filename" })).toHaveTextContent("messages.yaml");
  });
});

describe("a step's project", () => {
  function projectStep(projectId: string, id = "progress"): VisualWorkflowRfNode {
    return {
      id,
      type: "action.check_progress",
      position: { x: 0, y: 0 },
      ...getVisualNodeDimensions("action.check_progress"),
      data: {
        catalogType: "action.check_progress",
        config: {
          ...createDefaultConfig("action.check_progress"),
          projectId,
        } as VisualNodeConfig,
        runStatus: "idle",
      },
    };
  }

  /** The panel over a step whose settings change as they would in the editor. */
  function StepPanel({
    step,
    onChangeConfig,
  }: {
    step: VisualWorkflowRfNode;
    onChangeConfig?: (config: VisualNodeConfig) => void;
  }) {
    const [configs, setConfigs] = useState<Record<string, VisualNodeConfig>>({});
    const node = { ...step, data: { ...step.data, config: configs[step.id] ?? step.data.config } };
    return (
      <VisualWorkflowConfigPanel
        node={node}
        nodes={[node]}
        issues={[]}
        onBack={vi.fn()}
        onChangeConfig={(config) => {
          onChangeConfig?.(config);
          setConfigs((current) => ({ ...current, [step.id]: config }));
        }}
        onChangeNodeType={vi.fn()}
        onDeleteNode={vi.fn()}
      />
    );
  }

  it("shows a picked project by its name and not its ID", () => {
    renderPanel(<StepPanel step={projectStep("project-1")} />);

    expect(screen.getByRole("combobox", { name: "Project" })).toHaveTextContent("Acme");
    expect(screen.queryByText("project-1")).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Project" })).not.toBeInTheDocument();
  });

  it("offers the workspace's projects when none is picked", async () => {
    const user = userEvent.setup();
    const onChangeConfig = vi.fn();
    renderPanel(<StepPanel step={projectStep("")} onChangeConfig={onChangeConfig} />);

    const picker = screen.getByRole("combobox", { name: "Project" });
    expect(picker).toHaveTextContent("Choose a project");
    await user.click(picker);
    await user.click(await screen.findByRole("option", { name: "Website" }));

    expect(onChangeConfig).toHaveBeenLastCalledWith(
      expect.objectContaining({ projectId: "project-en" }),
    );
    expect(screen.getByRole("combobox", { name: "Project" })).toHaveTextContent("Website");
  });

  it("turns a picked project into text, and back when one is picked under the text", async () => {
    const user = userEvent.setup();
    renderPanel(<StepPanel step={projectStep("project-1")} />);

    await user.click(screen.getByRole("button", { name: "Edit as text" }));
    const text = screen.getByRole("textbox", { name: "Project" });
    expect(text).toHaveTextContent("project-1");
    await waitFor(() => expect(text).toHaveFocus());
    expect(screen.getByText("Project: Acme")).toBeInTheDocument();

    await user.click(screen.getByRole("combobox", { name: "Choose a project" }));
    await user.click(await screen.findByRole("option", { name: "Website" }));
    const picker = screen.getByRole("combobox", { name: "Project" });
    expect(picker).toHaveTextContent("Website");
    await waitFor(() => expect(picker).toHaveFocus());
    expect(screen.queryByRole("textbox", { name: "Project" })).not.toBeInTheDocument();
  });

  it("leaves a project fed by an earlier step's value to that value", () => {
    const step = projectStep("project-1");
    step.data.inputs = {
      projectId: { kind: "reference", nodeId: "$trigger", path: ["projectId"] },
    };
    renderPanel(<StepPanel step={step} />);

    expect(screen.queryByRole("combobox", { name: "Project" })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Choose a project" })).not.toBeInTheDocument();
    expect(document.querySelector('[data-slot="bound-source"]')).toHaveTextContent("projectId");
  });

  it("shows a stored ID as text when the workspace has no projects to pick from", () => {
    resourceOptionsMock.noProjects = true;
    try {
      renderPanel(<StepPanel step={projectStep("project-1")} />);

      expect(screen.getByRole("textbox", { name: "Project" })).toHaveTextContent("project-1");
      expect(screen.queryByRole("combobox", { name: "Project" })).not.toBeInTheDocument();
    } finally {
      resourceOptionsMock.noProjects = false;
    }
  });

  it("keeps a project read from an earlier step as text", () => {
    renderPanel(<StepPanel step={projectStep("{{ trigger.projectId }}")} />);

    expect(screen.getByRole("textbox", { name: "Project" })).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Project" })).not.toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Choose a project" })).toBeInTheDocument();
  });

  it("keeps the text box while its text is emptied", () => {
    renderPanel(<StepPanel step={projectStep("{{ trigger.projectId }}")} />);

    replaceText(screen.getByRole("textbox", { name: "Project" }), "");

    expect(screen.getByRole("textbox", { name: "Project" })).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Project" })).not.toBeInTheDocument();
  });

  it("starts from the picker again on another step", async () => {
    const user = userEvent.setup();
    const { rerender } = renderPanel(<StepPanel step={projectStep("project-1", "first")} />);
    await user.click(screen.getByRole("button", { name: "Edit as text" }));
    expect(screen.getByRole("textbox", { name: "Project" })).toBeInTheDocument();

    rerender(<StepPanel step={projectStep("project-en", "second")} />);

    expect(screen.getByRole("combobox", { name: "Project" })).toHaveTextContent("Website");
  });

  it("does not show a stored ID while the projects load", () => {
    resourceOptionsMock.projectsLoading = true;
    try {
      renderPanel(<StepPanel step={projectStep("project-1")} />);

      expect(screen.getByRole("combobox", { name: "Project" })).toBeDisabled();
      expect(screen.queryByText("project-1")).not.toBeInTheDocument();
    } finally {
      resourceOptionsMock.projectsLoading = false;
    }
  });
});

describe("Translation QA configuration", () => {
  function qaNode(): VisualWorkflowRfNode {
    return {
      id: "qa",
      type: "action.run_qa",
      position: { x: 0, y: 0 },
      ...getVisualNodeDimensions("action.run_qa"),
      data: {
        catalogType: "action.run_qa",
        config: {
          ...(createDefaultConfig("action.run_qa") as Extract<
            VisualNodeConfig,
            { kind: "action.run_qa" }
          >),
          mode: "inline",
          projectId: "project-1",
          source: "Hello {name}",
          translation: "Bonjour {name}",
          sourceLocale: "en-US",
          targetLocale: "fr-FR",
          selectedChecks: ["placeholder_mismatch"],
        },
        runStatus: "idle",
      },
    };
  }

  it("shows inline typed inputs and hides stored-project scope settings", () => {
    const node = qaNode();
    renderPanel(
      <VisualWorkflowConfigPanel
        node={node}
        nodes={[node]}
        issues={[]}
        onBack={vi.fn()}
        onChangeConfig={vi.fn()}
        onChangeNodeType={vi.fn()}
        onDeleteNode={vi.fn()}
      />,
    );

    expect(screen.getByRole("combobox", { name: "QA input" })).toHaveTextContent(
      "Source and translation",
    );
    expect(screen.getByRole("textbox", { name: "Source text" })).toHaveTextContent("Hello {name}");
    expect(screen.getByRole("textbox", { name: "Translation" })).toHaveTextContent(
      "Bonjour {name}",
    );
    expect(screen.getByRole("checkbox", { name: "placeholder mismatch" })).toBeChecked();
    expect(screen.getByRole("textbox", { name: "Project policies" })).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Job Optional" })).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Target languages" })).not.toBeInTheDocument();
  });
});

describe("Test tab", () => {
  function panel(
    node: VisualWorkflowRfNode,
    props: Partial<Parameters<typeof VisualWorkflowConfigPanel>[0]> = {},
  ) {
    return (
      <VisualWorkflowConfigPanel
        node={node}
        nodes={[node]}
        issues={[]}
        onBack={vi.fn()}
        onChangeConfig={vi.fn()}
        onChangeContract={vi.fn()}
        onChangeNodeType={vi.fn()}
        onDeleteNode={vi.fn()}
        onChangeTestData={vi.fn()}
        {...props}
      />
    );
  }

  it("is offered on triggers and steps that call out, not on steps that compute", () => {
    const { rerender } = renderPanel(panel(slackNode()));
    expect(screen.getByRole("tab", { name: "Test" })).toBeInTheDocument();

    const set: VisualWorkflowRfNode = {
      ...slackNode("set"),
      type: "logic.set",
      data: {
        catalogType: "logic.set",
        config: createDefaultConfig("logic.set"),
        runStatus: "idle",
      },
    };
    rerender(panel(set));
    expect(screen.queryByRole("tab", { name: "Test" })).not.toBeInTheDocument();
  });

  it("opens when asked from outside, with a box per output and the missing ones marked", async () => {
    renderPanel(
      panel(slackNode(), {
        testData: { sent: true },
        missingTestValues: [{ nodeId: "slack", path: "channelId", reason: "required" }],
        requestedTab: { tab: "test", key: 1 },
      }),
    );

    expect(await screen.findByRole("tab", { name: "Test" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByRole("textbox", { name: /channelId/ })).toHaveValue("");
    expect(screen.getByText("Needed for a test run.")).toBeInTheDocument();
  });

  it("sets a value as it is typed and fills the rest with visible examples", async () => {
    const user = userEvent.setup();
    const onChangeTestData = vi.fn();
    renderPanel(panel(slackNode(), { onChangeTestData, requestedTab: { tab: "test", key: 1 } }));

    await user.type(await screen.findByRole("textbox", { name: /channelId/ }), "C");
    expect(onChangeTestData).toHaveBeenLastCalledWith({ channelId: "C" });

    await user.click(screen.getByRole("button", { name: "Fill with examples" }));
    expect(onChangeTestData).toHaveBeenLastCalledWith({
      sent: true,
      channelId: "mock-channel",
      queued: false,
      dueAt: "example dueAt",
      threadTs: "example threadTs",
    });
  });

  it("copies the step's output from the last run, and is off when there was none", async () => {
    const user = userEvent.setup();
    const onChangeTestData = vi.fn();
    const ran = slackNode();
    ran.data.lastOutput = { sent: true, channelId: "C9", simulated: true };
    const { rerender } = renderPanel(
      panel(slackNode(), { onChangeTestData, requestedTab: { tab: "test", key: 1 } }),
    );
    expect(await screen.findByRole("button", { name: "Use last run" })).toBeDisabled();

    rerender(panel(ran, { onChangeTestData, requestedTab: { tab: "test", key: 1 } }));
    await user.click(screen.getByRole("button", { name: "Use last run" }));
    expect(onChangeTestData).toHaveBeenLastCalledWith({ sent: true, channelId: "C9" });
  });

  it("offers the workspace's projects for a source upload trigger's project", async () => {
    renderPanel(
      panel(triggerNode("trigger.source_upload"), { requestedTab: { tab: "test", key: 1 } }),
    );

    expect(await screen.findByRole("combobox", { name: /projectId/ })).toHaveTextContent(
      "Choose a project",
    );
    expect(screen.getByRole("textbox", { name: /sourceFileId/ })).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: /triggeredAt/ })).not.toBeInTheDocument();
  });
});

function stepNode<T extends VisualWorkflowRfNode["data"]["catalogType"]>(
  type: T,
  config: VisualNodeConfig,
): VisualWorkflowRfNode {
  return {
    id: `${type}-step`,
    type,
    position: { x: 0, y: 0 },
    ...getVisualNodeDimensions(type),
    data: { catalogType: type, config, runStatus: "idle" },
  };
}

function renderStepPanel(node: VisualWorkflowRfNode, onChangeConfig = vi.fn()) {
  renderPanel(
    <VisualWorkflowConfigPanel
      node={node}
      issues={[]}
      onBack={vi.fn()}
      onChangeConfig={onChangeConfig}
      onChangeNodeType={vi.fn()}
      onDeleteNode={vi.fn()}
    />,
  );
  return onChangeConfig;
}

describe("Pick assignee routing list", () => {
  function pickAssignee(rules: VisualAssignmentRule[], fallbackAssigneeIds: string[] = []) {
    const config = createDefaultConfig("action.pick_assignee");
    if (config.kind !== "action.pick_assignee") throw new Error("expected pick assignee config");
    return stepNode("action.pick_assignee", { ...config, rules, fallbackAssigneeIds });
  }

  it("names the step it edits above the tabs", () => {
    renderStepPanel(pickAssignee([]));

    expect(screen.getByRole("heading", { name: "Choose assignee" })).toBeInTheDocument();
  });

  it("reads each rule as a sentence and marks one that gives work to nobody", () => {
    renderStepPanel(
      pickAssignee([
        {
          id: "fr",
          name: "",
          locales: "fr, de-DE",
          jobTypes: ["edit"],
          assigneeIds: ["user_1"],
        },
        { id: "ja", name: "", locales: "ja", jobTypes: [], assigneeIds: [] },
      ]),
    );

    const first = screen.getByRole("button", { name: /^Edit rule 1/ });
    expect(first).toHaveTextContent("French and German (Germany)");
    expect(first).toHaveTextContent("Post-edit");
    expect(first).toHaveTextContent("Ana");
    expect(screen.getByRole("button", { name: /^Edit rule 2/ })).toHaveTextContent("Add someone");
  });

  it("adds a condition only when asked, and keeps typed language codes in standard form", async () => {
    const user = userEvent.setup();
    const onChangeConfig = renderStepPanel(
      pickAssignee([{ id: "any", name: "", locales: "", jobTypes: [], assigneeIds: [] }]),
    );

    // A rule nobody gets work from opens; it offers conditions instead of showing empty ones.
    expect(screen.queryByRole("textbox", { name: "Add a language" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Language" }));
    const box = screen.getByRole("textbox", { name: "Add a language" });
    await user.type(box, "pt-br{Enter}");

    expect(onChangeConfig).toHaveBeenLastCalledWith(
      expect.objectContaining({
        rules: [expect.objectContaining({ locales: "pt-BR" })],
      }),
    );

    await user.type(box, "not a code{Enter}");
    expect(screen.getByText(/isn't a language code/)).toBeInTheDocument();
  });

  it("folds the routed work's details into one section", () => {
    renderStepPanel(pickAssignee([]));

    expect(screen.getByRole("button", { name: /Work details/ })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });
});

describe("AI translate model", () => {
  function aiTranslate(model?: VisualTranslationModel) {
    const config = createDefaultConfig("action.machine_translate");
    if (config.kind !== "action.machine_translate") throw new Error("expected AI translate config");
    return stepNode("action.machine_translate", model ? { ...config, model } : config);
  }

  it("defaults to the workspace's model", () => {
    renderStepPanel(aiTranslate());

    expect(document.getElementById("vw-machine-translate-model")).toHaveTextContent(
      "Workspace default (Claude Sonnet 5)",
    );
  });

  it("says when the chosen model's provider has no key any more", () => {
    renderStepPanel(aiTranslate({ provider: "openai", id: "gpt-5" }));

    expect(screen.getByText(/The OpenAI key was removed/)).toBeInTheDocument();
  });

  it("shows Lara, which needs no key", () => {
    renderStepPanel(aiTranslate({ source: "managed", provider: "lara", id: "lara" }));

    expect(document.getElementById("vw-machine-translate-model")).toHaveTextContent("Lara");
    expect(screen.queryByText(/key was removed/)).not.toBeInTheDocument();
  });

  it("offers DeepL on the workspace's key, and says when the key is gone", async () => {
    const deepl = { source: "byok", provider: "deepl", id: "deepl" } as const;
    resourceOptionsMock.machineTranslationEngines = [deepl];
    const user = userEvent.setup();
    const onChangeConfig = renderStepPanel(aiTranslate());
    await user.click(document.getElementById("vw-machine-translate-model")!);
    await user.click(await screen.findByRole("option", { name: "DeepL · Machine translation" }));
    expect(onChangeConfig).toHaveBeenLastCalledWith(expect.objectContaining({ model: deepl }));

    resourceOptionsMock.machineTranslationEngines = [];
    renderStepPanel(aiTranslate(deepl));
    expect(screen.getByText(/The DeepL key was removed/)).toBeInTheDocument();
  });

  describe("with Lara", () => {
    const lara = { source: "managed", provider: "lara", id: "lara" } as const;
    const picker = () => document.getElementById("vw-machine-translate-model")!;

    beforeEach(() => {
      resourceOptionsMock.machineTranslationEngines = [lara, { ...lara, id: "lara-think-low" }];
    });
    afterEach(() => {
      resourceOptionsMock.machineTranslationEngines = [];
      resourceOptionsMock.defaultTranslationChoice = null;
    });

    it("saves Lara for the step", async () => {
      const user = userEvent.setup();
      const onChangeConfig = renderStepPanel(aiTranslate());

      expect(screen.queryByText(/billed per source character/)).not.toBeInTheDocument();
      await user.click(picker());
      await user.click(await screen.findByRole("option", { name: "Lara · Machine translation" }));

      expect(onChangeConfig).toHaveBeenLastCalledWith(expect.objectContaining({ model: lara }));
    });

    it("tells Lara Think apart from Lara, and says it costs more", async () => {
      const user = userEvent.setup();
      renderStepPanel(aiTranslate({ ...lara, id: "lara-think-low" }));

      expect(picker()).toHaveTextContent("Lara Think");
      expect(screen.getByText(/costs more per character/)).toBeInTheDocument();
      await user.click(picker());
      expect(
        await screen.findByRole("option", { name: "Lara Think · Machine translation" }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("option", { name: "Lara · Machine translation" }),
      ).toBeInTheDocument();
    });

    it("says how a step with Lara is billed", () => {
      renderStepPanel(aiTranslate(lara));

      expect(picker()).toHaveTextContent("Lara");
      expect(screen.getByText(/billed per source character/)).toBeInTheDocument();
      expect(screen.queryByText(/key was removed/)).not.toBeInTheDocument();
    });

    it("names Lara when it is the workspace default", () => {
      resourceOptionsMock.defaultTranslationChoice = lara;
      renderStepPanel(aiTranslate());

      expect(picker()).toHaveTextContent("Workspace default (Lara)");
      expect(screen.getByText(/billed per source character/)).toBeInTheDocument();
    });

    it("isn't offered when the workspace can't choose it", async () => {
      resourceOptionsMock.machineTranslationEngines = [];
      const user = userEvent.setup();
      renderStepPanel(aiTranslate());

      await user.click(picker());
      expect(await screen.findByRole("option", { name: /Workspace default/ })).toBeInTheDocument();
      expect(screen.queryByRole("option", { name: /Lara/ })).not.toBeInTheDocument();
    });
  });
});
