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
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import type {
  VisualCatalogType,
  VisualNodeConfig,
  VisualWorkflowRfNode,
  VisualWorkflowValidationIssue,
} from "@/lib/visual-workflows/schema/types";

import { VisualWorkflowConfigPanel } from "./visual-workflow-config-panel";
import { DEFAULT_WORK_SCOPE } from "@/packages/workflows/choosing-work/work-scope";
import { workStepEdge, workStepNode } from "./work-what.fixture";

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: { project: { files: async () => ({ files: [] }) } },
    loading: false,
  }),
}));

vi.mock("./visual-workflow-resource-options", () => ({
  useVisualWorkflowResourceOptions: () => ({
    projects: [{ id: "project-1", name: "Acme", source: "native", sourceLocale: "en-US" }],
    projectsLoading: false,
    members: [
      { userId: "11111111-1111-4111-8111-111111111111", workosUserId: "user_1", label: "Ana" },
    ],
    teams: [],
    taskTeams: [],
    workflows: [],
    repositories: [],
    gitlabProjects: [],
    bitbucketRepositories: [],
    resourceOptionsFor: () => [],
    modelKeys: [],
    defaultModelKey: null,
    modelKeysLoading: false,
    modelKeysKnown: true,
    machineTranslationEngines: [],
    defaultTranslationChoice: null,
  }),
}));

const WORK_STEPS: VisualCatalogType[] = [
  "action.machine_translate",
  "action.create_task",
  "action.check_progress",
  "action.run_qa",
];

function Panel({
  initial,
  others = [],
  issues = [],
  onChange,
}: {
  initial: VisualWorkflowRfNode;
  others?: VisualWorkflowRfNode[];
  issues?: VisualWorkflowValidationIssue[];
  onChange: (config: VisualNodeConfig) => void;
}) {
  const [node, setNode] = useState(initial);
  return (
    <VisualWorkflowConfigPanel
      node={node}
      nodes={[...others, node]}
      edges={others.map((other) => workStepEdge(other.id, initial.id))}
      issues={issues}
      onBack={vi.fn()}
      onChangeConfig={(config) => {
        setNode({ ...node, data: { ...node.data, config } });
        onChange(config);
      }}
      onChangeNodeType={vi.fn()}
      onDeleteNode={vi.fn()}
    />
  );
}

function renderPanel(props: Omit<Parameters<typeof Panel>[0], "onChange">) {
  const onChange = vi.fn();
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <IntlProvider locale="en" messages={{}}>
      <QueryClientProvider client={queryClient}>
        <Panel {...props} onChange={onChange} />
      </QueryClientProvider>
    </IntlProvider>,
  );
  return { onChange, user: userEvent.setup() };
}

