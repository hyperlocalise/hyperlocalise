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
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { DoneMark } from "@/components/ui/done-mark";
import { FailureNotice } from "@/components/ui/failure-notice";
import {
  fromVisualWorkflowV3Definition,
  toVisualWorkflowV3Definition,
} from "@/lib/visual-workflows/schema/serializers";
import { buildVisualWorkflowTemplate } from "@/lib/visual-workflows/templates/visual-workflow-templates";
import type {
  VisualWorkflowRfEdge,
  VisualWorkflowRfNode,
} from "@/lib/visual-workflows/schema/types";

import {
  visualWorkflowDemoDraft,
  visualWorkflowPlaygroundDraft,
  visualWorkflowQuickAddDraft,
  visualWorkflowRetryDraft,
  visualWorkflowSwitchDeleteDraft,
  visualWorkflowWaitDraft,
  visualWorkflowHumanApprovalDraft,
  visualWorkflowMergeDraft,
  visualWorkflowSequenceDraft,
  visualWorkflowTerminalNodesDraft,
  visualWorkflowTryCatchDraft,
  visualWorkflowCallWorkflowDraft,
  visualWorkflowObjectNodesDraft,
} from "./visual-workflow-editor.fixture";
import { SHOW_WIRING_STORAGE_KEY } from "@/packages/workflows/arranging-steps/canvas";
import { VisualWorkflowEditor } from "./visual-workflow-editor";

const edgeKindsDraft = {
  name: "Execution and data edges",
  nodes: [
    {
      id: "trigger",
      type: "trigger.manual" as const,
      position: { x: 80, y: 180 },
      data: {
        catalogType: "trigger.manual" as const,
        config: { kind: "trigger.manual" as const },
        runStatus: "idle" as const,
      },
    },
    {
      id: "request",
      type: "action.http" as const,
      position: { x: 420, y: 180 },
      data: {
        catalogType: "action.http" as const,
        config: {
          kind: "action.http" as const,
          method: "GET" as const,
          url: "https://example.com/api/items",
        },
        outputFields: [
          {
            path: "items",
            type: "array" as const,
          },
        ],
        runStatus: "idle" as const,
      },
    },
  ],
  edges: [
    {
      id: "execution-edge",
      source: "trigger",
      target: "request",
      sourceHandle: "success",
      targetHandle: "input",
      data: { kind: "execution" as const },
    },
    {
      id: "data-edge",
      source: "trigger",
      target: "request",
      sourceHandle: "triggeredAt",
      targetHandle: "url",
      data: { kind: "data" as const },
    },
  ],
};

const invalidStepDraft = {
  name: "A step with an empty setting",
  nodes: [
    edgeKindsDraft.nodes[0]!,
    {
      id: "notify",
      type: "action.notify_slack" as const,
      position: { x: 420, y: 180 },
      data: {
        catalogType: "action.notify_slack" as const,
        config: {
          kind: "action.notify_slack" as const,
          channelId: "",
          message: "Deployed",
          onError: "stop" as const,
        },
        runStatus: "idle" as const,
      },
    },
  ],
  edges: [
    {
      id: "execution-edge",
      source: "trigger",
      target: "notify",
      sourceHandle: "success",
      targetHandle: "input",
      data: { kind: "execution" as const },
    },
  ],
};

/** Steps list their data ports only while Show wiring is on, or while they are selected. */
const withWiringShown = () => window.localStorage.setItem(SHOW_WIRING_STORAGE_KEY, "true");

const meta = {
  // The canvas remembers Show wiring, so one story would change the next.
  beforeEach: () => window.localStorage.removeItem(SHOW_WIRING_STORAGE_KEY),
  title: "App/Automations/Visual Workflow",
  component: VisualWorkflowEditor,
  parameters: {
    layout: "fullscreen",
    docs: {
      description: {
        component:
          "Interactive playground for visual workflows. Add nodes from the picker, connect steps, configure each node, and run **Test workflow** to execute the graph in the browser. Logic nodes run for real; HTTP, Slack, and AI steps return simulated outputs.",
        story:
          "Shows execution and data ports with compatible-port highlighting. Invalid connections are rejected before they are committed to the graph.",
      },
    },
  },
  decorators: [
    (Story) => (
      <div className="flex h-[100svh] flex-col">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof VisualWorkflowEditor>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {
  name: "Playground",
  args: {
    initialName: visualWorkflowPlaygroundDraft.name,
    initialNodes: visualWorkflowPlaygroundDraft.nodes,
    initialEdges: visualWorkflowPlaygroundDraft.edges,
    previewMode: true,
    playgroundMode: true,
  },
};

const mtpeTemplateDraft = fromVisualWorkflowV3Definition(
  buildVisualWorkflowTemplate("mtpe-on-upload"),
);
const tepTemplateDraft = fromVisualWorkflowV3Definition(
  buildVisualWorkflowTemplate("tep-on-upload"),
);

const twoStepReviewTemplateDraft = fromVisualWorkflowV3Definition(
  buildVisualWorkflowTemplate("two-step-review-on-upload"),
);
const translateInTmsTemplateDraft = fromVisualWorkflowV3Definition(
  buildVisualWorkflowTemplate("translate-in-tms"),
);

/** The MTPE template as it opens: four steps in a line, one run for a whole sync. */
export const MtpeTemplate: Story = {
  name: "Template: MTPE",
  args: {
    initialName: "MTPE: AI translation, then post-edit",
    initialNodes: mtpeTemplateDraft.nodes,
    initialEdges: mtpeTemplateDraft.edges,
    previewMode: true,
    playgroundMode: true,
  },
};

/** The TEP template as it opens: five steps in a line, each task after the one before it. */
export const TepTemplate: Story = {
  name: "Template: TEP",
  args: {
    initialName: "TEP: translate, edit, proofread",
    initialNodes: tepTemplateDraft.nodes,
    initialEdges: tepTemplateDraft.edges,
    previewMode: true,
    playgroundMode: true,
  },
};

/** The two-step review template as it opens: AI translation, then two reviews by different people. */
export const TwoStepReviewTemplate: Story = {
  name: "Template: Two-step review",
  args: {
    initialName: "Two-step review: AI translation, then two reviewers",
    initialNodes: twoStepReviewTemplateDraft.nodes,
    initialEdges: twoStepReviewTemplateDraft.edges,
    previewMode: true,
    playgroundMode: true,
  },
};

/** The template that sends a file to another TMS. Its first TMS step asks which TMS to use. */
export const TranslateInTmsTemplate: Story = {
  name: "Template: Translate in your TMS",
  args: {
    initialName: "Translate in your TMS",
    initialNodes: translateInTmsTemplateDraft.nodes,
    initialEdges: translateInTmsTemplateDraft.edges,
    previewMode: true,
    playgroundMode: true,
  },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: /TMS job.*TMS is required/ }));
    await expect(
      await canvas.findByRole("textbox", { name: "TMS project ID" }),
    ).toBeInTheDocument();
  },
};

export const SampleWorkflow: Story = {
  name: "Sample workflow",
  args: {
    initialName: visualWorkflowDemoDraft.name,
    initialNodes: visualWorkflowDemoDraft.nodes,
    initialEdges: visualWorkflowDemoDraft.edges,
    previewMode: true,
    playgroundMode: true,
  },
};

export const KeyboardShortcuts: Story = {
  name: "Keyboard shortcuts",
  parameters: {
    docs: {
      description: {
        story:
          "Hold Ctrl (⌘ on a Mac) to see each action's shortcut. Press ? for the full list. Save and test still run from a field; N and F do not.",
      },
    },
  },
  args: {
    initialName: visualWorkflowDemoDraft.name,
    initialNodes: visualWorkflowDemoDraft.nodes,
    initialEdges: visualWorkflowDemoDraft.edges,
    onSave: fn(),
  },
};

export const QuickAddBranches: Story = {
  name: "Quick-add Switch and For Each",
  args: {
    initialName: visualWorkflowQuickAddDraft.name,
    initialNodes: visualWorkflowQuickAddDraft.nodes,
    initialEdges: visualWorkflowQuickAddDraft.edges,
    previewMode: true,
    playgroundMode: true,
  },
  play: async ({ canvas }) => {
    const click = async (name: string | RegExp) => {
      const button = await canvas.findByRole("button", { name }, { timeout: 10_000 });
      button.click();
    };

    await click("Add node from Case 2");
    await click(/Assign values into the workflow context/);
    await expect(
      await canvas.findByTestId(/visual-workflow-edge-switch-.+-case-ready$/),
    ).toBeInTheDocument();
    await expect(canvas.queryByTestId("visual-workflow-validation-issues")).not.toBeInTheDocument();

    await click("Add node from Each item");
    await click(/Assign values into the workflow context/);
    await waitFor(async () => {
      await expect(canvas.getAllByTestId(/visual-workflow-edge-loop-.+-each$/)).toHaveLength(2);
    });
    await expect(canvas.queryByTestId("visual-workflow-validation-issues")).not.toBeInTheDocument();

    await click("Add node from Done");
    await click(/Assign values into the workflow context/);
    await expect(
      await canvas.findByTestId(/visual-workflow-edge-loop-.+-done$/),
    ).toBeInTheDocument();
    await expect(canvas.queryByTestId("visual-workflow-validation-issues")).not.toBeInTheDocument();
  },
};

export const AddAtViewCenter: Story = {
  name: "Add a step in the middle of the view",
  parameters: {
    docs: {
      description: {
        story:
          'A step picked without a "+" on another step lands in the middle of what the canvas shows, wherever the view has been moved to. A second one is set a little off the first, so both can be seen.',
      },
    },
  },
  args: {
    initialName: visualWorkflowQuickAddDraft.name,
    initialNodes: visualWorkflowQuickAddDraft.nodes,
    initialEdges: visualWorkflowQuickAddDraft.edges,
    previewMode: true,
    playgroundMode: true,
  },
  play: async ({ canvas, canvasElement }) => {
    const pick = async () => {
      const button = await canvas.findByRole(
        "button",
        { name: /Assign values into the workflow context/ },
        { timeout: 10_000 },
      );
      button.click();
    };
    const selectedStep = () =>
      canvasElement.querySelector<HTMLElement>(".react-flow__node.selected");
    const middle = (element: Element) => {
      const box = element.getBoundingClientRect();
      return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    };
    const view = canvasElement.querySelector(".react-flow") as HTMLElement;

    await pick();
    await waitFor(() => expect(selectedStep()).not.toBeNull());
    const first = selectedStep()!;
    // The step's real height can differ from the size it was placed by, so the middle of the view
    // is only required to fall inside it from top to bottom.
    await waitFor(() => expect(Math.abs(middle(first).x - middle(view).x)).toBeLessThan(2));
    const box = first.getBoundingClientRect();
    await expect(box.top).toBeLessThan(middle(view).y);
    await expect(box.bottom).toBeGreaterThan(middle(view).y);

    await userEvent.click(canvas.getByRole("button", { name: "Back" }));
    await pick();
    await waitFor(() => expect(selectedStep()).not.toBe(first));
    await waitFor(() => expect(selectedStep()).not.toBeNull());
    const second = selectedStep()!;
    await expect(second.getBoundingClientRect().left).toBeGreaterThan(box.left);
    await expect(second.getBoundingClientRect().top).toBeGreaterThan(box.top);
  },
};

