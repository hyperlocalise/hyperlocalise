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
import { expect, fn } from "storybook/test";

import { OrphansPage } from "./orphans-page";
import { changedOrphans, orphanCounts, removedOrphans, worstCaseOrphans } from "./orphans.fixture";

const meta = {
  title: "Packages/Memories/Finding orphans/Page",
  component: OrphansPage,
  parameters: { layout: "padded" },
  args: {
    memory: { name: "Product UI", canDelete: true },
    counts: orphanCounts,
    reason: "textRemoved",
    onReasonChange: fn(),
    language: null,
    onLanguageChange: fn(),
    isRetrying: false,
    onRetry: fn(),
    memoryLink: <a href="#memory" />,
    orphans: removedOrphans,
    listError: null,
    onRetryList: fn(),
    isLoadingMore: false,
    selectedIds: new Set<string>(),
    onSelect: fn(),
    isEverySelected: false,
    onSelectEvery: fn(),
    onClearSelection: fn(),
    onExport: fn(),
    onDelete: fn(),
    busy: false,
    failure: null,
    result: { shown: null, show: fn(), clear: fn() },
  },
} satisfies Meta<typeof OrphansPage>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Nothing is selected, so nobody deletes an entry they have not looked at. */
export const TextRemoved: Story = {
  play: async ({ canvas, userEvent, args }) => {
    for (const checkbox of canvas.getAllByRole("checkbox")) {
      await expect(checkbox).not.toBeChecked();
    }
    await expect(canvas.queryByRole("toolbar", { name: /selected/i })).not.toBeInTheDocument();
    await userEvent.click(canvas.getByRole("checkbox", { name: "Select Join the beta" }));
    await expect(args.onSelect).toHaveBeenCalledWith(["beta"], true);
    await userEvent.click(canvas.getByRole("button", { name: "Text changed (2)" }));
    await expect(args.onReasonChange).toHaveBeenCalledWith("textChanged");
  },
};

/** The old and the new text side by side, because the old translation can still help. */
export const TextChanged: Story = {
  args: { reason: "textChanged", orphans: changedOrphans },
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByText(/Keep an entry if its translation still helps/)).toBeVisible();
    const added = [...canvasElement.querySelectorAll("ins")];
    await expect(added[0]).toHaveTextContent("right now");
  },
};

/** A deleted project has no name any more, so the list has no column for it. */
export const ProjectDeleted: Story = {
  args: {
    reason: "projectDeleted",
    orphans: removedOrphans.map((orphan) => ({ ...orphan, projectName: null })),
    onShowMore: fn(),
  },
  play: async ({ canvas, userEvent, args }) => {
    await expect(canvas.queryByRole("columnheader", { name: "Project" })).not.toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: /Show 50 more/ }));
    await expect(args.onShowMore).toHaveBeenCalled();
  },
};

export const Selected: Story = {
  args: { selectedIds: new Set(["fax", "beta"]) },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Select all 4" }));
    await expect(args.onSelectEvery).toHaveBeenCalled();
    await userEvent.click(canvas.getByRole("button", { name: "Delete" }));
    await expect(args.onDelete).toHaveBeenCalled();
  },
};

export const WorstCase: Story = {
  args: {
    memory: { name: "Customer portal and self-service onboarding, all languages", canDelete: true },
    counts: [
      { reason: "projectDeleted", targetLocale: "de-DE", entries: 1_204_811 },
      { reason: "textRemoved", targetLocale: "de-DE", entries: 98_310 },
      { reason: "textChanged", targetLocale: "de-DE", entries: 402_377 },
      { reason: "textChanged", targetLocale: "ar-EG", entries: 1 },
    ],
    reason: "textChanged",
    orphans: worstCaseOrphans,
    onShowMore: fn(),
    selectedIds: new Set(["long"]),
  },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
  },
};

export const NothingLost: Story = {
  args: { counts: [], reason: null, orphans: null },
};

export const Loading: Story = { args: { memory: null, counts: null, reason: null } };

export const LoadingList: Story = { args: { orphans: null } };

export const DidNotLoad: Story = {
  args: { counts: null, reason: null, loadError: "The connection was lost." },
};

export const ReadOnly: Story = {
  args: { memory: { name: "Product UI", canDelete: false }, counts: null, reason: null },
};