describe("work steps in the settings panel", () => {
  it.each(WORK_STEPS)(
    "keeps the file and language boxes of a %s step without a What line",
    (type) => {
      renderPanel({ initial: workStepNode("step", type) });

      expect(document.getElementById("vw-localization-source-file")).not.toBeNull();
      expect(document.getElementById("vw-localization-target-locales")).not.toBeNull();
      expect(screen.queryByTestId("vw-what-sentence")).toBeNull();
      expect(
        screen.getByRole("button", { name: "Work on several files or languages" }),
      ).toBeTruthy();
    },
  );

  it.each(WORK_STEPS)("shows the What line of a %s step in place of those boxes", (type) => {
    renderPanel({ initial: workStepNode("step", type, { scope: DEFAULT_WORK_SCOPE }) });

    expect(screen.getByTestId("vw-what-sentence")).toBeTruthy();
    expect(document.getElementById("vw-localization-source-file")).toBeNull();
    expect(document.getElementById("vw-localization-target-locales")).toBeNull();
    expect(screen.queryByRole("button", { name: "Work on several files or languages" })).toBeNull();
  });

  it("leaves a QA step that checks typed text alone", () => {
    renderPanel({
      initial: workStepNode("qa", "action.run_qa", { mode: "inline", scope: DEFAULT_WORK_SCOPE }),
    });

    expect(screen.queryByTestId("vw-what-sentence")).toBeNull();
    expect(screen.queryByRole("button", { name: "Work on several files or languages" })).toBeNull();
  });

  it("turns the boxes into a What line with one click", async () => {
    const { onChange, user } = renderPanel({
      initial: workStepNode("progress", "action.check_progress", { targetLocales: "fr" }),
    });

    await user.click(screen.getByRole("button", { name: "Work on several files or languages" }));

    expect(onChange.mock.lastCall![0]).toMatchObject({
      scope: {
        files: { mode: "project" },
        languages: { mode: "only", locales: ["fr"] },
        strings: { state: "all" },
      },
    });
    expect(screen.getByTestId("vw-what-sentence").textContent).toBe(
      "Count every file in the project in French, all strings",
    );
  });

  it("marks the What line the workflow's check rejects", () => {
    renderPanel({
      initial: workStepNode("step", "action.machine_translate", { scope: DEFAULT_WORK_SCOPE }),
      issues: [
        { code: "invalid_node_config", nodeId: "step", field: "scope", reason: "invalid" },
      ] as VisualWorkflowValidationIssue[],
    });

    expect(
      screen.getAllByText(
        "Something in this line cannot be used. Check the earlier step and the patterns.",
      ).length,
    ).toBeGreaterThan(0);
  });
});

describe("Assign task with a What line in the settings panel", () => {
  const task = (patch: Record<string, unknown> = {}) =>
    workStepNode("task", "action.create_task", {
      step: "edit",
      scope: DEFAULT_WORK_SCOPE,
      ...patch,
    });

  it("offers Choose by rules only with a What line", async () => {
    const { user } = renderPanel({ initial: workStepNode("task", "action.create_task") });

    await user.click(document.getElementById("vw-create-task-mode")!);
    expect(screen.queryByRole("option", { name: "Choose by rules" })).toBeNull();
  });

  it("chooses who by rules: a rule list, everyone else and how one of several is picked", async () => {
    const { onChange, user } = renderPanel({ initial: task() });

    expect(screen.getByRole("radiogroup", { name: "One task for" })).toBeTruthy();
    await user.click(document.getElementById("vw-create-task-mode")!);
    await user.click(await screen.findByRole("option", { name: "Choose by rules" }));
    expect(onChange.mock.lastCall![0]).toMatchObject({ assignmentMode: "rules" });

    // One person for every task is no longer asked for.
    expect(document.getElementById("vw-create-task-assignee")).toBeNull();
    expect(screen.getByText("Everyone else")).toBeTruthy();
    expect(screen.getByText("When a rule has several people")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Add rule" }));
    const added = onChange.mock.lastCall![0] as { rules: unknown[] };
    expect(added.rules).toHaveLength(1);
  });

  it("says so when the rules name nobody", () => {
    renderPanel({
      initial: task({ assignmentMode: "rules", rules: [], fallbackAssigneeIds: [] }),
      issues: [
        { code: "invalid_node_config", nodeId: "task", field: "rules", reason: "required" },
      ] as VisualWorkflowValidationIssue[],
    });

    expect(
      screen.getAllByText("Add a rule with people, or add people under Everyone else.").length,
    ).toBe(2);
  });

  it("picks the earlier step the tasks open after", async () => {
    const translate = workStepNode("machine_translate", "action.machine_translate", {
      scope: DEFAULT_WORK_SCOPE,
    });
    const { onChange, user } = renderPanel({ initial: task(), others: [translate] });

    expect(document.getElementById("vw-task-after-job")).toBeNull();
    await user.click(screen.getByRole("combobox", { name: "Opens after" }));
    await user.click(await screen.findByRole("option", { name: "After AI translate is done" }));

    expect(onChange.mock.lastCall![0]).toMatchObject({
      afterJobId: "{{ nodes.machine_translate.jobIds }}",
    });
  });
});
