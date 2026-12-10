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

import {
  contentEditorIntelligenceFixture,
  createContentEditorWorkspaceState,
  mockValidateFormat,
} from "@/components/content-editor/shared/content-editor.fixture";

import { ContentEditorWorkspaceContainer } from "./content-editor-workspace-container";

/*
 * Docking: dragging a panel onto every compass target (the five over a panel area and the
 * four at the editor's edges), left to right and right to left, and moving one with the
 * keyboard. The vitest addon runs these play functions in Chromium through Playwright.
 *
 * With no popout open, mouse drags are pointer drags, so these dispatch the pointerdown,
 * pointermove and pointerup events a browser sends (as the mouse, pointer 1).
 */

type Direction = "ltr" | "rtl";
type Rect = {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
};
type Drag = { tab: HTMLElement };

const QA = "QA checks";
const COMMENTS = "Comments";
const TOLERANCE_PX = 3;

const meta = {
  title: "CAT/Workspace/Docking",
  component: ContentEditorWorkspaceContainer,
  parameters: { layout: "fullscreen" },
  globals: { viewport: { value: "desktop", isRotated: false } },
  args: {
    initialViewMode: "side-by-side",
    dockingWorkspaceEnabled: true,
    initialState: createContentEditorWorkspaceState({
      segmentIntelligence: { "seg-02": contentEditorIntelligenceFixture },
    }),
    navigation: {
      onSelectSegment: fn(),
      onPreviousSegment: fn(),
      onNextSegment: fn(),
      onReviewInSequence: fn(),
    },
    editing: { onTargetChange: fn(), onUseAiSuggestion: fn(), onSetMaxLength: fn() },
    review: { onApprove: fn(), onAskQuestion: fn() },
    services: { validateFormat: mockValidateFormat },
  },
  beforeEach: () => {
    // Each story starts from the default layout, and before the first-drag hint was seen.
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith("content-editor-layout:") || key.startsWith("content-editor-tip:")) {
        localStorage.removeItem(key);
      }
    }
  },
} satisfies Meta<typeof ContentEditorWorkspaceContainer>;

export default meta;
type Story = StoryObj<typeof meta>;

function rectOf(element: Element): Rect {
  const { left, top, right, bottom, width, height } = element.getBoundingClientRect();
  return { left, top, right, bottom, width, height };
}

function middle(rect: Rect) {
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

function workspaceOf(root: HTMLElement) {
  const workspace = root.querySelector<HTMLElement>("#content-editor-workspace");
  if (!workspace) throw new Error("The docking workspace isn't on screen");
  return workspace;
}

function tabsetElement(workspace: HTMLElement, id: string) {
  const tabset = workspace.querySelector<HTMLElement>(`[data-tabset-id="${id}"]`);
  if (!tabset) throw new Error(`No panel area ${id}`);
  return tabset;
}

function tabsetOf(tab: HTMLElement) {
  const tabset = tab.closest<HTMLElement>("[data-tabset-id]");
  if (!tabset) throw new Error("Tab outside a panel area");
  return tabset;
}

function panelsOf(tabset: HTMLElement) {
  const panels = tabset.querySelector<HTMLElement>("[data-tab-panels]");
  if (!panels) throw new Error("Panel area without content");
  return panels;
}

function compass(root: HTMLElement) {
  return root.querySelector<HTMLElement>("[data-content-editor-compass]");
}

function captionText(root: HTMLElement) {
  return root.querySelector("[data-compass-caption]")?.textContent ?? "";
}

function pointerEvent(type: string, x: number, y: number, buttons: number) {
  return new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    composed: true,
    pointerId: 1,
    pointerType: "mouse",
    isPrimary: true,
    button: 0,
    buttons,
    clientX: x,
    clientY: y,
  });
}

function elementAt(x: number, y: number) {
  const element = document.elementFromPoint(x, y);
  if (!element) throw new Error(`Nothing at ${x},${y}`);
  return element;
}

