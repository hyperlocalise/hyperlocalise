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
import type { Decorator, Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { expect, waitFor, within } from "storybook/test";

import {
  createContentEditorWorkspaceState,
  mockValidateFormat,
} from "@/components/content-editor/shared/content-editor.fixture";
import { writeContentEditorDensity } from "@/components/content-editor/workspace/content-editor-density";
import { ContentEditorWorkspaceContainer } from "@/components/content-editor/workspace/content-editor-workspace-container";
import { markContentEditorFirstRunSeen } from "@/components/content-editor/workspace/store/content-editor-guidance-store.fixture";
import {
  ContentEditorFailures,
  ContentEditorFailuresContext,
} from "@/packages/content-editor/showing-failures/failures";
import type { ContentEditorResults } from "@/packages/content-editor/showing-results/results";

const state = createContentEditorWorkspaceState({ formatChecks: [], segmentFormatChecks: {} });

/** What worked in the open editor, in its default view: side by side with Compact rows. */
const meta = {
  title: "CAT/Results",
  component: ContentEditorWorkspaceContainer,
  parameters: {
    // Drawn at the width of a computer.
    phone: { disable: true },
    layout: "fullscreen",
  },
  beforeEach: () => {
    markContentEditorFirstRunSeen();
    writeContentEditorDensity("compact");
  },
  args: {
    layoutPreset: "sidebars",
    initialState: state,
    services: { validateFormat: mockValidateFormat },
  },
} satisfies Meta<typeof ContentEditorWorkspaceContainer>;

export default meta;
type Story = StoryObj<typeof meta>;

const withResult =
  (show: (results: ContentEditorResults) => void): Decorator =>
  (Story) => {
    const [failures] = useState(() => {
      const created = new ContentEditorFailures();
      // The rows say they are there once they are drawn.
      setTimeout(() => show(created.results), 1500);
      return created;
    });
    return (
      <ContentEditorFailuresContext.Provider value={failures}>
        <div className="h-svh min-w-[1100px] bg-background text-foreground">
          <Story />
        </div>
      </ContentEditorFailuresContext.Provider>
    );
  };

const rows = (canvasElement: HTMLElement) => [
  ...canvasElement.querySelectorAll<HTMLElement>("[data-index] [data-segment-row]"),
];

/** On a row that is not open, over the next one, so no row moves. */
export const OnString: Story = {
  decorators: [
    withResult((results) =>
      results.showOnString(state.segments?.[1]?.id, { title: "Link copied" }),
    ),
  ],
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(rows(canvasElement).length).toBeGreaterThan(2));
    const tops = () => rows(canvasElement).map((row) => row.getBoundingClientRect().top);
    const second = within(rows(canvasElement)[1] as HTMLElement);
    await waitFor(() => expect(second.getByText("Link copied")).toBeVisible(), { timeout: 4000 });
    // Text wraps differently once its font has loaded, and then the rows after it move.
    await document.fonts.ready;
    await new Promise((resolve) => setTimeout(resolve, 100));
    const withResultShown = tops();
    await waitFor(() => expect(second.queryByText("Link copied")).toBeNull(), { timeout: 6000 });
    await expect(tops()).toEqual(withResultShown);
  },
};

/** An import closes its dialog, so the list says what it did. */
export const OnPage: Story = {
  decorators: [
    withResult((results) =>
      results.showOnPage({
        title: "Imported 12 translations.",
        detail: "Left 3 rows alone: locked, hidden, already approved or the same as the source.",
      }),
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByText("Imported 12 translations.")).toBeVisible(), {
      timeout: 4000,
    });
  },
};

/** The ticked strings went into a task. It stays, because it leads there. */
export const TaskCreated: Story = {
  decorators: [
    withResult((results) =>
      results.showOnStrings(["one", "two"], {
        title: "Task created with 24 strings",
        action: { label: "Open task", onClick: () => undefined },
      }),
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByRole("button", { name: "Open task" })).toBeVisible(), {
      timeout: 4000,
    });
  },
};

/** Not a result, but something to know: amber, and it goes away. */
export const FiltersCleared: Story = {
  decorators: [
    withResult((results) =>
      results.tellOnPage(
        "The linked string is not in the link's filtered list, so the filters were cleared.",
      ),
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByText(/the filters were cleared/)).toBeVisible(), {
      timeout: 4000,
    });
  },
};