export const UndoRedo: Story = {
  name: "Undo and redo an added node",
  parameters: {
    docs: {
      description: {
        story:
          "Every change to the graph is a step on one undo stack: adding a node from a handle is taken back by Undo, with its edge, and put back by Redo. The step Redo puts back has a violet band until it is selected.",
      },
    },
  },
  args: {
    initialName: visualWorkflowQuickAddDraft.name,
    initialNodes: visualWorkflowQuickAddDraft.nodes,
    initialEdges: visualWorkflowQuickAddDraft.edges,
    previewMode: true,
    playgroundMode: true,
  },
  play: async ({ canvas, canvasElement }) => {
    const click = async (name: string | RegExp) => {
      const button = await canvas.findByRole("button", { name }, { timeout: 10_000 });
      button.click();
    };
    const edge = /visual-workflow-edge-switch-.+-case-ready$/;

    await expect(await canvas.findByRole("button", { name: "Undo" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await click("Add node from Case 2");
    await click(/Assign values into the workflow context/);
    await expect(await canvas.findByTestId(edge)).toBeInTheDocument();

    await click("Undo");
    await waitFor(async () => {
      await expect(canvas.queryByTestId(edge)).not.toBeInTheDocument();
    });
    await expect(await canvas.findByRole("button", { name: "Undo" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );

    await click("Redo");
    const restored = await canvas.findByTestId(edge);
    await expect(await canvas.findByRole("button", { name: "Redo" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );

    const stepId = /^visual-workflow-edge-switch-(.+)-case-ready$/.exec(
      restored.dataset.testid ?? "",
    )?.[1];
    const step = canvasElement.querySelector(
      `.react-flow__node[data-id="${stepId}"] [data-slot="step"]`,
    ) as HTMLElement;
    await expectBand(step, "fresh");
    await userEvent.click(step);
    await expectBand(step, "--ring");
  },
};

export const UndoMove: Story = {
  name: "Undo a moved node",
  parameters: {
    docs: {
      description: {
        story:
          "Moving a node by hand is a step on the same stack as every other change, so Undo puts it back where it was.",
      },
    },
  },
  args: {
    initialName: visualWorkflowQuickAddDraft.name,
    initialNodes: visualWorkflowQuickAddDraft.nodes,
    initialEdges: visualWorkflowQuickAddDraft.edges,
    previewMode: true,
    playgroundMode: true,
  },
  play: async ({ canvas }) => {
    // The picker lists a "Switch" row too; the node is the one on the canvas.
    const titles = await canvas.findAllByText("Switch", {}, { timeout: 10_000 });
    const node = titles
      .map((title) => title.closest<HTMLElement>(".react-flow__node"))
      .find((candidate) => candidate !== null);
    await expect(node).not.toBeUndefined();
    const before = node!.style.transform;

    // A focused node moves with the arrow keys; each press is one step.
    await userEvent.click(node!);
    await userEvent.keyboard("{ArrowRight}");
    await waitFor(async () => {
      await expect(node!.style.transform).not.toBe(before);
    });

    await userEvent.click(canvas.getByRole("button", { name: "Undo" }));
    await waitFor(async () => {
      await expect(node!.style.transform).toBe(before);
    });
  },
};

export const UndoNoticeDismissedOnEdit: Story = {
  name: "Dismiss the undo notice after a new edit",
  parameters: {
    docs: {
      description: {
        story:
          "A notice for a settings change taken back while its panel is closed goes away once another edit is recorded, so its Redo no longer offers a cleared stack.",
      },
    },
  },
  args: {
    initialName: invalidStepDraft.name,
    initialNodes: invalidStepDraft.nodes,
    initialEdges: invalidStepDraft.edges,
    previewMode: true,
    playgroundMode: true,
  },
  play: async ({ canvas, canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    const titles = await canvas.findAllByText("Notify Slack", {}, { timeout: 10_000 });
    const node = titles
      .map((title) => title.closest<HTMLElement>(".react-flow__node"))
      .find((candidate) => candidate !== null);
    await expect(node).not.toBeUndefined();
    await userEvent.click(node!);

    const channel = await canvas.findByLabelText("Slack channel ID");
    await userEvent.type(channel, "#deploys");
    await userEvent.click(await canvas.findByRole("button", { name: "Back" }));

    await userEvent.click(await canvas.findByRole("button", { name: "Undo" }));
    await expect(await page.findByText("Undo changing a step's settings")).toBeInTheDocument();

    await userEvent.type(await canvas.findByRole("textbox", { name: "Workflow name" }), "!");
    await waitFor(async () => {
      await expect(page.queryByText("Undo changing a step's settings")).not.toBeInTheDocument();
    });
    await expect(await canvas.findByRole("button", { name: "Redo" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  },
};

export const SwitchCaseDelete: Story = {
  name: "Deleting a Switch case keeps other branches",
  args: {
    initialName: visualWorkflowSwitchDeleteDraft.name,
    initialNodes: visualWorkflowSwitchDeleteDraft.nodes,
    initialEdges: visualWorkflowSwitchDeleteDraft.edges,
    previewMode: true,
    playgroundMode: true,
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByTestId("visual-workflow-edge-switch-pending-case-pending"),
    ).toBeInTheDocument();
    await expect(
      await canvas.findByTestId("visual-workflow-edge-switch-ready-case-ready"),
    ).toBeInTheDocument();

    // The list of steps beside the canvas has a Switch too.
    const switchTitle = (await canvas.findAllByText("Switch", {}, { timeout: 10_000 }))[0]!;
    switchTitle.click();

    const removeFirst = await canvas.findByRole(
      "button",
      { name: "Remove case 1" },
      { timeout: 10_000 },
    );
    removeFirst.click();

    await waitFor(() =>
      expect(
        canvas.queryByTestId("visual-workflow-edge-switch-pending-case-pending"),
      ).not.toBeInTheDocument(),
    );
    await expect(
      await canvas.findByTestId("visual-workflow-edge-switch-ready-case-ready"),
    ).toBeInTheDocument();
    // The step behind the deleted case has nothing leading to it now, and that is the only issue.
    await expect(
      await canvas.findByRole("button", { name: /Connect every step to the workflow/ }),
    ).toBeInTheDocument();
  },
};

/** The test run needs values first; the notice is above the button and opens the first step. */
export const TestNotStarted: Story = {
  args: {
    initialName: "Upload, translate, tell the team",
    initialNodes: tepTemplateDraft.nodes,
    initialEdges: tepTemplateDraft.edges,
    actionsFailure: (
      <FailureNotice
        title="Couldn't publish the workflow"
        reason="Fix the issues in the workflow before publishing."
        onDismiss={() => {}}
      />
    ),
  },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Test workflow" }));
    const notice = await canvas.findByText(/test values? (is|are) missing/);
    await expect(notice).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Show" })).toBeEnabled();
  },
};

const testRun = (status: string) => ({
  id: "run-test",
  status,
  triggerSource: "manual",
  mode: "test",
  definitionVersion: 3,
  createdAt: "2026-12-24T02:00:00.000Z",
  updatedAt: "2026-12-24T02:01:00.000Z",
  inputSnapshot: {},
  outputSummary: {},
  error: null,
  nodeRuns: [
    {
      id: "node-run-1",
      nodeId: "request",
      status: "succeeded",
      outputSnapshot: { status: 200, ok: true, headers: {}, body: "ok" },
    },
  ],
});

/** A test run that waits for a person says so above the button, and leads to the run. */
export const TestNeedsAttention: Story = {
  args: {
    initialName: edgeKindsDraft.name,
    initialNodes: edgeKindsDraft.nodes,
    initialEdges: edgeKindsDraft.edges.filter((edge) => edge.data.kind === "execution"),
    initialTestSetup: {
      data: {
        trigger: { triggeredAt: "2026-12-24T02:00:00.000Z" },
        request: { status: 200, ok: true, headers: {}, body: "ok", items: [] },
      },
      realNodeIds: [],
      failures: {},
    },
    organizationSlug: "acme",
    visualWorkflowId: "workflow-1",
    workflowStatus: "active",
    onSave: fn(),
    onStatusChange: fn(),
    visualWorkflowsApi: {
      createVisualWorkflowRun: async () => ({ run: testRun("needs_attention") }),
      listVisualWorkflowRuns: async () => [testRun("needs_attention")],
      getVisualWorkflowRun: async () => testRun("needs_attention"),
    } as never,
  },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Test workflow" }));
    await expect(await canvas.findByText("The test run needs your attention")).toBeVisible();

    await userEvent.click(canvas.getByRole("button", { name: "See run" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Use as test data" }));
    await waitFor(() => expect(canvas.getByText("Copied to 1 step")).toBeVisible());
  },
};

/** For two seconds the Save button says that it saved, and the switch what it changed. */
export const JustSaved: Story = {
  args: {
    ...TestNeedsAttention.args,
    savedLabel: "Saved",
    statusMark: <DoneMark>Active</DoneMark>,
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("switch", { name: "Active" })).toBeChecked();
    await waitFor(() => expect(canvas.getByText("Saved")).toBeVisible());
  },
};

export const PortCompatibility: Story = {
  beforeEach: withWiringShown,
  name: "Port compatibility",
  parameters: {
    docs: {
      description: {
        story:
          "Shows execution and data ports with compatible-port highlighting. Invalid connections are rejected before they are committed to the graph.",
      },
    },
  },
  args: {
    initialName: edgeKindsDraft.name,
    initialNodes: edgeKindsDraft.nodes,
    initialEdges: edgeKindsDraft.edges,
    previewMode: true,
    playgroundMode: true,
  },
  play: async ({ canvas }) => {
    const executionInput = await canvas.findAllByLabelText("Execution input");
    const dataOutput = await canvas.findByLabelText("Data output: triggeredAt, string");
    const dataInput = await canvas.findByLabelText("Data input: url, string");
    const optionalInput = await canvas.findByLabelText("Data input: body, unknown, optional");
    const arrayInput = await canvas.findByLabelText("Data output: items, array");

    await expect(executionInput).toHaveLength(1);
    await waitFor(async () =>
      expect(await canvas.findAllByLabelText("Execution success")).toHaveLength(2),
    );

    await expect(dataOutput).toBeInTheDocument();
    await expect(dataInput).toBeInTheDocument();
    await expect(optionalInput).toBeInTheDocument();
    await expect(arrayInput).toBeInTheDocument();

    await expect(
      await canvas.findByTestId("visual-workflow-edge-trigger-request-triggeredAt"),
    ).toBeInTheDocument();

    await expect(await canvas.findByTestId("visual-workflow-port-url")).toBeInTheDocument();
    // A request has a body, and so has its response.
    await waitFor(async () =>
      expect(await canvas.findAllByTestId("visual-workflow-port-body")).toHaveLength(2),
    );

    for (const type of ["string", "number", "boolean", "object", "array", "unknown"]) {
      await expect((await canvas.findAllByText(type)).length).toBeGreaterThan(0);
    }

    // A handle's glyph is hollow until a wire is attached, then filled.
    await expect(dataInput).toHaveAttribute("data-connected");
    await expect(dataOutput).toHaveAttribute("data-connected");
    await expect(optionalInput).not.toHaveAttribute("data-connected");
    await expect(dataInput.querySelector("svg")).toHaveAttribute("fill", "currentColor");
    await expect(optionalInput.querySelector("svg")).toHaveAttribute("fill", "var(--card)");
    await expect(executionInput[0]).toHaveAttribute("data-connected");

    await expect(dataInput.className).toContain("[&.connectingto.valid]:text-success");
    await expect(dataInput.querySelector("svg")?.getAttribute("class")).toContain(
      "group-[.connectingto]/handle:opacity-30",
    );

    // A port's dot takes its type's colour and sits on the card's edge, clear of the port's name.
    await expect(getComputedStyle(dataInput).color).not.toBe(getComputedStyle(optionalInput).color);
    const urlName = within(canvas.getByTestId("visual-workflow-port-url")).getByText("url");
    await expect(dataInput.getBoundingClientRect().right).toBeLessThanOrEqual(
      urlName.getBoundingClientRect().left,
    );

    // An execution handle is an arrow, a data port a round dot.
    const executionIcon = executionInput[0]!.querySelector("svg");
    await expect(executionIcon).not.toBeNull();
    await expect(executionIcon!.innerHTML).not.toBe(dataInput.querySelector("svg")?.innerHTML);

    await expect(canvas.queryByTestId("visual-workflow-validation-issues")).not.toBeInTheDocument();

    const requestNode = (await canvas.findByTestId("visual-workflow-port-url")).closest(
      ".react-flow__node",
    );
    await expect(requestNode).not.toBeNull();
    await userEvent.click(requestNode!);

    // A wired setting names the output that feeds it, in place of a box to type in.
    const urlLabel = await canvas.findByText("URL", { selector: "label" });
    const urlField = urlLabel.parentElement!.parentElement;
    await expect(urlField).not.toBeNull();
    await expect(within(urlField!).queryByRole("textbox")).not.toBeInTheDocument();
    await expect(urlField!.querySelector('[data-slot="bound-source"]')).toHaveTextContent(
      "triggeredAt",
    );
    await expect(within(urlField!).getByRole("button", { name: "Disconnect" })).toBeEnabled();
  },
};

export const StepSettingsTabs: Story = {
  name: "Step settings tabs",
  parameters: {
    docs: {
      description: {
        story:
          "A step's settings open on its own form, where a setting that an earlier step can feed shows its port. Its outputs are on a tab of their own, in the header row beside Back and Delete step. The chosen tab stays when another step is selected, and picking an issue shows the tab the issue is marked on.",
      },
    },
  },
  args: {
    initialName: invalidStepDraft.name,
    initialNodes: invalidStepDraft.nodes,
    initialEdges: invalidStepDraft.edges,
    previewMode: true,
    playgroundMode: true,
  },
  play: async ({ canvas }) => {
    const stepTitled = async (title: string) => {
      const titles = await canvas.findAllByText(title, {}, { timeout: 10_000 });
      return titles
        .map((entry) => entry.closest<HTMLElement>(".react-flow__node"))
        .find((candidate) => candidate !== null)!;
    };
    const expectSelectedTab = (name: string) =>
      waitFor(() =>
        expect(canvas.getByRole("tab", { name })).toHaveAttribute("aria-selected", "true"),
      );

    await userEvent.click(await stepTitled("Notify Slack"));
    await expectSelectedTab("Configuration");
    await waitFor(async () =>
      expect(await canvas.findByLabelText("Slack channel ID")).toBeVisible(),
    );
    await expect(canvas.queryByRole("tab", { name: "Inputs" })).not.toBeInTheDocument();

    // The tabs share the header's one row with the two icon buttons, and none is cut short.
    const tabs = await canvas.findByRole("tablist", { name: "Step settings" });
    const middle = (element: Element) => {
      const box = element.getBoundingClientRect();
      return box.top + box.height / 2;
    };
    const settings = within(canvas.getByRole("complementary", { name: "Workflow steps" }));
    for (const name of ["Back", "Delete step"]) {
      await expect(
        Math.abs(middle(settings.getByRole("button", { name })) - middle(tabs)),
      ).toBeLessThan(1);
    }
    for (const label of tabs.querySelectorAll("[role=tab] > span")) {
      await expect(label.scrollWidth).toBeLessThanOrEqual(label.clientWidth);
    }

    await userEvent.click(await canvas.findByRole("tab", { name: "Outputs" }));
    await expect(
      await canvas.findByText("Output fields (path, type, optional)"),
    ).toBeInTheDocument();

    // Another step, picked on the canvas: the tab stays.
    await userEvent.click(await stepTitled("Manual trigger"));
    await expectSelectedTab("Outputs");

    // The issue is about a setting of the Slack step's own form.
    await userEvent.click(await canvas.findByText("Slack channel ID is required."));
    await expectSelectedTab("Configuration");
    await expect(await canvas.findByLabelText("Slack channel ID")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  },
};

export const StepTestChoices: Story = {
  name: "A step's test run choices",
  parameters: {
    docs: {
      description: {
        story:
          "A step that calls out can use its test data or run for real in test runs, and while it uses test data it can be set to fail. A step that runs for real is marked on the canvas, and the test settings count such steps and set them all at once.",
      },
    },
  },
  args: {
    initialName: invalidStepDraft.name,
    initialNodes: invalidStepDraft.nodes,
    initialEdges: invalidStepDraft.edges,
    organizationSlug: "acme",
    visualWorkflowId: "workflow-1",
    visualWorkflowsApi: {
      createVisualWorkflowRun: fn(),
      getVisualWorkflowRun: fn(),
    } as never,
  },
  play: async ({ canvas }) => {
    const titles = await canvas.findAllByText("Notify Slack", {}, { timeout: 10_000 });
    const slackNode = titles
      .map((entry) => entry.closest<HTMLElement>(".react-flow__node"))
      .find((candidate) => candidate !== null)!;
    await userEvent.click(slackNode);
    await userEvent.click(await canvas.findByRole("tab", { name: "Test" }));

    // A failure goes through the step's On error setting.
    await userEvent.click(canvas.getByRole("combobox", { name: "Outcome" }));
    await userEvent.click(await within(document.body).findByRole("option", { name: "Fails" }));
    await expect(
      await canvas.findByText("On error is set to Stop, so the test run stops at this step."),
    ).toBeInTheDocument();
    await waitFor(() => expect(canvas.getByLabelText("Error message")).toBeVisible());

    // Running for real replaces the test data, and the card says so.
    await userEvent.click(canvas.getByRole("combobox", { name: "In a test run" }));
    await userEvent.click(
      await within(document.body).findByRole("option", { name: "Run for real" }),
    );
    await expect(canvas.queryByRole("combobox", { name: "Outcome" })).not.toBeInTheDocument();
    await expect(within(slackNode).getByText("Runs for real in test runs")).toBeInTheDocument();

    await userEvent.click(canvas.getByRole("button", { name: "Test settings" }));
    const popover = within(document.body);
    await expect(await popover.findByText("1 step runs for real.")).toBeInTheDocument();
    await userEvent.click(popover.getByRole("button", { name: "Use test data everywhere" }));
    await expect(await popover.findByText("Every step uses its test data.")).toBeInTheDocument();
    await waitFor(() =>
      expect(within(slackNode).queryByText("Runs for real in test runs")).not.toBeInTheDocument(),
    );
  },
};

const failedRun = {
  id: "run-1",
  status: "failed",
  triggerSource: "scheduled",
  mode: "live",
  definitionVersion: 3,
  createdAt: "2026-12-24T02:00:00.000Z",
  updatedAt: "2026-12-24T02:01:00.000Z",
  inputSnapshot: {},
  outputSummary: {},
  error: { code: "request_failed", message: "The access token has expired." },
  nodeRuns: [],
};

export const OpenedOnARun: Story = {
  name: "Opened on a run",
  parameters: {
    docs: {
      description: {
        story: "A notification about a failed run opens the workflow on that run, not the canvas.",
      },
    },
  },
  args: {
    initialName: invalidStepDraft.name,
    initialNodes: invalidStepDraft.nodes,
    initialEdges: invalidStepDraft.edges,
    organizationSlug: "acme",
    visualWorkflowId: "workflow-1",
    initialRunId: failedRun.id,
    visualWorkflowsApi: {
      listVisualWorkflowRuns: async () => [failedRun],
      getVisualWorkflowRun: async () => failedRun,
    } as never,
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText(/The access token has expired/, {}, { timeout: 10_000 }),
    ).toBeVisible();
  },
};

export const LeaveStepSettings: Story = {
  beforeEach: withWiringShown,
  name: "Leave a step's settings",
  parameters: {
    docs: {
      description: {
        story:
          "Back and the add button put a step's settings away and take the selection off the canvas, so a click on the same step opens its settings again.",
      },
    },
  },
  args: {
    initialName: edgeKindsDraft.name,
    initialNodes: edgeKindsDraft.nodes,
    initialEdges: edgeKindsDraft.edges,
    previewMode: true,
    playgroundMode: true,
  },
  play: async ({ canvas }) => {
    const requestNode = (
      await canvas.findByTestId("visual-workflow-port-url", {}, { timeout: 10_000 })
    ).closest(".react-flow__node");
    await expect(requestNode).not.toBeNull();
    const openSettings = async () => {
      await userEvent.click(within(requestNode as HTMLElement).getByText("HTTP Request"));
      await expect(await canvas.findByRole("tab", { name: "Configuration" })).toBeInTheDocument();
      await expect(requestNode).toHaveClass("selected");
    };
    const expectPicker = async () => {
      await expect(await canvas.findByText("What happens next?")).toBeInTheDocument();
      await waitFor(() => expect(requestNode).not.toHaveClass("selected"));
    };

    await openSettings();
    // The step is deleted from the same row that leads back to the picker.
    const back = await canvas.findByRole("button", { name: "Back" });
    await expect(
      within(back.parentElement as HTMLElement).getByRole("button", { name: "Delete step" }),
    ).toHaveClass("text-destructive");

    await userEvent.click(back);
    await expectPicker();

    await openSettings();
    await userEvent.click(
      within(requestNode as HTMLElement).getByRole("button", { name: "Add node" }),
    );
    await expectPicker();

    await openSettings();
  },
};

export const UnsavedChanges: Story = {
  beforeEach: withWiringShown,
  name: "Unsaved changes",
  parameters: {
    docs: {
      description: {
        story:
          "The editor reports whether its graph differs from the workflow as last saved. A change that is taken back, and a step that is only selected, leave nothing to save.",
      },
    },
  },
  args: {
    initialName: edgeKindsDraft.name,
    initialNodes: edgeKindsDraft.nodes,
    initialEdges: edgeKindsDraft.edges,
    savedDefinition: toVisualWorkflowV3Definition(edgeKindsDraft),
    onUnsavedChangesChange: fn(),
    previewMode: true,
    playgroundMode: true,
  },
  play: async ({ args, canvas }) => {
    const expectUnsaved = (unsaved: boolean) =>
      waitFor(() => expect(args.onUnsavedChangesChange).toHaveBeenLastCalledWith(unsaved));
    const name = await canvas.findByRole("textbox", { name: "Workflow name" });
    const requestNode = (
      await canvas.findByTestId("visual-workflow-port-url", {}, { timeout: 10_000 })
    ).closest(".react-flow__node");
    await expectUnsaved(false);

    await userEvent.type(name, "!");
    await expectUnsaved(true);
    await userEvent.type(name, "{Backspace}");
    await expectUnsaved(false);

    await userEvent.click(within(requestNode as HTMLElement).getByText("HTTP Request"));
    await expectUnsaved(false);
    await userEvent.click(await canvas.findByRole("combobox", { name: "Method" }));
    await userEvent.click(await within(document.body).findByRole("option", { name: "POST" }));
    await expectUnsaved(true);
  },
};

// The shadow that draws a step's band, as the browser writes it in a computed style.
function stepBandShadow(step: Element) {
  const band = step.querySelector('[data-slot="step-band"]');
  return band ? getComputedStyle(band).boxShadow : "";
}

// The colour of a step's band, as the browser writes it in a computed style. Read it before a
// waitFor, never inside one: the probe changes the page, which makes waitFor check again at once.
function stepBandColour(step: Element, token: "--destructive" | "--ring" | "fresh") {
  const source = token === "fresh" ? "var(--category-2)" : `var(${token})`;
  const probe = document.createElement("span");
  probe.style.color = `color-mix(in oklab, ${source} 50%, transparent)`;
  step.appendChild(probe);
  const colour = getComputedStyle(probe).color;
  probe.remove();
  return colour;
}

async function expectBand(step: Element, token: "--destructive" | "--ring" | "fresh") {
  const colour = stepBandColour(step, token);
  await waitFor(() => expect(stepBandShadow(step)).toContain(colour));
}

export const InvalidStep: Story = {
  name: "Invalid step",
  parameters: {
    docs: {
      description: {
        story:
          "A step with an empty required setting is marked on the canvas and gets a band in the destructive colour. The issue names the step and the setting, and its buttons select the step and bring it into view. Selected, the step shows the selection's band alone and keeps its mark. The band runs along the step's edge, under the handles.",
      },
    },
  },
  args: {
    initialName: invalidStepDraft.name,
    initialNodes: invalidStepDraft.nodes,
    initialEdges: invalidStepDraft.edges,
    previewMode: true,
    playgroundMode: true,
  },
  play: async ({ canvas }) => {
    const step = (await canvas.findByText("This step has a problem")).closest(
      '[data-slot="step"]',
    ) as HTMLElement;
    await expectBand(step, "--destructive");
    await expect(await canvas.findByText("Slack channel ID is required.")).toBeInTheDocument();
    // One broken step needs no arrows.
    await expect(canvas.queryByRole("button", { name: "Next issue" })).not.toBeInTheDocument();

    // Half of the band is inside the step's edge and half outside, so the handles sit on its
    // middle.
    const band = step.querySelector('[data-slot="step-band"]') as HTMLElement;
    await expect(getComputedStyle(band).top).toBe("1.5px");
    await expect(stepBandShadow(step)).toContain(" 0px 0px 0px 3px");

    await userEvent.click(
      await canvas.findByRole("button", { name: /Slack channel ID is required/ }),
    );

    await expectBand(step, "--ring");
    await expect(stepBandShadow(step)).not.toContain(stepBandColour(step, "--destructive"));
    await expect(await canvas.findByText("This step has a problem")).toBeInTheDocument();

    await expect(await canvas.findByLabelText("Slack channel ID")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  },
};

export const TypedDataPortsNarrow: Story = {
  beforeEach: withWiringShown,
  name: "Typed data ports — narrow viewport",
  globals: { viewport: { value: "mobile1", isRotated: false } },
  parameters: {
    docs: {
      description: {
        story:
          "Verifies typed input and output ports remain readable and usable at a narrow viewport.",
      },
    },
  },
  args: {
    initialName: edgeKindsDraft.name,
    initialNodes: edgeKindsDraft.nodes,
    initialEdges: edgeKindsDraft.edges,
    previewMode: true,
    playgroundMode: true,
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByLabelText("Data output: triggeredAt, string", {}, { timeout: 10_000 }),
    ).toBeInTheDocument();

    await expect(canvas.getByLabelText("Data input: url, string")).toBeInTheDocument();

    await expect(canvas.getByLabelText("Data output: items, array")).toBeInTheDocument();
  },
};

export const RetryAttemptWiring: Story = {
  name: "Retry Attempt body",
  args: {
    initialName: visualWorkflowRetryDraft.name,
    initialNodes: visualWorkflowRetryDraft.nodes,
    initialEdges: visualWorkflowRetryDraft.edges,
    previewMode: true,
    playgroundMode: true,
  },
  play: async ({ canvas }) => {
    const click = async (name: string | RegExp) => {
      const button = await canvas.findByRole("button", { name }, { timeout: 10_000 });
      button.click();
    };

    await click("Add node from Succeeded");
    await click(/Assign values into the workflow context/);
    await expect(
      await canvas.findByTestId(/visual-workflow-edge-retry-.+-succeeded$/),
    ).toBeInTheDocument();
    await expect(canvas.queryByTestId("visual-workflow-validation-issues")).not.toBeInTheDocument();
  },
};

export const WaitBranches: Story = {
  beforeEach: withWiringShown,
  name: "Wait duration and branches",
  parameters: {
    docs: {
      description: {
        story:
          "Shows a durable Wait node with Completed, Timed out, and Error execution branches, typed data ports, and duration configuration.",
      },
    },
  },
  args: {
    initialName: visualWorkflowWaitDraft.name,
    initialNodes: visualWorkflowWaitDraft.nodes,
    initialEdges: visualWorkflowWaitDraft.edges,
    previewMode: true,
    playgroundMode: true,
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByLabelText("Completed", {}, { timeout: 10_000 }),
    ).toBeInTheDocument();
    await expect(await canvas.findByLabelText("Timed out")).toBeInTheDocument();
    await expect(await canvas.findByLabelText("Error")).toBeInTheDocument();

    await expect(
      await canvas.findByLabelText("Data input: durationMs, number, optional"),
    ).toBeInTheDocument();
    await expect(
      await canvas.findByLabelText("Data input: timestamp, string, optional"),
    ).toBeInTheDocument();
    await expect(
      await canvas.findByLabelText("Data input: condition, unknown, optional"),
    ).toBeInTheDocument();

    await expect(await canvas.findByLabelText("Data output: status, string")).toBeInTheDocument();
    await expect(
      await canvas.findByLabelText("Data output: resumedAt, string, optional"),
    ).toBeInTheDocument();

    await expect(
      await canvas.findByTestId("visual-workflow-edge-wait-completed-completed"),
    ).toBeInTheDocument();
    await expect(
      await canvas.findByTestId("visual-workflow-edge-wait-timed-out-timed_out"),
    ).toBeInTheDocument();
    await expect(
      await canvas.findByTestId("visual-workflow-edge-wait-error-error"),
    ).toBeInTheDocument();

    await expect(canvas.queryByTestId("visual-workflow-validation-issues")).not.toBeInTheDocument();

    const waitNode = canvas
      .getByLabelText("Data input: durationMs, number, optional")
      .closest(".react-flow__node");

    await expect(waitNode).not.toBeNull();
    await userEvent.click(waitNode!);

    await expect(
      await canvas.findByRole("combobox", {
        name: "Wait mode",
      }),
    ).toBeInTheDocument();
    await expect(
      await canvas.findByRole("textbox", {
        name: "Duration (ms)",
      }),
    ).toHaveTextContent("60000");
  },
};

export const HumanApprovalBranches: Story = {
  beforeEach: withWiringShown,
  name: "Human approval configuration and decisions",
  parameters: {
    docs: {
      description: {
        story:
          "Shows the durable Human Approval node, its typed request and result ports, and every decision branch.",
      },
    },
  },
  args: {
    initialName: visualWorkflowHumanApprovalDraft.name,
    initialNodes: visualWorkflowHumanApprovalDraft.nodes,
    initialEdges: visualWorkflowHumanApprovalDraft.edges,
    previewMode: true,
    playgroundMode: true,
  },
  play: async ({ canvas }) => {
    for (const branch of ["Approved", "Rejected", "Changes requested", "Timed out"]) {
      await expect(
        await canvas.findByLabelText(branch, {}, { timeout: 10_000 }),
      ).toBeInTheDocument();
    }

    await expect(
      await canvas.findByLabelText("Data input: reviewerId, string"),
    ).toBeInTheDocument();
    await expect(await canvas.findByLabelText("Data input: prompt, string")).toBeInTheDocument();
    await expect(await canvas.findByLabelText("Data output: decision, string")).toBeInTheDocument();

    const approvalNode = canvas
      .getByLabelText("Data input: reviewerId, string")
      .closest(".react-flow__node");
    await expect(approvalNode).not.toBeNull();
    await userEvent.click(approvalNode!);

    await expect(
      await canvas.findByRole("combobox", { name: "Reviewer type" }),
    ).toBeInTheDocument();
    await expect(
      await canvas.findByRole("combobox", { name: "Reviewer or team ID" }),
    ).toHaveTextContent("localization-reviewers");
    await expect(canvas.queryByTestId("visual-workflow-validation-issues")).not.toBeInTheDocument();
  },
};

const humanApprovalNodesWithStatus = (status: "idle" | "running" | "succeeded" | "failed") =>
  visualWorkflowHumanApprovalDraft.nodes.map((node) =>
    node.id === "approval" ? { ...node, data: { ...node.data, runStatus: status } } : node,
  );

export const HumanApprovalRunning: Story = {
  name: "Human approval — running",
  args: {
    initialName: visualWorkflowHumanApprovalDraft.name,
    initialNodes: humanApprovalNodesWithStatus("running"),
    initialEdges: visualWorkflowHumanApprovalDraft.edges,
    previewMode: true,
  },
};

export const HumanApprovalSucceeded: Story = {
  name: "Human approval — succeeded",
  args: {
    initialName: visualWorkflowHumanApprovalDraft.name,
    initialNodes: humanApprovalNodesWithStatus("succeeded"),
    initialEdges: visualWorkflowHumanApprovalDraft.edges,
    previewMode: true,
  },
};

export const HumanApprovalFailedNarrow: Story = {
  name: "Human approval — failed, narrow viewport",
  globals: { viewport: { value: "mobile1", isRotated: false } },
  args: {
    initialName: visualWorkflowHumanApprovalDraft.name,
    initialNodes: humanApprovalNodesWithStatus("failed"),
    initialEdges: visualWorkflowHumanApprovalDraft.edges,
    previewMode: true,
    playgroundMode: true,
  },
};

export const HumanApprovalInvalid: Story = {
  name: "Human approval — invalid configuration",
  args: {
    initialName: "Invalid human approval",
    initialNodes: visualWorkflowHumanApprovalDraft.nodes.map((node) =>
      node.id === "approval"
        ? {
            ...node,
            data: {
              ...node.data,
              config: {
                kind: "flow.human_approval" as const,
                reviewerType: "user" as const,
                reviewerId: "",
                prompt: "",
              },
            },
          }
        : node,
    ),
    initialEdges: visualWorkflowHumanApprovalDraft.edges,
    previewMode: true,
    playgroundMode: true,
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByTestId("visual-workflow-validation-issues", {}, { timeout: 10_000 }),
    ).toBeInTheDocument();
  },
};

export const MergeBranches: Story = {
  beforeEach: withWiringShown,
  name: "Merge inputs and branches",
  parameters: {
    docs: {
      description: {
        story:
          "Shows stable named Merge inputs, optional aggregated values, and Completed, Timed out, and Error branches.",
      },
    },
  },
  args: {
    initialName: visualWorkflowMergeDraft.name,
    initialNodes: visualWorkflowMergeDraft.nodes,
    initialEdges: visualWorkflowMergeDraft.edges,
    previewMode: true,
    playgroundMode: true,
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByLabelText("Merge input: Email", {}, { timeout: 10_000 }),
    ).toBeInTheDocument();
    await expect(await canvas.findByLabelText("Merge input: Slack")).toBeInTheDocument();
    await expect(await canvas.findByLabelText("Completed")).toBeInTheDocument();
    await expect(await canvas.findByLabelText("Timed out")).toBeInTheDocument();
    await expect(await canvas.findByLabelText("Error")).toBeInTheDocument();
    await expect(
      await canvas.findByLabelText("Data input: value.email-input, unknown, optional"),
    ).toBeInTheDocument();
    await expect(
      await canvas.findByLabelText("Data input: value.slack-input, unknown, optional"),
    ).toBeInTheDocument();
    await expect(canvas.queryByTestId("visual-workflow-validation-issues")).not.toBeInTheDocument();

    const mergeNode = (await canvas.findByLabelText("Merge input: Email")).closest(
      ".react-flow__node",
    );
    await expect(mergeNode).not.toBeNull();
    await userEvent.click(mergeNode!);
    await expect(await canvas.findByRole("combobox", { name: "Merge mode" })).toBeInTheDocument();
    await expect(await canvas.findByRole("textbox", { name: "Input 1" })).toHaveValue("Email");
    await expect(await canvas.findByRole("textbox", { name: "Input 2" })).toHaveValue("Slack");
    await expect(
      await canvas.findByRole("textbox", { name: "Timeout (ms, optional)" }),
    ).toHaveValue("60000");
  },
};

export const SequenceOutputs: Story = {
  name: "Sequence ordered outputs",
  parameters: {
    docs: {
      description: {
        story:
          "Shows a Sequence node with stable, user-configurable execution outputs dispatched in order.",
      },
    },
  },
  args: {
    initialName: visualWorkflowSequenceDraft.name,
    initialNodes: visualWorkflowSequenceDraft.nodes,
    initialEdges: visualWorkflowSequenceDraft.edges,
    previewMode: true,
    playgroundMode: true,
  },
  play: async ({ canvas }) => {
    const prepareHandle = await canvas.findByLabelText(
      "Sequence output: Prepare",
      {},
      { timeout: 10_000 },
    );
    await expect(prepareHandle).toBeInTheDocument();
    await expect(canvas.getByLabelText("Sequence output: Notify")).toBeInTheDocument();
    await expect(canvas.getByLabelText("Sequence output: Audit")).toBeInTheDocument();
    await expect(canvas.queryByTestId("visual-workflow-validation-issues")).not.toBeInTheDocument();

    const sequenceNode = prepareHandle.closest(".react-flow__node");
    await expect(sequenceNode).not.toBeNull();
    await userEvent.click(sequenceNode!);

    await expect(await canvas.findByRole("textbox", { name: "Output 1" })).toHaveValue("Prepare");
    await expect(canvas.getByRole("textbox", { name: "Output 2" })).toHaveValue("Notify");
    await expect(canvas.getByRole("textbox", { name: "Output 3" })).toHaveValue("Audit");
    await expect(canvas.getByRole("button", { name: "Move output 2 up" })).toBeEnabled();
    await expect(canvas.getByRole("button", { name: "Add output" })).toBeEnabled();
  },
};

export const TerminalNodes: Story = {
  name: "Stop, Return, and Fail",
  parameters: {
    docs: {
      description: {
        story: "Shows explicit successful, returned-data, and controlled-failure workflow endings.",
      },
    },
  },
  args: {
    initialName: visualWorkflowTerminalNodesDraft.name,
    initialNodes: visualWorkflowTerminalNodesDraft.nodes,
    initialEdges: visualWorkflowTerminalNodesDraft.edges,
    previewMode: true,
    playgroundMode: true,
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findAllByText("Stop workflow", {}, { timeout: 10_000 }),
    ).not.toHaveLength(0);
    const returnTitle = (await canvas.findAllByText("Return outputs"))[0]!;
    await expect(returnTitle).toBeInTheDocument();
    await expect(await canvas.findAllByText("Fail workflow")).not.toHaveLength(0);

    const returnNode = returnTitle.closest(".react-flow__node");
    await expect(returnNode).not.toBeNull();
    await expect(returnNode!.querySelector('[aria-label="Execution input"]')).not.toBeNull();
    await expect(returnNode!.querySelector('[aria-label="Execution success"]')).toBeNull();
    await userEvent.click(returnNode!);

    await expect(await canvas.findByRole("textbox", { name: "Returned output 1" })).toHaveValue(
      "result",
    );
    await expect(
      await canvas.findByRole("combobox", { name: "Returned output 1 type" }),
    ).toBeInTheDocument();
    await expect(await canvas.findByRole("button", { name: "Add returned output" })).toBeEnabled();
  },
};

export const TryCatchNode: Story = {
  beforeEach: withWiringShown,
  name: "Try / Catch focused node",
  parameters: {
    docs: {
      description: {
        story:
          "Focused error-boundary example showing every execution handle and typed error output.",
      },
    },
  },
  args: {
    initialName: visualWorkflowTryCatchDraft.name,
    initialNodes: visualWorkflowTryCatchDraft.nodes,
    initialEdges: visualWorkflowTryCatchDraft.edges,
    previewMode: true,
    playgroundMode: true,
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByLabelText("Try", {}, { timeout: 10_000 })).toBeInTheDocument();
    await expect(await canvas.findByLabelText("Success")).toBeInTheDocument();
    await expect(await canvas.findByLabelText("Catch")).toBeInTheDocument();
    await expect(await canvas.findByLabelText("Finally")).toBeInTheDocument();
    await expect(
      await canvas.findByLabelText("Data output: errorCode, string, optional"),
    ).toBeInTheDocument();
    await expect(
      await canvas.findByLabelText("Data output: errorMessage, string, optional"),
    ).toBeInTheDocument();
    await expect(
      await canvas.findByLabelText("Data output: failedNodeId, string, optional"),
    ).toBeInTheDocument();
    await expect(
      await canvas.findByLabelText("Data output: attempt, object, optional"),
    ).toBeInTheDocument();

    // Execution handles keep to the step's top part, so none shares a spot with a data port.
    const firstDataPort = canvas
      .getByLabelText("Data output: errorCode, string, optional")
      .getBoundingClientRect();
    for (const label of ["Try", "Success", "Catch", "Finally"]) {
      await expect(
        (await canvas.findByLabelText(label)).getBoundingClientRect().bottom,
      ).toBeLessThan(firstDataPort.top);
    }
    await expect(canvas.queryByTestId("visual-workflow-validation-issues")).not.toBeInTheDocument();
  },
};

export const TryCatchEditorNarrow: Story = {
  name: "Try / Catch editor — narrow viewport",
  globals: { viewport: { value: "mobile1", isRotated: false } },
  args: {
    initialName: visualWorkflowTryCatchDraft.name,
    initialNodes: visualWorkflowTryCatchDraft.nodes.map((node) =>
      node.id === "boundary"
        ? { ...node, data: { ...node.data, runStatus: "handled_error" as const } }
        : node,
    ),
    initialEdges: visualWorkflowTryCatchDraft.edges,
    previewMode: true,
    playgroundMode: true,
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText("Handled error", {}, { timeout: 10_000 }),
    ).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Add node from Catch" })).toBeEnabled();
    await expect(canvas.getByRole("button", { name: "Add node from Finally" })).toBeEnabled();
  },
};

const callWorkflowNodesWithStatus = (status: "idle" | "running" | "succeeded" | "failed") =>
  visualWorkflowCallWorkflowDraft.nodes.map((node) =>
    node.id === "call" ? { ...node, data: { ...node.data, runStatus: status } } : node,
  );

export const CallWorkflowConfigured: Story = {
  beforeEach: withWiringShown,
  name: "Call Workflow — configured",
  args: {
    initialName: visualWorkflowCallWorkflowDraft.name,
    initialNodes: callWorkflowNodesWithStatus("idle"),
    initialEdges: visualWorkflowCallWorkflowDraft.edges,
    previewMode: true,
    playgroundMode: true,
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findAllByText("Call workflow", {}, { timeout: 10_000 }),
    ).not.toHaveLength(0);
    await expect(
      await canvas.findByLabelText("Data input: value.customerId, string"),
    ).toBeInTheDocument();
    await expect(
      await canvas.findByLabelText("Data output: value.result, object"),
    ).toBeInTheDocument();
    await expect(
      await canvas.findByLabelText("Data output: value.warnings, array, optional"),
    ).toBeInTheDocument();
  },
};

export const CallWorkflowInvalid: Story = {
  name: "Call Workflow — invalid",
  args: {
    ...CallWorkflowConfigured.args,
    initialNodes: visualWorkflowCallWorkflowDraft.nodes.map((node) =>
      node.id === "call" && node.data.config.kind === "flow.call_workflow"
        ? {
            ...node,
            data: {
              ...node.data,
              config: { ...node.data.config, workflowId: "", inputFields: [], outputFields: [] },
            },
          }
        : node,
    ),
    initialEdges: visualWorkflowCallWorkflowDraft.edges.filter(
      (edge) => edge.data?.kind !== "data",
    ),
  },
};

export const CallWorkflowRunning: Story = {
  name: "Call Workflow — running",
  args: { ...CallWorkflowConfigured.args, initialNodes: callWorkflowNodesWithStatus("running") },
};

export const CallWorkflowSucceeded: Story = {
  name: "Call Workflow — succeeded",
  args: { ...CallWorkflowConfigured.args, initialNodes: callWorkflowNodesWithStatus("succeeded") },
};

export const CallWorkflowFailedNarrow: Story = {
  name: "Call Workflow — failed, narrow",
  globals: { viewport: { value: "mobile1", isRotated: false } },
  args: { ...CallWorkflowConfigured.args, initialNodes: callWorkflowNodesWithStatus("failed") },
};

export const CreateAndMergeObjects: Story = {
  beforeEach: withWiringShown,
  name: "Create and Merge Objects — configured",
  args: {
    initialName: visualWorkflowObjectNodesDraft.name,
    initialNodes: visualWorkflowObjectNodesDraft.nodes,
    initialEdges: visualWorkflowObjectNodesDraft.edges,
    previewMode: true,
    playgroundMode: true,
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByLabelText("Data input: createdAt, string", {}, { timeout: 10_000 }),
    ).toBeInTheDocument();
    await expect(
      await canvas.findByLabelText("Data input: locale, string, optional"),
    ).toBeInTheDocument();
    await expect(
      await canvas.findByLabelText("Data input: Base context, object"),
    ).toBeInTheDocument();
    await expect(await canvas.findByLabelText("Data input: Overrides, object")).toBeInTheDocument();
    await waitFor(async () =>
      expect(await canvas.findAllByLabelText("Data output: value, object")).toHaveLength(3),
    );

    const createNode = canvas
      .getByLabelText("Data input: createdAt, string")
      .closest(".react-flow__node");
    await expect(createNode).not.toBeNull();
    await userEvent.click(createNode!);
    await expect(await canvas.findByRole("textbox", { name: "Object field 1 name" })).toHaveValue(
      "createdAt",
    );
    await expect(
      await canvas.findByRole("textbox", { name: "Object field 2 default" }),
    ).toHaveValue("en-AU");
    await userEvent.click(await canvas.findByRole("button", { name: "Add object field" }));
    await expect(await canvas.findByRole("textbox", { name: "Object field 3 name" })).toHaveValue(
      "field3",
    );
  },
};

export const CreateAndMergeObjectsNarrow: Story = {
  name: "Create and Merge Objects — narrow preview",
  globals: { viewport: { value: "mobile1", isRotated: false } },
  args: {
    ...CreateAndMergeObjects.args,
    initialNodes: visualWorkflowObjectNodesDraft.nodes.map((node) =>
      node.id === "merge"
        ? { ...node, data: { ...node.data, runStatus: "succeeded" as const } }
        : node,
    ),
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Succeeded", {}, { timeout: 10_000 })).toBeInTheDocument();
    await expect(canvas.getByText(/requiresReview/)).toBeInTheDocument();
  },
};

const selectPathNodes = [
  {
    id: "source",
    type: "logic.create_object" as const,
    position: { x: 120, y: 180 },
    data: {
      catalogType: "logic.create_object" as const,
      config: {
        kind: "logic.create_object" as const,
        fields: [
          {
            id: "customer",
            name: "customer",
            type: "object" as const,
            defaultValue: { orders: [{ locale: "en-AU" }] },
          },
        ],
      },
      runStatus: "succeeded" as const,
      lastOutput: { value: { customer: { orders: [{ locale: "en-AU" }] } } },
    },
  },
  {
    id: "select",
    type: "logic.select_path" as const,
    position: { x: 500, y: 180 },
    data: {
      catalogType: "logic.select_path" as const,
      config: {
        kind: "logic.select_path" as const,
        path: ["customer", "orders", 0, "locale"],
        outputType: "string" as const,
        missingBehavior: "default" as const,
        defaultValue: "en",
      },
      runStatus: "succeeded" as const,
      lastOutput: { value: "en-AU", found: true },
    },
  },
];

export const SelectPathConfigured: Story = {
  beforeEach: withWiringShown,
  name: "Get Field — configured",
  args: {
    initialName: "Select customer locale",
    initialNodes: selectPathNodes,
    initialEdges: [
      {
        id: "execute",
        source: "source",
        target: "select",
        sourceHandle: "success",
        targetHandle: "input",
        data: { kind: "execution" as const },
      },
      {
        id: "value",
        source: "source",
        target: "select",
        sourceHandle: "value",
        targetHandle: "value",
        data: { kind: "data" as const },
      },
    ],
    previewMode: true,
    playgroundMode: true,
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByLabelText("Data input: value, unknown", {}, { timeout: 10_000 }),
    ).toBeInTheDocument();
    await expect(
      await canvas.findByLabelText("Data input: path, array, optional"),
    ).toBeInTheDocument();
    await expect(await canvas.findByLabelText("Data output: value, string")).toBeInTheDocument();
    await expect(await canvas.findByLabelText("Data output: found, boolean")).toBeInTheDocument();
    const selectNode = canvas
      .getByLabelText("Data output: found, boolean")
      .closest(".react-flow__node");
    await userEvent.click(selectNode!);
    await expect(await canvas.findByRole("textbox", { name: "Path" })).toHaveTextContent(
      "customer.orders[0].locale",
    );
    await expect(await canvas.findByRole("textbox", { name: "Default value" })).toHaveValue("en");
  },
};

export const SelectPathNarrow: Story = {
  name: "Get Field — narrow",
  globals: { viewport: { value: "mobile1", isRotated: false } },
  args: { ...SelectPathConfigured.args },
  play: async ({ canvas }) => {
    await expect(await canvas.findAllByText("Succeeded", {}, { timeout: 10_000 })).not.toHaveLength(
      0,
    );
    await expect(await canvas.findAllByText(/en-AU/)).not.toHaveLength(0);
  },
};

const coalesceNodes = [
  {
    id: "trigger",
    type: "trigger.manual" as const,
    position: { x: 120, y: 180 },
    data: {
      catalogType: "trigger.manual" as const,
      config: { kind: "trigger.manual" as const },
      runStatus: "succeeded" as const,
      lastOutput: { triggeredAt: "2026-10-23T04:00:00.000Z" },
    },
  },
  {
    id: "coalesce",
    type: "logic.coalesce" as const,
    position: { x: 500, y: 180 },
    data: {
      catalogType: "logic.coalesce" as const,
      config: {
        kind: "logic.coalesce" as const,
        inputs: [
          { id: "requested", name: "Requested value", type: "string" as const },
          {
            id: "fallback",
            name: "Fallback value",
            type: "string" as const,
            defaultValue: "en",
          },
        ],
        treatNullAsMissing: true,
        treatEmptyStringAsMissing: true,
        treatEmptyArrayAsMissing: false,
        treatEmptyObjectAsMissing: false,
      },
      runStatus: "succeeded" as const,
      lastOutput: { value: "2026-10-23T04:00:00.000Z" },
    },
  },
];

export const CoalesceConfigured: Story = {
  beforeEach: withWiringShown,
  name: "Default Value — configured",
  args: {
    initialName: "Choose requested or default value",
    initialNodes: coalesceNodes,
    initialEdges: [
      {
        id: "execute",
        source: "trigger",
        target: "coalesce",
        sourceHandle: "success",
        targetHandle: "input",
        data: { kind: "execution" as const },
      },
      {
        id: "requested-value",
        source: "trigger",
        target: "coalesce",
        sourceHandle: "triggeredAt",
        targetHandle: "value.requested",
        data: { kind: "data" as const },
      },
    ],
    previewMode: true,
    playgroundMode: true,
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByLabelText(
        "Data input: Requested value, string, optional",
        {},
        { timeout: 10_000 },
      ),
    ).toBeInTheDocument();
    await expect(
      await canvas.findByLabelText("Data input: Fallback value, string, optional"),
    ).toBeInTheDocument();
    await expect(await canvas.findByLabelText("Data output: value, string")).toBeInTheDocument();
    const coalesceNode = canvas
      .getByLabelText("Data output: value, string")
      .closest(".react-flow__node");
    await userEvent.click(coalesceNode!);
    await expect(await canvas.findByRole("textbox", { name: "Value 1 name" })).toHaveValue(
      "Requested value",
    );
    await expect(await canvas.findByRole("textbox", { name: "Value 2 default" })).toHaveValue("en");
    await expect(await canvas.findByRole("checkbox", { name: "Null" })).toBeChecked();
    await expect(await canvas.findByRole("checkbox", { name: "Empty strings" })).toBeChecked();
    await userEvent.click(await canvas.findByRole("button", { name: "Add value" }));
    await expect(await canvas.findByRole("textbox", { name: "Value 3 name" })).toHaveValue(
      "Value 3",
    );
  },
};

