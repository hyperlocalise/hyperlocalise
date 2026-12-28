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
import { expect, fn, screen } from "storybook/test";

import type { JobTemplateRecord } from "@/lib/projects/job-templates/job-template-types";

import { JobTemplatesPageView, type SavedJobTemplate } from "./job-templates-page-view";

const template: JobTemplateRecord = {
  id: "tmpl_mtpe",
  name: "MTPE (post-edit, proofread)",
  description: "Our default",
  revision: 3,
  head: "ai_translate",
  steps: [
    { id: "pe", step: "post_edit", assignment: { mode: "at_apply" } },
    {
      id: "pr",
      step: "proofread",
      title: "Final check",
      assignment: { mode: "unassigned" },
      differentReviewer: "all_earlier",
    },
  ],
  archivedAt: null,
  createdAt: "2026-12-01T09:00:00.000Z",
  updatedAt: "2026-12-01T09:00:00.000Z",
};

const meta = {
  title: "Packages/Jobs/Setting up job templates/Templates page",
  component: JobTemplatesPageView,
  parameters: { layout: "padded" },
  args: {
    templates: [
      template,
      {
        ...template,
        id: "tmpl_long",
        name: "Two-step review with legal sign-off, medical content (ask Regulatory before editing)",
        archivedAt: "2026-12-10T09:00:00.000Z",
      },
    ],
    isPending: false,
    loadError: null,
    canManage: true,
    showArchived: true,
    assigneeOptions: { choices: { people: [], teams: [] }, loading: false, failed: false },
    onShowArchivedChange: fn(),
    onEditorOpen: fn(),
    onRetry: fn(),
    onReload: fn(async () => {}),
    onSave: fn(async (): Promise<SavedJobTemplate> => ({ status: "saved", id: "tmpl_mtpe" })),
    onSetArchived: fn(async () => {}),
  },
} satisfies Meta<typeof JobTemplatesPageView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** Someone else saved the template first, so the editor starts again from theirs. */
export const Conflict: Story = {
  args: {
    onSave: fn(async () => ({
      status: "conflict" as const,
      latest: { ...template, name: "MTPE v4", revision: 4 },
    })),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Edit" }));
    await userEvent.click(await screen.findByRole("button", { name: "Save template" }));
    await expect(await screen.findByText(/^Someone else saved this template/)).toBeInTheDocument();
    await expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("MTPE v4");
  },
};

export const Empty: Story = { args: { templates: [], canManage: false } };

export const LoadFailed: Story = {
  args: { templates: undefined, loadError: "Couldn't load job templates" },
};
