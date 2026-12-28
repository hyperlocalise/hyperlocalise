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
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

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

/** Failures in the open editor, in its default view: side by side with Compact rows. */
const meta = {
  title: "CAT/Failures",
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
    initialState: createContentEditorWorkspaceState({ formatChecks: [], segmentFormatChecks: {} }),
    services: { validateFormat: mockValidateFormat },
    review: {
      onApprove: fn(() =>
        Promise.reject(
          new Error("The server didn't answer. Check your connection, then try again."),
        ),
      ),
      onSaveDraft: fn(),
      onSetLocked: fn(() =>
        Promise.reject(new Error("Only a project manager can lock this string.")),
      ),
    },
  },
} satisfies Meta<typeof ContentEditorWorkspaceContainer>;

export default meta;
type Story = StoryObj<typeof meta>;

const withFailures =
  (prepare?: (failures: ContentEditorFailures) => void): Decorator =>
  (Story) => {
    const [failures] = useState(() => {
      const created = new ContentEditorFailures();
      // The strip above the list says it is there once it is drawn.
      if (prepare) setTimeout(() => prepare(created), 500);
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

/** The message floats from the open row over the next ones, so no row moves. */
export const SaveCompact: Story = {
  decorators: [withFailures()],
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(rows(canvasElement).length).toBeGreaterThan(2));
    const tops = () => rows(canvasElement).map((row) => row.getBoundingClientRect().top);
    // Text wraps differently once its font has loaded, and then the rows after it move.
    await document.fonts.ready;
    await new Promise((resolve) => setTimeout(resolve, 100));
    const before = tops();
    const approve = (await canvas.findAllByRole("button", { name: /^(Approve|Save)/ }))[0];
    await userEvent.click(approve);
    await waitFor(() => expect(args.review?.onApprove).toHaveBeenCalled());
    const failure = await canvas.findByRole("alert");
    await expect(failure).toHaveTextContent("Couldn't save the translation");
    await expect(failure).toHaveTextContent("Check your connection");
    await expect(tops()).toEqual(before);
  },
};

/** Something that failed for many strings shows above the list. */
export const BulkApprove: Story = {
  decorators: [
    withFailures((failures) =>
      failures.showOnPage({
        title: "Couldn't approve every string",
        reason: "Approved 12 strings. Not approved: 3 untranslated, 1 locked, 2 failed.",
      }),
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Couldn't approve every string",
    );
  },
};