export const CoalesceInvalid: Story = {
  name: "Default Value — invalid",
  args: {
    ...CoalesceConfigured.args,
    initialNodes: coalesceNodes.map((node) =>
      node.id === "coalesce" && node.data.config.kind === "logic.coalesce"
        ? {
            ...node,
            data: {
              ...node.data,
              config: {
                ...node.data.config,
                inputs: node.data.config.inputs.map((input) => ({
                  ...input,
                  name: "Duplicate value",
                })),
              },
            },
          }
        : node,
    ),
  },
};

export const CoalesceNarrow: Story = {
  name: "Default Value — narrow",
  globals: { viewport: { value: "mobile1", isRotated: false } },
  args: { ...CoalesceConfigured.args },
  play: async ({ canvas }) => {
    // The name shares its row with the badge only, so it stays readable on a phone.
    const name = canvas.getByRole("textbox", { name: "Workflow name" });
    await expect(name.offsetWidth).toBeGreaterThan(150);
    await expect(await canvas.findAllByText("Succeeded", {}, { timeout: 10_000 })).not.toHaveLength(
      0,
    );
    await expect((await canvas.findAllByText(/2026-10-23/)).length).toBeGreaterThan(0);
  },
};

const compareNodes = [
  {
    id: "trigger",
    type: "trigger.manual" as const,
    position: { x: 120, y: 180 },
    data: {
      catalogType: "trigger.manual" as const,
      config: { kind: "trigger.manual" as const },
      runStatus: "succeeded" as const,
      lastOutput: { triggeredAt: "2026-10-25T04:00:00.000Z" },
    },
  },
  {
    id: "compare",
    type: "logic.compare" as const,
    position: { x: 500, y: 180 },
    data: {
      catalogType: "logic.compare" as const,
      config: {
        kind: "logic.compare" as const,
        operator: "equal" as const,
        operands: [
          { id: "left", name: "Actual locale", type: "string" as const },
          { id: "right", name: "Expected locale", type: "string" as const },
        ],
        locale: "en-AU",
        sensitivity: "base" as const,
      },
      inputs: {
        "value.right": { kind: "literal" as const, value: "en-AU" },
      },
      runStatus: "succeeded" as const,
      lastOutput: { result: true },
    },
  },
];