function isDragging(root: HTMLElement) {
  return !!root.querySelector("[data-tab-dragging]");
}

/** Presses a tab and moves the pointer the 6px it takes to start dragging it. */
async function startDrag(root: HTMLElement, tab: HTMLElement): Promise<Drag> {
  const { x, y } = middle(rectOf(tab));
  tab.dispatchEvent(pointerEvent("pointerdown", x, y, 1));
  // A move shorter than 6px is still a click.
  elementAt(x, y).dispatchEvent(pointerEvent("pointermove", x + 5, y, 1));
  await expect(isDragging(root)).toBe(false);
  elementAt(x, y).dispatchEvent(pointerEvent("pointermove", x + 6, y, 1));
  await waitFor(async () => await expect(isDragging(root)).toBe(true));
  return { tab };
}

function dragOver(_drag: Drag, x: number, y: number) {
  elementAt(x, y).dispatchEvent(pointerEvent("pointermove", x, y, 1));
}

function drop(_drag: Drag, x: number, y: number) {
  elementAt(x, y).dispatchEvent(pointerEvent("pointerup", x, y, 0));
}

function cancelWithEscape() {
  document.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Escape",
      code: "Escape",
      bubbles: true,
      cancelable: true,
    }),
  );
}

/** Hovers a compass target, checks the caption and the highlight, then drops on it. */
async function dropOnTarget(root: HTMLElement, drag: Drag, target: string, caption: string) {
  let pad: HTMLElement | null = null;
  await waitFor(async () => {
    pad = root.querySelector<HTMLElement>(`[data-compass-target="${target}"]`);
    await expect(pad, `compass target ${target}`).not.toBeNull();
  });
  const { x, y } = middle(rectOf(pad!));
  dragOver(drag, x, y);
  await waitFor(async () => {
    await expect(
      root.querySelector(`[data-compass-target="${target}"]`)?.hasAttribute("data-active"),
    ).toBe(true);
    await expect(captionText(root)).toContain(caption);
  });
  drop(drag, x, y);
  await waitFor(async () => await expect(compass(root)).toBeNull());
}

async function resetLayout(root: HTMLElement) {
  const canvas = within(root);
  await userEvent.click(canvas.getByRole("button", { name: "Layout options" }));
  await userEvent.click(
    await within(document.body).findByRole("menuitem", { name: "Reset layout" }),
  );
  await waitFor(
    async () =>
      await expect(tabsetOf(canvas.getByRole("tab", { name: QA })).dataset.tabsetId).toBe("right"),
  );
}

async function expectNear(actual: number, expected: number, what: string) {
  await expect(
    Math.abs(actual - expected),
    `${what}: ${actual} vs ${expected}`,
  ).toBeLessThanOrEqual(TOLERANCE_PX);
}

/** Drags QA onto one of the centre's four side targets and checks where it lands. */
async function dropBesideGrid(
  root: HTMLElement,
  region: "top" | "bottom" | "left" | "right",
  caption: string,
) {
  const canvas = within(root);
  const workspace = workspaceOf(root);
  await resetLayout(root);
  const drag = await startDrag(root, canvas.getByRole("tab", { name: QA }));
  const { x, y } = middle(rectOf(panelsOf(tabsetElement(workspace, "center"))));
  dragOver(drag, x, y);
  await dropOnTarget(root, drag, region, caption);

  await waitFor(async () => {
    const qa = rectOf(tabsetOf(canvas.getByRole("tab", { name: QA })));
    const grid = rectOf(tabsetElement(workspace, "center"));
    if (region === "bottom")
      await expect(qa.top).toBeGreaterThanOrEqual(grid.bottom - TOLERANCE_PX);
    if (region === "top") await expect(qa.bottom).toBeLessThanOrEqual(grid.top + TOLERANCE_PX);
    if (region === "left") await expect(qa.right).toBeLessThanOrEqual(grid.left + TOLERANCE_PX);
    if (region === "right") await expect(qa.left).toBeGreaterThanOrEqual(grid.right - TOLERANCE_PX);
  });
}

