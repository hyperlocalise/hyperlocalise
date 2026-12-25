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
import { expect, fn, screen, waitFor } from "storybook/test";

import type { AssignableMemoryProject, MemoryProject } from "./memory-project";
import { MemoryProjectsDialog, type MemoryProjectsSaveResult } from "./memory-projects-dialog";

const memory = { id: "product", name: "Product UI", status: "active", source: "native" };
const inOrder = [
  { memoryId: "product", name: "Product UI" },
  { memoryId: "brand", name: "Brand" },
];

const projects: MemoryProject[] = [
  {
    projectId: "website",
    projectName: "Product website",
    role: "working",
    autoPromote: false,
    matchPenalty: 0,
    targetLocales: ["fr-FR", "de-DE"],
    memories: inOrder,
  },
  {
    projectId: "help",
    projectName: "Help Center",
    role: "master",
    autoPromote: true,
    matchPenalty: 5,
    targetLocales: ["ja-JP"],
    memories: inOrder.slice(0, 1),
  },
];

const mobile: AssignableMemoryProject = {
  projectId: "mobile",
  projectName: "Mobile app",
  targetLocales: ["fr-FR", "es-ES"],
  memories: [{ memoryId: "brand", name: "Brand" }],
};

const meta = {
  title: "Packages/Memories/Assigning memories/Projects dialog",
  component: MemoryProjectsDialog,
  args: {
    open: true,
    onOpenChange: fn(),
    memory,
    canEdit: true,
    projects,
    loadError: null,
    isLoading: false,
    onRetryLoad: fn(),
    assignable: {
      projects: [mobile],
      total: 1,
      isLoading: false,
      isLoaded: true,
      error: null,
      onRetry: fn(),
    },
    onSearch: fn(),
    onSave: fn(async (): Promise<MemoryProjectsSaveResult> => ({ status: "saved" })),
    renderProjectLink: ({ projectId, className, children }) => (
      <a href={`#${projectId}`} className={className}>
        {children}
      </a>
    ),
  },
} satisfies Meta<typeof MemoryProjectsDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Nothing is saved until Save, which sends only what changed. */
export const Default: Story = {
  play: async ({ args, userEvent }) => {
    const save = await screen.findByRole("button", { name: "Save changes" });
    await waitFor(() => expect(save).toBeVisible());
    await expect(save).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: /Mobile app/ }));
    await userEvent.click(save);
    await expect(args.onSave).toHaveBeenCalledWith({
      attach: [{ projectId: "mobile", role: "reference", matchPenalty: 0 }],
      update: [],
      detach: [],
      orders: [],
    });
    await waitFor(() => expect(args.onOpenChange).toHaveBeenCalledWith(false));
  },
};

/** Which memory wins when a project uses several. */
export const Order: Story = {
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole("button", { name: /^Priority 1 of 2/ }));
    await expect(await screen.findByText("This memory")).toBeInTheDocument();
  },
};

export const ReadOnly: Story = { args: { canEdit: false } };

export const NoProjects: Story = { args: { projects: [] } };

export const LoadFailed: Story = {
  args: { projects: undefined, loadError: "The server did not answer." },
};

/** Someone else changed the projects, so the dialog shows them as they are now. */
export const Stale: Story = {
  args: {
    onSave: fn(async (): Promise<MemoryProjectsSaveResult> => ({
      status: "stale",
      projects: projects.slice(0, 1),
    })),
  },
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole("button", { name: /Mobile app/ }));
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(screen.queryByText("Help Center")).toBeNull());
  },
};