export const CompareConfigured: Story = {
  beforeEach: withWiringShown,
  name: "Compare — configured",
  args: {
    initialName: "Compare requested locale",
    initialNodes: compareNodes,
    initialEdges: [
      {
        id: "execute",
        source: "trigger",
        target: "compare",
        sourceHandle: "success",
        targetHandle: "input",
        data: { kind: "execution" as const },
      },
      {
        id: "actual-locale",
        source: "trigger",
        target: "compare",
        sourceHandle: "triggeredAt",
        targetHandle: "value.left",
        data: { kind: "data" as const },
      },
    ],
    previewMode: true,
    playgroundMode: true,
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByLabelText("Data input: Actual locale, string", {}, { timeout: 10_000 }),
    ).toBeInTheDocument();
    await expect(canvas.getByLabelText("Data input: Expected locale, string")).toBeInTheDocument();
    const output = canvas.getByLabelText("Data output: result, boolean");
    await expect(output).toBeInTheDocument();
    await userEvent.click(output.closest(".react-flow__node")!);
    await expect(canvas.getByRole("combobox", { name: "Operator" })).toHaveTextContent("Equals");
    await expect(
      canvas.getByRole("checkbox", { name: "Use locale-aware string comparison" }),
    ).toBeChecked();
  },
};