/**
 * Drags QA to an edge of the editor. Where the sidebar's rail lines that edge, there's no
 * edge target: dropping on the rail's icons adds the panel to the rail, as the caption says.
 */
async function dropAtEdge(
  root: HTMLElement,
  edge: "top" | "bottom" | "left" | "right",
  railEdge: "left" | "right",
) {
  const canvas = within(root);
  const workspace = workspaceOf(root);
  await resetLayout(root);
  const drag = await startDrag(root, canvas.getByRole("tab", { name: QA }));
  const layout = rectOf(workspace.querySelector("[data-workspace-layout]") ?? workspace);
  dragOver(
    drag,
    ...(Object.values(middle(rectOf(panelsOf(tabsetElement(workspace, "center"))))) as [
      number,
      number,
    ]),
  );

  if (edge === railEdge) {
    await waitFor(
      async () =>
        await expect(root.querySelector("[data-compass-target='edge-top']")).not.toBeNull(),
    );
    await expect(root.querySelector(`[data-compass-target="edge-${edge}"]`)).toBeNull();
    // The rail's icons line that edge of the editor.
    const railIcons = tabsetElement(workspace, "right").querySelector("[data-tab-list]");
    if (!railIcons) throw new Error("The sidebar has no rail");
    const rail = rectOf(railIcons);
    if (edge === "left") await expectNear(rail.left, layout.left, "rail on the left edge");
    else await expectNear(rail.right, layout.right, "rail on the right edge");
    const { x, y } = middle(rail);
    dragOver(drag, x, y);
    await waitFor(async () => await expect(captionText(root)).toContain(`Into the ${edge} rail`));
    drop(drag, x, y);
    await waitFor(async () => await expect(compass(root)).toBeNull());
    await expect(tabsetOf(canvas.getByRole("tab", { name: QA })).dataset.tabsetId).toBe("right");
    return;
  }

  await dropOnTarget(root, drag, `edge-${edge}`, `Along the ${edge} of the editor`);
  await waitFor(async () => {
    const qa = rectOf(tabsetOf(canvas.getByRole("tab", { name: QA })));
    if (edge === "left") await expectNear(qa.left, layout.left, "left edge");
    if (edge === "right") await expectNear(qa.right, layout.right, "right edge");
    if (edge === "top") await expectNear(qa.top, layout.top, "top edge");
    if (edge === "bottom") await expectNear(qa.bottom, layout.bottom, "bottom edge");
    if (edge === "left" || edge === "right")
      await expectNear(qa.height, layout.height, "full height");
    else await expectNear(qa.width, layout.width, "full width");
  });
}

