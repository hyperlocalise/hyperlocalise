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
import { expect, fn, screen, userEvent, within } from "storybook/test";

import { ProjectMemoriesPanel } from "./project-memories-panel";
import type { ProjectMemory } from "./project-memory";

const memory = {
  source: "native",
  status: "active",
  autoPromote: true,
  matchPenalty: 0,
  pendingPromotionCount: null,
} as const;

const memories: ProjectMemory[] = [
  { ...memory, memoryId: "tm_working", memoryName: "Checkout working TM", role: "working" },
  {
    ...memory,
    memoryId: "tm_master",
    memoryName: "Brand master TM",
    role: "master",
    pendingPromotionCount: 12,
  },
  {
    ...memory,
    memoryId: "tm_crowdin",
    memoryName: "Crowdin product TM",
    source: "external_tms",
    role: "reference",
  },
];

const meta = {
  title: "Packages/Projects/Using translation memories/Translation memories",
  component: ProjectMemoriesPanel,
  args: {
    memories,
    isLoading: false,
    loadError: null,
    canManage: true,
    promoting: { otherProjects: 1, isError: false, isRetrying: false, onRetry: fn() },
    renderMemoryLink: (memoryId, props) => <a href={`#${memoryId}`} {...props} />,
    onRetry: fn(),
    onReload: fn(async () => {}),
    onChange: fn(async () => {}),
    onPromoteTargetChange: fn(),
    onPromote: fn(async () => ({ promoted: 12 })),
  },
} satisfies Meta<typeof ProjectMemoriesPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const PromoteNow: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Promote now" }));
    const dialog = within(await screen.findByRole("alertdialog"));
    await expect(dialog.getByText(/1 other project uses this memory/)).toBeInTheDocument();
    await userEvent.click(dialog.getByRole("button", { name: "Promote now" }));
    await expect(await canvas.findByText("Promoted 12 entries")).toBeInTheDocument();
    await expect(args.onPromoteTargetChange).toHaveBeenLastCalledWith(null);
  },
};

/** The notice shows at the memory whose change failed. */
export const ChangeFailed: Story = {
  args: { onChange: fn(() => Promise.reject(new Error("The memory was archived."))) },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getAllByRole("combobox", { name: "Match penalty" })[1]!);
    await userEvent.click(await screen.findByRole("option", { name: /^5% penalty/ }));
    const notice = await canvas.findByRole("alert");
    await expect(notice).toHaveTextContent("The memory was archived.");
    await expect(notice.closest("li")).toHaveTextContent("Brand master TM");
  },
};

export const Empty: Story = { args: { memories: [] } };

export const LoadFailed: Story = {
  args: { memories: undefined, loadError: "Couldn't load the translation memories" },
};