export const CompareInvalid: Story = {
  name: "Compare — validation error",
  args: {
    ...CompareConfigured.args,
    initialNodes: compareNodes.map((node) =>
      node.id === "compare" && node.data.config.kind === "logic.compare"
        ? {
            ...node,
            data: {
              ...node.data,
              config: {
                ...node.data.config,
                operands: node.data.config.operands.map((operand, index) => ({
                  ...operand,
                  name: index === 0 ? "" : operand.name,
                })),
              },
            },
          }
        : node,
    ),
  },
};

export const CompareNarrow: Story = {
  name: "Compare — narrow",
  globals: { viewport: { value: "mobile1", isRotated: false } },
  args: { ...CompareConfigured.args },
  play: async ({ canvas }) => {
    await expect(await canvas.findAllByText("Succeeded", {}, { timeout: 10_000 })).not.toHaveLength(
      0,
    );
    await expect(await canvas.findAllByText(/true/)).not.toHaveLength(0);
  },
};

const arrayTransformNodes = [
  {
    id: "trigger",
    type: "trigger.manual" as const,
    position: { x: 80, y: 180 },
    data: {
      catalogType: "trigger.manual" as const,
      config: { kind: "trigger.manual" as const },
      outputFields: [{ path: "items", type: "array" as const }],
      runStatus: "succeeded" as const,
      lastOutput: { items: [1, 2, 3, 4] },
    },
  },
  {
    id: "transform",
    type: "logic.array_transform" as const,
    position: { x: 440, y: 180 },
    data: {
      catalogType: "logic.array_transform" as const,
      config: {
        kind: "logic.array_transform" as const,
        operation: "reduce" as const,
        collection: "{{nodes.trigger.items}}",
        itemType: "number" as const,
        resultType: "number" as const,
        initialValue: 0,
      },
      bodyNodeIds: ["body"],
      collect: {
        result: { kind: "reference" as const, nodeId: "body", path: ["value"] },
      },
      runStatus: "succeeded" as const,
      lastOutput: { count: 4, value: 10 },
    },
  },
  {
    id: "body",
    type: "logic.select_path" as const,
    position: { x: 800, y: 80 },
    data: {
      catalogType: "logic.select_path" as const,
      config: {
        kind: "logic.select_path" as const,
        path: ["value"],
        outputType: "unknown" as const,
        missingBehavior: "error" as const,
      },
      inputs: {
        value: { kind: "literal" as const, value: { value: 10 } },
      },
      runStatus: "succeeded" as const,
      lastOutput: { value: 10, found: true },
    },
  },
  {
    id: "after",
    type: "logic.set" as const,
    position: { x: 800, y: 340 },
    data: {
      catalogType: "logic.set" as const,
      config: { kind: "logic.set" as const, assignments: [] },
      runStatus: "idle" as const,
    },
  },
];

const arrayTransformEdges = [
  {
    id: "trigger-transform-execution",
    source: "trigger",
    target: "transform",
    sourceHandle: "success",
    targetHandle: "input",
    data: { kind: "execution" as const },
  },
  {
    id: "trigger-transform-data",
    source: "trigger",
    target: "transform",
    sourceHandle: "items",
    targetHandle: "collection",
    data: { kind: "data" as const },
  },
  {
    id: "transform-body",
    source: "transform",
    target: "body",
    sourceHandle: "each",
    targetHandle: "input",
    data: { kind: "execution" as const },
  },
  {
    id: "transform-after",
    source: "transform",
    target: "after",
    sourceHandle: "done",
    targetHandle: "input",
    data: { kind: "execution" as const },
  },
];

export const ArrayTransformConfigured: Story = {
  beforeEach: withWiringShown,
  name: "Array Transform — configured",
  args: {
    initialName: "Reduce ordered values",
    initialNodes: arrayTransformNodes,
    initialEdges: arrayTransformEdges,
    previewMode: true,
    playgroundMode: true,
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByLabelText("Data input: collection, array", {}, { timeout: 10_000 }),
    ).toBeInTheDocument();
    await expect(
      await canvas.findByLabelText("Data input: initialValue, number"),
    ).toBeInTheDocument();
    await expect(await canvas.findByLabelText("Data output: item, number")).toBeInTheDocument();
    await expect(await canvas.findByLabelText("Data output: index, number")).toBeInTheDocument();
    await expect(
      await canvas.findByLabelText("Data output: accumulator, number"),
    ).toBeInTheDocument();
    const output = (await canvas.findAllByLabelText("Data output: value, number"))[0]!;
    await userEvent.click(output.closest(".react-flow__node")!);
    await expect(await canvas.findByRole("combobox", { name: "Operation" })).toHaveTextContent(
      "reduce",
    );
    await expect(await canvas.findByRole("combobox", { name: "Item type" })).toHaveTextContent(
      "number",
    );
    await expect(await canvas.findByRole("combobox", { name: "Result type" })).toHaveTextContent(
      "number",
    );
    await expect(await canvas.findByRole("textbox", { name: "Initial value" })).toHaveTextContent(
      "0",
    );
  },
};

export const ArrayTransformValidationError: Story = {
  name: "Array Transform — validation error",
  args: {
    ...ArrayTransformConfigured.args,
    initialNodes: arrayTransformNodes.map((node) =>
      node.id === "transform" && node.data.config.kind === "logic.array_transform"
        ? {
            ...node,
            data: {
              ...node.data,
              config: { ...node.data.config, collection: "x".repeat(2_001) },
            },
          }
        : node,
    ),
  },
};

export const ArrayTransformFind: Story = {
  beforeEach: withWiringShown,
  name: "Array Transform — find",
  args: {
    ...ArrayTransformConfigured.args,
    initialName: "Find the first matching value",
    initialNodes: arrayTransformNodes.map((node) =>
      node.id === "transform" && node.data.config.kind === "logic.array_transform"
        ? {
            ...node,
            data: {
              ...node.data,
              config: {
                ...node.data.config,
                operation: "find" as const,
                initialValue: undefined,
              },
              lastOutput: { count: 4, found: true, value: 2 },
            },
          }
        : node.id === "body"
          ? {
              ...node,
              data: { ...node.data, lastOutput: { value: true, found: true } },
            }
          : node,
    ),
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findAllByLabelText("Data output: found, boolean", {}, { timeout: 10_000 }),
    ).not.toHaveLength(0);
    await expect(
      await canvas.findByLabelText("Data output: value, number, optional"),
    ).toBeInTheDocument();
    await expect(
      canvas.queryByLabelText("Data input: initialValue, number"),
    ).not.toBeInTheDocument();
  },
};

export const ArrayTransformNarrow: Story = {
  name: "Array Transform — narrow",
  globals: { viewport: { value: "mobile1", isRotated: false } },
  args: { ...ArrayTransformConfigured.args },
  play: async ({ canvas }) => {
    await expect(await canvas.findAllByText("Succeeded", {}, { timeout: 10_000 })).not.toHaveLength(
      0,
    );
    await expect(await canvas.findAllByText(/10/)).not.toHaveLength(0);
  },
};

const jsonOperationNodes = [
  {
    id: "trigger-json",
    type: "trigger.manual" as const,
    position: { x: 80, y: 180 },
    data: {
      catalogType: "trigger.manual" as const,
      config: { kind: "trigger.manual" as const },
      outputFields: [{ path: "payload", type: "string" as const }],
      runStatus: "succeeded" as const,
      lastOutput: { payload: '{"name":"Ada","locales":["en","de"]}' },
    },
  },
  {
    id: "parse-json",
    type: "logic.json_parse" as const,
    position: { x: 420, y: 180 },
    data: {
      catalogType: "logic.json_parse" as const,
      config: { kind: "logic.json_parse" as const, text: "{}" },
      runStatus: "succeeded" as const,
      lastOutput: { value: { name: "Ada", locales: ["en", "de"] } },
    },
  },
  {
    id: "validate-json",
    type: "logic.schema_validate" as const,
    position: { x: 780, y: 70 },
    data: {
      catalogType: "logic.schema_validate" as const,
      config: {
        kind: "logic.schema_validate" as const,
        value: null,
        schema: {
          type: "object",
          required: ["name"],
          properties: { name: { type: "string" } },
        },
      },
      runStatus: "succeeded" as const,
      lastOutput: {
        value: { name: "Ada", locales: ["en", "de"] },
        valid: true,
        errors: [],
      },
    },
  },
  {
    id: "stringify-json",
    type: "logic.json_stringify" as const,
    position: { x: 780, y: 340 },
    data: {
      catalogType: "logic.json_stringify" as const,
      config: { kind: "logic.json_stringify" as const, value: null },
      runStatus: "succeeded" as const,
      lastOutput: { text: '{"name":"Ada","locales":["en","de"]}' },
    },
  },
];