async function playDrops(root: HTMLElement, direction: Direction) {
  const canvas = within(root);
  await waitFor(
    async () => await expect(canvas.getByRole("region", { name: "Editor panels" })).toBeVisible(),
  );
  const workspace = workspaceOf(root);
  await expect(getComputedStyle(workspace).direction).toBe(direction);

  // The first drag explains itself; Esc cancels it and leaves the layout as it was.
  const first = await startDrag(root, canvas.getByRole("tab", { name: QA }));
  const grid = middle(rectOf(panelsOf(tabsetElement(workspace, "center"))));
  dragOver(first, grid.x, grid.y);
  await waitFor(
    async () =>
      await expect(captionText(root)).toContain(
        "Drop on a target to place the panel. Esc cancels.",
      ),
  );
  cancelWithEscape();
  drop(first, grid.x, grid.y);
  await waitFor(async () => await expect(compass(root)).toBeNull());
  await expect(tabsetOf(canvas.getByRole("tab", { name: QA })).dataset.tabsetId).toBe("right");

  // The five targets over a panel area. The centre only takes surfaces as tabs.
  await dropBesideGrid(root, "bottom", "Below Grid");
  await expect(captionText(root)).not.toContain("Drop on a target");
  await dropBesideGrid(root, "top", "Above Grid");
  await dropBesideGrid(root, "left", "Next to Grid, on the left");
  await dropBesideGrid(root, "right", "Next to Grid, on the right");

  const qaTabset = tabsetOf(canvas.getByRole("tab", { name: QA }));
  const drag = await startDrag(root, canvas.getByRole("tab", { name: COMMENTS }));
  const qaMiddle = middle(rectOf(panelsOf(qaTabset)));
  dragOver(drag, qaMiddle.x, qaMiddle.y);
  await dropOnTarget(root, drag, "center", `Add as a tab in ${QA}`);
  await waitFor(
    async () =>
      await expect(tabsetOf(canvas.getByRole("tab", { name: COMMENTS }))).toBe(
        tabsetOf(canvas.getByRole("tab", { name: QA })),
      ),
  );

  // The four edges. The sidebar's rail is on its outer edge: the right in LTR, the left in RTL.
  const railEdge = direction === "ltr" ? "right" : "left";
  for (const edge of ["left", "right", "top", "bottom"] as const) {
    await dropAtEdge(root, edge, railEdge);
  }
}

async function playKeyboardMove(root: HTMLElement) {
  const canvas = within(root);
  await waitFor(
    async () => await expect(canvas.getByRole("region", { name: "Editor panels" })).toBeVisible(),
  );
  const workspace = workspaceOf(root);
  const announcer = () => workspace.querySelector("[data-workspace-announcer]")?.textContent ?? "";

  canvas.getByRole("tab", { name: QA }).focus();
  await userEvent.keyboard("{Control>}m{/Control}");
  await waitFor(async () => await expect(announcer()).toContain(`Moving ${QA}.`));

  // Step through the places until "Below Grid", which the caption shows as well.
  let found = false;
  for (let step = 0; step < 40 && !found; step += 1) {
    await userEvent.keyboard("{ArrowDown}");
    await waitFor(async () => await expect(captionText(root)).not.toBe(""));
    found = captionText(root) === "Below Grid";
  }
  await expect(found).toBe(true);
  await expect(announcer()).toMatch(/^Below Grid\. \d+ of \d+\./);

  await userEvent.keyboard("{Enter}");
  await waitFor(async () => await expect(announcer()).toContain(`Moved ${QA}. Below Grid.`));
  await expect(compass(root)).toBeNull();
  const qa = rectOf(tabsetOf(canvas.getByRole("tab", { name: QA })));
  await expect(qa.top).toBeGreaterThanOrEqual(
    rectOf(tabsetElement(workspace, "center")).bottom - TOLERANCE_PX,
  );

  // Escape leaves the panel where it is.
  canvas.getByRole("tab", { name: COMMENTS }).focus();
  await userEvent.keyboard("{Control>}m{/Control}");
  await userEvent.keyboard("{ArrowDown}");
  await userEvent.keyboard("{Escape}");
  await waitFor(async () => await expect(announcer()).toContain(`${COMMENTS} stays where it was.`));
  await expect(tabsetOf(canvas.getByRole("tab", { name: COMMENTS })).dataset.tabsetId).toBe(
    "right",
  );
}

export const DropTargetsLeftToRight: Story = {
  decorators: [
    (Story) => (
      <div dir="ltr" className="flex h-svh flex-col bg-background text-foreground">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => playDrops(canvasElement, "ltr"),
};

export const DropTargetsRightToLeft: Story = {
  decorators: [
    (Story) => (
      <div dir="rtl" className="flex h-svh flex-col bg-background text-foreground">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => playDrops(canvasElement, "rtl"),
};

export const KeyboardMove: Story = {
  decorators: [
    (Story) => (
      <div className="flex h-svh flex-col bg-background text-foreground">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => playKeyboardMove(canvasElement),
};