const jsonOperationEdges = [
  {
    id: "trigger-parse-execution",
    source: "trigger-json",
    target: "parse-json",
    sourceHandle: "success",
    targetHandle: "input",
    data: { kind: "execution" as const },
  },
  {
    id: "trigger-parse-text",
    source: "trigger-json",
    target: "parse-json",
    sourceHandle: "payload",
    targetHandle: "text",
    data: { kind: "data" as const },
  },
  {
    id: "parse-validate-execution",
    source: "parse-json",
    target: "validate-json",
    sourceHandle: "success",
    targetHandle: "input",
    data: { kind: "execution" as const },
  },
  {
    id: "parse-validate-value",
    source: "parse-json",
    target: "validate-json",
    sourceHandle: "value",
    targetHandle: "value",
    data: { kind: "data" as const },
  },
  {
    id: "validate-stringify-execution",
    source: "validate-json",
    target: "stringify-json",
    sourceHandle: "success",
    targetHandle: "input",
    data: { kind: "execution" as const },
  },
  {
    id: "validate-stringify-value",
    source: "validate-json",
    target: "stringify-json",
    sourceHandle: "value",
    targetHandle: "value",
    data: { kind: "data" as const },
  },
];

export const JsonOperationsConfigured: Story = {
  beforeEach: withWiringShown,
  name: "JSON Operations — configured and connected",
  args: {
    initialName: "Parse and validate a JSON payload",
    initialNodes: jsonOperationNodes,
    initialEdges: jsonOperationEdges,
    previewMode: true,
    playgroundMode: true,
  },
  play: async ({ canvas }) => {
    const parseInput = await canvas.findByLabelText(
      "Data input: text, string",
      {},
      { timeout: 10_000 },
    );
    await expect(parseInput).toBeInTheDocument();
    await waitFor(async () =>
      expect(await canvas.findAllByLabelText("Data input: value, unknown")).toHaveLength(2),
    );
    await expect(await canvas.findByLabelText("Data input: schema, object")).toBeInTheDocument();
    await expect(
      await canvas.findByLabelText("Data output: text, string, optional"),
    ).toBeInTheDocument();
    await expect(await canvas.findByLabelText("Data output: valid, boolean")).toBeInTheDocument();
    await expect(
      await canvas.findByLabelText("Data output: errors, array, optional"),
    ).toBeInTheDocument();

    await userEvent.click(parseInput.closest(".react-flow__node")!);
    await expect(await canvas.findByText(/connect a string output/i)).toBeInTheDocument();

    const schemaPort = await canvas.findByLabelText("Data input: schema, object");
    await userEvent.click(schemaPort.closest(".react-flow__node")!);
    await expect(await canvas.findByRole("textbox", { name: "Schema" })).toHaveTextContent(
      /"type": "object"/,
    );
    await expect(
      await canvas.findByText(/remote references are not supported/i),
    ).toBeInTheDocument();
  },
};

export const JsonOperationsInvalid: Story = {
  beforeEach: withWiringShown,
  name: "JSON Operations — invalid JSON preview",
  args: {
    ...JsonOperationsConfigured.args,
    initialName: "Handle an invalid JSON payload",
    initialNodes: jsonOperationNodes.map((node) =>
      node.id === "parse-json" && node.data.config.kind === "logic.json_parse"
        ? {
            ...node,
            data: {
              ...node.data,
              config: { ...node.data.config, text: '{"name":' },
              lastOutput: {
                error: {
                  code: "invalid_json_syntax",
                  message: "JSON text is not valid.",
                  path: "$",
                },
              },
            },
          }
        : node,
    ),
    initialEdges: jsonOperationEdges.filter((edge) => edge.id !== "trigger-parse-text"),
  },
  play: async ({ canvas }) => {
    const parseInput = await canvas.findByLabelText(
      "Data input: text, string",
      {},
      { timeout: 10_000 },
    );
    await userEvent.click(parseInput.closest(".react-flow__node")!);
    await expect(await canvas.findAllByText(/invalid_json_syntax/)).not.toHaveLength(0);
    await expect(await canvas.findAllByText(/JSON text is not valid/)).not.toHaveLength(0);
  },
};

export const JsonOperationsNarrow: Story = {
  name: "JSON Operations — narrow",
  globals: { viewport: { value: "mobile1", isRotated: false } },
  args: { ...JsonOperationsConfigured.args },
  play: async ({ canvas }) => {
    await waitFor(async () =>
      expect(await canvas.findAllByText("Succeeded", {}, { timeout: 10_000 })).toHaveLength(4),
    );
    await expect(canvas.getAllByText(/Ada/).length).toBeGreaterThan(0);
  },
};

const fileOperationNodes = [
  {
    id: "trigger-file",
    type: "trigger.manual" as const,
    position: { x: 60, y: 220 },
    data: {
      catalogType: "trigger.manual" as const,
      config: { kind: "trigger.manual" as const },
      outputFields: [{ path: "fileId", type: "string" as const }],
      runStatus: "succeeded" as const,
      lastOutput: { fileId: "file_source_messages" },
    },
  },
  {
    id: "read-file",
    type: "action.file_read" as const,
    position: { x: 390, y: 220 },
    data: {
      catalogType: "action.file_read" as const,
      config: {
        kind: "action.file_read" as const,
        fileId: "file_source_messages",
        encoding: "utf-8" as const,
      },
      runStatus: "succeeded" as const,
      lastOutput: {
        fileId: "file_source_messages",
        content: '{"hello":"Hello","@hello":{"description":"Greeting"}}',
        filename: "messages.json",
        contentType: "application/json",
        byteSize: 58,
        sha256: "source-sha256",
        encoding: "utf-8",
        locale: "en-AU",
      },
    },
  },
  {
    id: "convert-file",
    type: "action.file_convert" as const,
    position: { x: 750, y: 90 },
    data: {
      catalogType: "action.file_convert" as const,
      config: {
        kind: "action.file_convert" as const,
        fileId: "file_source_messages",
        targetFormat: "yaml" as const,
        filename: "messages.yaml",
        locale: "en-AU",
      },
      runStatus: "succeeded" as const,
      lastOutput: {
        fileId: "file_derived_yaml",
        filename: "messages.yaml",
        contentType: "application/yaml",
        byteSize: 55,
        sha256: "derived-sha256",
        encoding: "utf-8",
        locale: "en-AU",
        sourceFileId: "file_source_messages",
        sourceFormat: "json",
        targetFormat: "yaml",
      },
    },
  },
  {
    id: "write-file",
    type: "action.file_write" as const,
    position: { x: 750, y: 410 },
    data: {
      catalogType: "action.file_write" as const,
      config: {
        kind: "action.file_write" as const,
        content: '{"hello":"Hello"}',
        filename: "messages-copy.json",
        contentType: "application/json",
        encoding: "utf-8" as const,
        locale: "en-AU",
        sourceFileId: "file_source_messages",
      },
      runStatus: "succeeded" as const,
      lastOutput: {
        fileId: "file_written_copy",
        filename: "messages-copy.json",
        contentType: "application/json",
        byteSize: 17,
        sha256: "written-sha256",
        encoding: "utf-8",
        locale: "en-AU",
        sourceFileId: "file_source_messages",
      },
    },
  },
];

const fileOperationEdges = [
  {
    id: "trigger-read-execution",
    source: "trigger-file",
    target: "read-file",
    sourceHandle: "success",
    targetHandle: "input",
    data: { kind: "execution" as const },
  },
  {
    id: "trigger-read-file-id",
    source: "trigger-file",
    target: "read-file",
    sourceHandle: "fileId",
    targetHandle: "fileId",
    data: { kind: "data" as const },
  },
  {
    id: "read-convert-execution",
    source: "read-file",
    target: "convert-file",
    sourceHandle: "success",
    targetHandle: "input",
    data: { kind: "execution" as const },
  },
  {
    id: "read-convert-file-id",
    source: "read-file",
    target: "convert-file",
    sourceHandle: "fileId",
    targetHandle: "fileId",
    data: { kind: "data" as const },
  },
  {
    id: "convert-write-execution",
    source: "convert-file",
    target: "write-file",
    sourceHandle: "success",
    targetHandle: "input",
    data: { kind: "execution" as const },
  },
  {
    id: "read-write-content",
    source: "read-file",
    target: "write-file",
    sourceHandle: "content",
    targetHandle: "content",
    data: { kind: "data" as const },
  },
  {
    id: "convert-write-source",
    source: "convert-file",
    target: "write-file",
    sourceHandle: "fileId",
    targetHandle: "sourceFileId",
    data: { kind: "data" as const },
  },
];

export const FileOperationsConfigured: Story = {
  beforeEach: withWiringShown,
  name: "File Operations — configured and connected",
  parameters: {
    docs: {
      description: {
        story:
          "Reads a stored JSON file, creates a YAML derivative, and writes a second derived file using typed stored-file ports.",
      },
    },
  },
  args: {
    initialName: "Read, convert, and write localisation files",
    initialNodes: fileOperationNodes,
    initialEdges: fileOperationEdges,
    previewMode: true,
    playgroundMode: true,
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByLabelText(
        "Data output: content, string, optional",
        {},
        { timeout: 10_000 },
      ),
    ).toBeInTheDocument();
    await waitFor(async () =>
      expect(await canvas.findAllByLabelText("Data output: fileId, string, optional")).toHaveLength(
        3,
      ),
    );
    await waitFor(async () => expect(await canvas.findAllByLabelText("Error")).toHaveLength(3));

    const convertInput = (await canvas.findAllByLabelText("Data input: fileId, string"))[1]!;
    await userEvent.click(convertInput.closest(".react-flow__node")!);
    await expect(await canvas.findByRole("combobox", { name: "Target format" })).toHaveTextContent(
      "YAML",
    );
    await expect(await canvas.findByRole("textbox", { name: "Filename" })).toHaveTextContent(
      "messages.yaml",
    );
    await expect(await canvas.findByRole("textbox", { name: "Locale" })).toHaveTextContent("en-AU");
  },
};

export const FileOperationsValidationError: Story = {
  beforeEach: withWiringShown,
  name: "File Operations — validation error",
  args: {
    ...FileOperationsConfigured.args,
    initialNodes: fileOperationNodes.map((node) =>
      node.id === "read-file" && node.data.config.kind === "action.file_read"
        ? {
            ...node,
            data: {
              ...node.data,
              config: { ...node.data.config, fileId: "" },
              runStatus: "failed" as const,
              lastOutput: undefined,
              lastError: {
                code: "invalid_file_reference",
                message: "Select a valid stored file.",
              },
            },
          }
        : node,
    ),
    initialEdges: fileOperationEdges.filter((edge) => edge.id !== "trigger-read-file-id"),
  },
  play: async ({ canvas }) => {
    const readInput = (
      await canvas.findAllByLabelText("Data input: fileId, string", {}, { timeout: 10_000 })
    )[0]!;
    await userEvent.click(readInput.closest(".react-flow__node")!);
    await expect(canvas.getByRole("textbox", { name: "Source file ID" })).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    await expect(canvas.getByText(/invalid_file_reference/)).toBeInTheDocument();
  },
};

export const FileOperationsNarrow: Story = {
  name: "File Operations — narrow",
  globals: { viewport: { value: "mobile1", isRotated: false } },
  args: { ...FileOperationsConfigured.args },
  play: async ({ canvas }) => {
    await waitFor(async () =>
      expect(await canvas.findAllByText("Succeeded", {}, { timeout: 10_000 })).toHaveLength(4),
    );
    await expect(canvas.getAllByText(/messages\.yaml/).length).toBeGreaterThan(0);
  },
};

const templateNameInputId = "11111111-1111-4111-8111-111111111111";
const templateCountInputId = "22222222-2222-4222-8222-222222222222";
const concatenateInputId = "33333333-3333-4333-8333-333333333333";

const textOperationNodes = [
  {
    id: "trigger-text",
    type: "trigger.manual" as const,
    position: { x: 60, y: 220 },
    data: {
      catalogType: "trigger.manual" as const,
      config: { kind: "trigger.manual" as const },
      outputFields: [
        { path: "customerName", type: "string" as const },
        { path: "itemCount", type: "number" as const },
      ],
      runStatus: "succeeded" as const,
      lastOutput: { customerName: "Ada", itemCount: 3 },
    },
  },
  {
    id: "text-template",
    type: "logic.text_template" as const,
    position: { x: 390, y: 160 },
    data: {
      catalogType: "logic.text_template" as const,
      config: {
        kind: "logic.text_template" as const,
        template: "Hello, {{name}}. You have {{count}} items.",
        placeholders: [
          {
            id: templateNameInputId,
            name: "name",
            type: "string" as const,
            missingBehavior: "required" as const,
          },
          {
            id: templateCountInputId,
            name: "count",
            type: "number" as const,
            missingBehavior: "fallback" as const,
            fallback: "no",
          },
        ],
      },
      runStatus: "succeeded" as const,
      lastOutput: { text: "Hello, Ada. You have 3 items." },
    },
  },
  {
    id: "concatenate-text",
    type: "logic.concatenate" as const,
    position: { x: 750, y: 220 },
    data: {
      catalogType: "logic.concatenate" as const,
      config: {
        kind: "logic.concatenate" as const,
        separator: " ",
        segments: [
          {
            id: "44444444-4444-4444-8444-444444444444",
            kind: "literal" as const,
            value: "Preview:",
          },
          {
            id: concatenateInputId,
            kind: "input" as const,
            name: "renderedText",
            type: "string" as const,
            missingBehavior: "required" as const,
          },
        ],
      },
      runStatus: "succeeded" as const,
      lastOutput: { text: "Preview: Hello, Ada. You have 3 items." },
    },
  },
];

const textOperationEdges = [
  {
    id: "trigger-template-execution",
    source: "trigger-text",
    target: "text-template",
    sourceHandle: "success",
    targetHandle: "input",
    data: { kind: "execution" as const },
  },
  {
    id: "trigger-template-name",
    source: "trigger-text",
    target: "text-template",
    sourceHandle: "customerName",
    targetHandle: `value.${templateNameInputId}`,
    label: "customerName → name",
    data: { kind: "data" as const },
  },
  {
    id: "trigger-template-count",
    source: "trigger-text",
    target: "text-template",
    sourceHandle: "itemCount",
    targetHandle: `value.${templateCountInputId}`,
    label: "itemCount → count",
    data: { kind: "data" as const },
  },
  {
    id: "template-concatenate-execution",
    source: "text-template",
    target: "concatenate-text",
    sourceHandle: "success",
    targetHandle: "input",
    data: { kind: "execution" as const },
  },
  {
    id: "template-concatenate-text",
    source: "text-template",
    target: "concatenate-text",
    sourceHandle: "text",
    targetHandle: `value.${concatenateInputId}`,
    label: "text → renderedText",
    data: { kind: "data" as const },
  },
];

export const TextOperationsConfigured: Story = {
  beforeEach: withWiringShown,
  name: "Text Operations — configured and connected",
  parameters: {
    docs: {
      description: {
        story:
          "Builds bounded plain text from named typed placeholders, then joins the rendered output with a literal segment.",
      },
    },
  },
  args: {
    initialName: "Build a customer notification",
    initialNodes: textOperationNodes,
    initialEdges: textOperationEdges,
    initialTestSetup: {
      data: {
        "trigger-text": { customerName: "Ada", itemCount: 3 },
      },
      realNodeIds: [],
      failures: {},
    },
    previewMode: true,
    playgroundMode: true,
  },
  play: async ({ canvas }) => {
    const nameInput = await canvas.findByLabelText(
      "Data input: name, string",
      {},
      { timeout: 10_000 },
    );
    await expect(nameInput).toBeInTheDocument();
    await expect(canvas.getByLabelText("Data input: count, number, optional")).toBeInTheDocument();
    await expect(canvas.getByLabelText("Data input: renderedText, string")).toBeInTheDocument();
    await expect(canvas.getAllByLabelText("Data output: text, string")).toHaveLength(2);
    await expect(canvas.getByText(/Preview: Hello, Ada/)).toBeInTheDocument();

    await userEvent.click(nameInput.closest(".react-flow__node")!);
    await expect(canvas.getByRole("textbox", { name: "Template" })).toHaveTextContent(
      "Hello, {{name}}. You have {{count}} items.",
    );
    await expect(canvas.getByRole("textbox", { name: "Placeholder 1 name" })).toHaveValue("name");
  },
};

export const TextOperationsValidationError: Story = {
  beforeEach: withWiringShown,
  name: "Text Operations — validation error",
  args: {
    ...TextOperationsConfigured.args,
    initialName: "Fix an unknown text placeholder",
    initialNodes: textOperationNodes.map((node) =>
      node.id === "text-template" && node.data.config.kind === "logic.text_template"
        ? {
            ...node,
            data: {
              ...node.data,
              config: { ...node.data.config, template: "Hello, {{missing}}!" },
              runStatus: "idle" as const,
              lastOutput: undefined,
            },
          }
        : node,
    ),
  },
  play: async ({ canvas }) => {
    const nameInput = await canvas.findByLabelText(
      "Data input: name, string",
      {},
      { timeout: 10_000 },
    );
    await userEvent.click(nameInput.closest(".react-flow__node")!);
    await expect(
      await canvas.findByRole("button", { name: /Template is not valid/ }),
    ).toBeInTheDocument();
  },
};

export const TextOperationsNarrow: Story = {
  name: "Text Operations — narrow",
  globals: { viewport: { value: "mobile1", isRotated: false } },
  args: { ...TextOperationsConfigured.args },
  play: async ({ canvas }) => {
    await waitFor(async () =>
      expect(await canvas.findAllByText("Succeeded", {}, { timeout: 10_000 })).toHaveLength(3),
    );
    await expect(canvas.getByText(/Preview: Hello, Ada/)).toBeInTheDocument();
  },
};

const createTranslationJobNodes = [
  {
    id: "trigger-create-job",
    type: "trigger.manual" as const,
    position: { x: 80, y: 220 },
    data: {
      catalogType: "trigger.manual" as const,
      config: { kind: "trigger.manual" as const },
      outputFields: [
        { path: "projectId", type: "string" as const },
        { path: "sourceText", type: "string" as const },
        { path: "targetLocales", type: "array" as const },
      ],
      runStatus: "succeeded" as const,
      lastOutput: {
        projectId: "project_demo",
        sourceText: "Welcome to Hyperlocalise",
        targetLocales: ["fr-FR", "de-DE"],
      },
    },
  },
  {
    id: "create-translation-job",
    type: "action.create_translation_job" as const,
    position: { x: 460, y: 180 },
    data: {
      catalogType: "action.create_translation_job" as const,
      config: {
        kind: "action.create_translation_job" as const,
        sourceKind: "string" as const,
        projectId: "project_demo",
        sourceText: "Welcome to Hyperlocalise",
        sourceFileId: "",
        sourceLocale: "en-AU",
        targetLocales: "fr-FR, de-DE",
        instructions: "Keep the product name unchanged.",
        contextOverrides: '{"domain":"product"}',
        onError: "branch" as const,
      },
      runStatus: "succeeded" as const,
      lastOutput: {
        jobId: "job_story_translation",
        status: "queued",
        targetLocales: ["fr-FR", "de-DE"],
        createdAt: "2026-11-25T10:00:00.000Z",
      },
    },
  },
];

const createTranslationJobEdges = [
  {
    id: "trigger-create-job-execution",
    source: "trigger-create-job",
    target: "create-translation-job",
    sourceHandle: "success",
    targetHandle: "input",
    data: { kind: "execution" as const },
  },
  ...[
    ["projectId", "projectId"],
    ["sourceText", "sourceText"],
    ["targetLocales", "targetLocales"],
  ].map(([sourceHandle, targetHandle]) => ({
    id: `trigger-create-job-${targetHandle}`,
    source: "trigger-create-job",
    target: "create-translation-job",
    sourceHandle,
    targetHandle,
    data: { kind: "data" as const },
  })),
];

export const CreateTranslationJobConfigured: Story = {
  beforeEach: withWiringShown,
  name: "Create Translation Job — configured and connected",
  parameters: {
    docs: {
      description: {
        story:
          "Creates a durable translation job from connected typed values and previews its inspectable output.",
      },
    },
  },
  args: {
    initialName: "Create a product translation job",
    initialNodes: createTranslationJobNodes,
    initialEdges: createTranslationJobEdges,
    previewMode: true,
    playgroundMode: true,
  },
  play: async ({ canvas }) => {
    const sourceInput = await canvas.findByLabelText(
      "Data input: sourceText, string, optional",
      {},
      { timeout: 10_000 },
    );
    await expect(sourceInput).toBeInTheDocument();
    await expect(await canvas.findByLabelText("Data output: jobId, string")).toBeInTheDocument();
    await expect(
      await canvas.findByLabelText("Data output: createdAt, string"),
    ).toBeInTheDocument();
    await userEvent.click(sourceInput.closest(".react-flow__node")!);
    await expect(await canvas.findByRole("combobox", { name: "Source type" })).toHaveTextContent(
      "Text",
    );
    await expect(await canvas.findByRole("textbox", { name: "Source locale" })).toHaveTextContent(
      "en-AU",
    );
    await expect(await canvas.findByRole("textbox", { name: "Instructions" })).toHaveTextContent(
      "Keep the product name unchanged.",
    );
  },
};

function createTranslationJobState(
  runStatus: "idle" | "running" | "succeeded" | "failed",
  lastOutput?: Record<string, unknown>,
  lastError?: { code: string; message: string },
) {
  return createTranslationJobNodes.map((node) =>
    node.id === "create-translation-job"
      ? { ...node, data: { ...node.data, runStatus, lastOutput, lastError } }
      : node,
  );
}

export const CreateTranslationJobValidationError: Story = {
  name: "Create Translation Job — validation error",
  args: {
    ...CreateTranslationJobConfigured.args,
    initialNodes: createTranslationJobNodes.map((node) =>
      node.id === "create-translation-job" &&
      node.data.config.kind === "action.create_translation_job"
        ? {
            ...node,
            data: {
              ...node.data,
              config: { ...node.data.config, sourceText: "" },
              runStatus: "idle" as const,
              lastOutput: undefined,
            },
          }
        : node,
    ),
    initialEdges: createTranslationJobEdges.filter(
      (edge) => edge.id !== "trigger-create-job-sourceText",
    ),
  },
  play: async ({ canvas }) => {
    const node = (
      await canvas.findAllByText("Create translation job", {}, { timeout: 10_000 })
    )[0]!;
    await userEvent.click(node.closest(".react-flow__node")!);
    await expect(await canvas.findByRole("textbox", { name: "Source text" })).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  },
};

export const CreateTranslationJobRunning: Story = {
  name: "Create Translation Job — running",
  args: {
    ...CreateTranslationJobConfigured.args,
    initialNodes: createTranslationJobState("running"),
  },
};

export const CreateTranslationJobSucceeded: Story = {
  name: "Create Translation Job — succeeded",
  args: { ...CreateTranslationJobConfigured.args },
};

export const CreateTranslationJobFailed: Story = {
  name: "Create Translation Job — failed",
  args: {
    ...CreateTranslationJobConfigured.args,
    initialNodes: createTranslationJobState("failed", undefined, {
      code: "translation_job_create_failed",
      message: "Unable to create translation job.",
    }),
  },
};

export const CreateTranslationJobPermissionError: Story = {
  name: "Create Translation Job — permission error",
  args: {
    ...CreateTranslationJobConfigured.args,
    initialNodes: createTranslationJobState("failed", undefined, {
      code: "project_not_found",
      message: "Choose a project in this organization.",
    }),
  },
};

export const CreateTranslationJobEmpty: Story = {
  name: "Create Translation Job — empty",
  args: {
    ...CreateTranslationJobConfigured.args,
    initialNodes: createTranslationJobState("idle"),
  },
};

export const CreateTranslationJobNarrow: Story = {
  name: "Create Translation Job — narrow",
  globals: { viewport: { value: "mobile1", isRotated: false } },
  args: { ...CreateTranslationJobConfigured.args },
  play: async ({ canvas }) => {
    await waitFor(async () =>
      expect(await canvas.findAllByText("Succeeded", {}, { timeout: 10_000 })).toHaveLength(2),
    );
    await expect(canvas.getByText(/job_story_translation/)).toBeInTheDocument();
  },
};

const translationQaNodes: VisualWorkflowRfNode[] = [
  {
    id: "trigger-translation-qa",
    type: "trigger.manual" as const,
    position: { x: 80, y: 220 },
    data: {
      catalogType: "trigger.manual" as const,
      config: { kind: "trigger.manual" as const },
      outputFields: [
        { path: "projectId", type: "string" as const },
        { path: "source", type: "string" as const },
        { path: "translation", type: "string" as const },
        { path: "sourceLocale", type: "string" as const },
        { path: "targetLocale", type: "string" as const },
      ],
      runStatus: "succeeded" as const,
      lastOutput: {
        projectId: "project_demo",
        source: "Welcome, {name}!",
        translation: "Bienvenue, {name} !",
        sourceLocale: "en-AU",
        targetLocale: "fr-FR",
      },
    },
  },
  {
    id: "translation-qa",
    type: "action.run_qa" as const,
    position: { x: 500, y: 170 },
    data: {
      catalogType: "action.run_qa" as const,
      config: {
        kind: "action.run_qa" as const,
        mode: "inline" as const,
        projectId: "project_demo",
        source: "Welcome, {name}!",
        translation: "Bienvenue, {name} !",
        sourceLocale: "en-AU",
        targetLocale: "fr-FR",
        projectPolicies: { maxLength: 80 },
        glossaryReferences: [
          { sourceTerm: "Welcome", targetTerm: "Bienvenue", targetLocale: "fr-FR" },
        ],
        translationMemoryReferences: [],
        selectedChecks: ["placeholder_mismatch", "glossary_violation"],
        onError: "branch" as const,
      },
      runStatus: "succeeded" as const,
      lastOutput: {
        runId: "inline_story_translation_qa",
        passed: true,
        errorCount: 0,
        warningCount: 0,
        findingCount: 0,
        targetLocales: ["fr-FR"],
        findings: [],
        suggestedCorrections: [],
        deterministicFindingCount: 0,
        modelFindingCount: 0,
        findingsTruncated: false,
      },
    },
  },
];

const translationQaEdges: VisualWorkflowRfEdge[] = [
  {
    id: "trigger-translation-qa-execution",
    source: "trigger-translation-qa",
    target: "translation-qa",
    sourceHandle: "success",
    targetHandle: "input",
    data: { kind: "execution" as const },
  },
  ...["projectId", "source", "translation", "sourceLocale", "targetLocale"].map((port) => ({
    id: `trigger-translation-qa-${port}`,
    source: "trigger-translation-qa",
    target: "translation-qa",
    sourceHandle: port,
    targetHandle: port,
    data: { kind: "data" as const },
  })),
];

export const TranslationQaConfigured: Story = {
  beforeEach: withWiringShown,
  name: "Translation QA — configured and connected",
  parameters: {
    docs: {
      description: {
        story:
          "Evaluates a connected source and translation pair with typed ports, selected checks, and a bounded inspectable output.",
      },
    },
  },
  args: {
    initialName: "Check a product translation",
    initialNodes: translationQaNodes,
    initialEdges: translationQaEdges,
    previewMode: true,
    playgroundMode: true,
  },
  play: async ({ canvas }) => {
    const sourceInput = await canvas.findByLabelText(
      "Data input: source, string, optional",
      {},
      { timeout: 10_000 },
    );
    await expect(sourceInput).toBeInTheDocument();
    await expect(await canvas.findByLabelText("Data output: passed, boolean")).toBeInTheDocument();
    await expect(
      await canvas.findByLabelText("Data output: findings, array, optional"),
    ).toBeInTheDocument();
    await userEvent.click(sourceInput.closest(".react-flow__node")!);
    await expect(await canvas.findByRole("combobox", { name: "QA input" })).toHaveTextContent(
      "Source and translation",
    );
    // The locale comes from the trigger, so the setting names its source and has no box.
    await expect(canvas.queryByRole("textbox", { name: "Source locale" })).not.toBeInTheDocument();
    await expect(
      await canvas.findByRole("checkbox", { name: "placeholder mismatch" }),
    ).toBeChecked();
  },
};

function translationQaState(
  runStatus: "idle" | "running" | "succeeded" | "failed",
  lastOutput?: Record<string, unknown>,
  lastError?: { code: string; message: string },
) {
  return translationQaNodes.map((node) =>
    node.id === "translation-qa"
      ? { ...node, data: { ...node.data, runStatus, lastOutput, lastError } }
      : node,
  );
}

export const TranslationQaValidationError: Story = {
  name: "Translation QA — validation error",
  args: {
    ...TranslationQaConfigured.args,
    initialNodes: translationQaNodes.map((node) =>
      node.id === "translation-qa" && node.data.config.kind === "action.run_qa"
        ? {
            ...node,
            data: {
              ...node.data,
              config: { ...node.data.config, translation: "" },
              runStatus: "idle" as const,
              lastOutput: undefined,
            },
          }
        : node,
    ),
    initialEdges: translationQaEdges.filter(
      (edge) => edge.id !== "trigger-translation-qa-translation",
    ),
  },
  play: async ({ canvas }) => {
    const node = (await canvas.findAllByText("Run QA checks", {}, { timeout: 10_000 }))[0]!;
    await userEvent.click(node.closest(".react-flow__node")!);
    await expect(await canvas.findByRole("textbox", { name: "Translation" })).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  },
};

export const TranslationQaRunning: Story = {
  name: "Translation QA — running",
  args: { ...TranslationQaConfigured.args, initialNodes: translationQaState("running") },
};

export const TranslationQaSucceeded: Story = {
  name: "Translation QA — succeeded",
  args: { ...TranslationQaConfigured.args },
};

export const TranslationQaFailed: Story = {
  name: "Translation QA — failed",
  args: {
    ...TranslationQaConfigured.args,
    initialNodes: translationQaState("failed", undefined, {
      code: "qa_model_unavailable",
      message: "The model-assisted QA checks did not finish.",
    }),
  },
};

export const TranslationQaPermissionError: Story = {
  name: "Translation QA — permission error",
  args: {
    ...TranslationQaConfigured.args,
    initialNodes: translationQaState("failed", undefined, {
      code: "project_not_found",
      message: "Choose a project in this organization.",
    }),
  },
};

export const TranslationQaEmpty: Story = {
  name: "Translation QA — empty",
  args: { ...TranslationQaConfigured.args, initialNodes: translationQaState("idle") },
};

export const TranslationQaNarrow: Story = {
  name: "Translation QA — narrow",
  globals: { viewport: { value: "mobile1", isRotated: false } },
  args: { ...TranslationQaConfigured.args },
  play: async ({ canvas }) => {
    await waitFor(async () =>
      expect(await canvas.findAllByText("Succeeded", {}, { timeout: 10_000 })).toHaveLength(2),
    );
    await expect(canvas.getByText(/inline_story_translation_qa/)).toBeInTheDocument();
  },
};

const createPullRequestNodes: VisualWorkflowRfNode[] = [
  {
    id: "trigger-create-pr",
    type: "trigger.manual",
    position: { x: 80, y: 210 },
    data: {
      catalogType: "trigger.manual",
      config: { kind: "trigger.manual" },
      outputFields: [
        { path: "repositoryId", type: "string" },
        { path: "repositoryFullName", type: "string" },
        { path: "headRef", type: "string" },
        { path: "changeReference", type: "string" },
        { path: "reviewers", type: "array" },
      ],
      runStatus: "succeeded",
      lastOutput: {
        repositoryId: "repo_123",
        repositoryFullName: "hyperlocalise/product",
        headRef: "hyperlocalise/update-checkout-copy",
        changeReference: "5f42db1",
        reviewers: ["octocat", "hubot"],
      },
    },
  },
  {
    id: "create-pull-request",
    type: "action.create_pull_request",
    position: { x: 500, y: 150 },
    data: {
      catalogType: "action.create_pull_request",
      config: {
        kind: "action.create_pull_request",
        provider: "github",
        connectionId: "installation_123",
        repositoryId: "repo_123",
        repositoryFullName: "hyperlocalise/product",
        headRef: "hyperlocalise/update-checkout-copy",
        baseRef: "main",
        changeReference: "5f42db1",
        title: "Update checkout translations",
        description: "Prepared localisation changes for checkout.",
        draft: true,
        reviewers: "octocat, hubot",
        labels: "localisation, automation",
        onError: "branch",
      },
      runStatus: "succeeded",
      lastOutput: {
        provider: "github",
        pullRequestId: "PR_kwDOStory42",
        number: 42,
        url: "https://github.com/hyperlocalise/product/pull/42",
        state: "open",
        draft: true,
        headRef: "hyperlocalise/update-checkout-copy",
        headRevision: "5f42db1",
        baseRef: "main",
        baseRevision: "7796aa0",
        repositoryId: "repo_123",
        createdAt: "2026-12-17T00:00:00.000Z",
        updatedAt: "2026-12-17T00:00:00.000Z",
        existing: false,
      },
    },
  },
];

const createPullRequestEdges: VisualWorkflowRfEdge[] = [
  {
    id: "trigger-create-pr-execution",
    source: "trigger-create-pr",
    target: "create-pull-request",
    sourceHandle: "success",
    targetHandle: "input",
    data: { kind: "execution" },
  },
  ...["repositoryId", "repositoryFullName", "headRef", "changeReference", "reviewers"].map(
    (handle) => ({
      id: `trigger-create-pr-${handle}`,
      source: "trigger-create-pr",
      target: "create-pull-request",
      sourceHandle: handle,
      targetHandle: handle,
      data: { kind: "data" as const },
    }),
  ),
];

export const CreatePullRequestConfigured: Story = {
  beforeEach: withWiringShown,
  name: "Create Pull Request — configured and connected",
  parameters: {
    docs: {
      description: {
        story:
          "Creates a draft pull request from prepared repository changes, with typed inputs and redacted output metadata.",
      },
    },
  },
  args: {
    initialName: "Open a localisation pull request",
    initialNodes: createPullRequestNodes,
    initialEdges: createPullRequestEdges,
    previewMode: true,
    playgroundMode: true,
  },
  play: async ({ canvas }) => {
    const repositoryInput = await canvas.findByLabelText(
      "Data input: repositoryFullName, string",
      {},
      { timeout: 10_000 },
    );
    await expect(repositoryInput).toBeInTheDocument();
    await expect(await canvas.findByLabelText("Data output: url, string")).toBeInTheDocument();
    await expect(
      await canvas.findByLabelText("Data output: existing, boolean"),
    ).toBeInTheDocument();
    await userEvent.click(repositoryInput.closest(".react-flow__node")!);
    await expect(await canvas.findByRole("combobox", { name: "Provider" })).toHaveTextContent(
      "GitHub",
    );
    // The repository comes from the trigger, so the setting names its source and has no box.
    await expect(canvas.queryByRole("textbox", { name: "Repository" })).not.toBeInTheDocument();
    await expect(
      await canvas.findByText(/repositoryFullName/, { selector: '[data-slot="bound-source"] *' }),
    ).toBeInTheDocument();
    await expect(await canvas.findByRole("checkbox", { name: "Create as draft" })).toBeChecked();
  },
};

function createPullRequestState(
  runStatus: "idle" | "running" | "succeeded" | "failed" | "blocked" | "needs_attention",
  lastOutput?: Record<string, unknown>,
  lastError?: { code: string; message: string },
): VisualWorkflowRfNode[] {
  return createPullRequestNodes.map((node) =>
    node.id === "create-pull-request"
      ? { ...node, data: { ...node.data, runStatus, lastOutput, lastError } }
      : node,
  );
}

export const CreatePullRequestUnconfigured: Story = {
  name: "Create Pull Request — unconfigured",
  args: {
    ...CreatePullRequestConfigured.args,
    initialNodes: createPullRequestNodes.map((node) =>
      node.id === "create-pull-request" && node.data.config.kind === "action.create_pull_request"
        ? {
            ...node,
            data: {
              ...node.data,
              config: {
                ...node.data.config,
                connectionId: "",
                repositoryId: "",
                repositoryFullName: "",
                headRef: "",
                changeReference: "",
                title: "",
              },
              runStatus: "idle" as const,
              lastOutput: undefined,
            },
          }
        : node,
    ),
    initialEdges: [createPullRequestEdges[0]!],
  },
};

export const CreatePullRequestDisconnected: Story = {
  name: "Create Pull Request — disconnected",
  args: {
    ...CreatePullRequestConfigured.args,
    initialNodes: createPullRequestState("blocked", undefined, {
      code: "pull_request_provider_unavailable",
      message: "Reconnect the repository provider before running this step.",
    }),
  },
};

export const CreatePullRequestRunning: Story = {
  name: "Create Pull Request — running",
  args: { ...CreatePullRequestConfigured.args, initialNodes: createPullRequestState("running") },
};

export const CreatePullRequestSucceeded: Story = {
  name: "Create Pull Request — succeeded",
  args: { ...CreatePullRequestConfigured.args },
};

export const CreatePullRequestFailed: Story = {
  name: "Create Pull Request — failed",
  args: {
    ...CreatePullRequestConfigured.args,
    initialNodes: createPullRequestState("failed", undefined, {
      code: "pull_request_rejected",
      message: "The provider rejected the pull request.",
    }),
  },
};

export const CreatePullRequestPermissionError: Story = {
  name: "Create Pull Request — permission error",
  args: {
    ...CreatePullRequestConfigured.args,
    initialNodes: createPullRequestState("failed", undefined, {
      code: "pull_request_permission_denied",
      message: "The connection cannot create pull requests in this repository.",
    }),
  },
};

export const CreatePullRequestNeedsAttention: Story = {
  name: "Create Pull Request — needs attention",
  args: {
    ...CreatePullRequestConfigured.args,
    initialNodes: createPullRequestState("needs_attention", undefined, {
      code: "pull_request_needs_attention",
      message: "Check the repository before retrying because the write outcome is unknown.",
    }),
  },
};

export const CreatePullRequestEmpty: Story = {
  name: "Create Pull Request — empty",
  args: { ...CreatePullRequestConfigured.args, initialNodes: createPullRequestState("idle") },
};

export const CreatePullRequestNarrow: Story = {
  name: "Create Pull Request — narrow",
  globals: { viewport: { value: "mobile1", isRotated: false } },
  args: { ...CreatePullRequestConfigured.args },
  play: async ({ canvas }) => {
    await waitFor(async () =>
      expect(await canvas.findAllByText("Succeeded", {}, { timeout: 10_000 })).toHaveLength(2),
    );
    await expect(
      canvas.getByText(/github.com\/hyperlocalise\/product\/pull\/42/),
    ).toBeInTheDocument();
  },
};

const updateJobNodes: VisualWorkflowRfNode[] = [
  {
    id: "trigger-update-job",
    type: "trigger.manual" as const,
    position: { x: 80, y: 220 },
    data: {
      catalogType: "trigger.manual" as const,
      config: { kind: "trigger.manual" as const },
      outputFields: [
        { path: "jobId", type: "string" as const },
        { path: "version", type: "number" as const },
        { path: "status", type: "string" as const },
      ],
      runStatus: "succeeded" as const,
      lastOutput: { jobId: "job_story_update", version: 7, status: "queued" },
    },
  },
  {
    id: "update-job",
    type: "action.update_job" as const,
    position: { x: 500, y: 150 },
    data: {
      catalogType: "action.update_job" as const,
      config: {
        kind: "action.update_job" as const,
        jobId: "job_story_update",
        expectedVersion: 7,
        expectedStatus: "queued" as const,
        transition: "running" as const,
        assigneeWorkosUserId: "",
        title: "Translate product launch",
        dueAt: "",
        outputs: { accepted: true },
        auditNote: "Started after source validation passed.",
        onError: "branch" as const,
      },
      runStatus: "succeeded" as const,
      lastOutput: {
        jobId: "job_story_update",
        status: "running",
        version: 8,
        changedFields: ["status", "title", "outputs", "auditNote"],
        updatedAt: "2026-12-22T10:00:00.000Z",
        assigned: false,
        renamed: true,
        dueAt: null,
      },
    },
  },
];

const updateJobEdges: VisualWorkflowRfEdge[] = [
  {
    id: "trigger-update-job-execution",
    source: "trigger-update-job",
    target: "update-job",
    sourceHandle: "success",
    targetHandle: "input",
    data: { kind: "execution" as const },
  },
  ...[
    ["jobId", "jobId"],
    ["version", "expectedVersion"],
    ["status", "expectedStatus"],
  ].map(([sourceHandle, targetHandle]) => ({
    id: `trigger-update-job-${targetHandle}`,
    source: "trigger-update-job",
    target: "update-job",
    sourceHandle,
    targetHandle,
    data: { kind: "data" as const },
  })),
];

export const UpdateJobConfigured: Story = {
  name: "Update Job — configured and connected",
  parameters: {
    docs: {
      description: {
        story:
          "Applies a guarded job transition with typed version/status inputs and inspectable versioned output.",
      },
    },
  },
  args: {
    initialName: "Start a validated translation job",
    initialNodes: updateJobNodes,
    initialEdges: updateJobEdges,
    previewMode: true,
    playgroundMode: true,
  },
  play: async ({ canvas }) => {
    // A step lists its data ports once it is selected.
    const connectedVersion = await canvas.findByLabelText(
      "Data input: expectedVersion, number",
      {},
      { timeout: 10_000 },
    );
    const step = connectedVersion.closest<HTMLElement>(".react-flow__node")!;
    await userEvent.click(step);
    await expect(
      await within(step).findByLabelText("Data input: expectedVersion, number, optional"),
    ).toBeInTheDocument();
    await expect(within(step).getByLabelText("Data output: version, number")).toBeInTheDocument();
    await expect(
      within(step).getByLabelText("Data output: changedFields, array"),
    ).toBeInTheDocument();
    await expect(
      canvas.getByRole("combobox", { name: "Expected current status" }),
    ).toHaveTextContent("Queued");
    await expect(canvas.getByRole("combobox", { name: "Transition to" })).toHaveTextContent(
      "Running",
    );
    await expect(canvas.getByRole("textbox", { name: "Audit note (optional)" })).toHaveTextContent(
      "Started after source validation passed.",
    );
  },
};

function updateJobState(
  runStatus: "idle" | "running" | "succeeded" | "failed" | "needs_attention",
  lastOutput?: Record<string, unknown>,
  lastError?: { code: string; message: string },
) {
  return updateJobNodes.map((node) =>
    node.id === "update-job"
      ? { ...node, data: { ...node.data, runStatus, lastOutput, lastError } }
      : node,
  );
}

export const UpdateJobValidationError: Story = {
  name: "Update Job — validation error",
  args: {
    ...UpdateJobConfigured.args,
    initialNodes: updateJobNodes.map((node) =>
      node.id === "update-job" && node.data.config.kind === "action.update_job"
        ? {
            ...node,
            data: {
              ...node.data,
              config: { ...node.data.config, jobId: "" },
              runStatus: "idle" as const,
              lastOutput: undefined,
            },
          }
        : node,
    ),
    initialEdges: updateJobEdges.filter((edge) => edge.id !== "trigger-update-job-jobId"),
  },
  play: async ({ canvas }) => {
    const labels = await canvas.findAllByText("Update job", {}, { timeout: 10_000 });
    const node = labels.map((label) => label.closest(".react-flow__node")).find(Boolean);
    await userEvent.click(node!);
    await expect(canvas.getByRole("textbox", { name: "Job ID" })).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  },
};

export const UpdateJobRunning: Story = {
  name: "Update Job — running",
  args: { ...UpdateJobConfigured.args, initialNodes: updateJobState("running") },
};

export const UpdateJobSucceeded: Story = {
  name: "Update Job — succeeded",
  args: { ...UpdateJobConfigured.args },
};

export const UpdateJobFailed: Story = {
  name: "Update Job — failed",
  args: {
    ...UpdateJobConfigured.args,
    initialNodes: updateJobState("failed", undefined, {
      code: "invalid_transition",
      message: "Job cannot transition from succeeded to running.",
    }),
  },
};

export const UpdateJobVersionConflict: Story = {
  name: "Update Job — version conflict",
  args: {
    ...UpdateJobConfigured.args,
    initialNodes: updateJobState("needs_attention", undefined, {
      code: "version_conflict",
      message: "Job version is 8; expected 7.",
    }),
  },
};

export const UpdateJobPermissionError: Story = {
  name: "Update Job — permission error",
  args: {
    ...UpdateJobConfigured.args,
    initialNodes: updateJobState("failed", undefined, {
      code: "permission_denied",
      message: "You do not have permission to update this job.",
    }),
  },
};

export const UpdateJobEmpty: Story = {
  name: "Update Job — empty",
  args: { ...UpdateJobConfigured.args, initialNodes: updateJobState("idle") },
};

export const UpdateJobNarrow: Story = {
  name: "Update Job — narrow",
  parameters: { viewport: { defaultViewport: "mobile1" } },
  args: { ...UpdateJobConfigured.args },
  play: async ({ canvas }) => {
    await expect(await canvas.findAllByText("Succeeded", {}, { timeout: 10_000 })).toHaveLength(2);
    await expect(canvas.getAllByText(/job_story_update/)).toHaveLength(2);
  },
};
