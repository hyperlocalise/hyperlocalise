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

import { createEmptyProjectTemplateForm, toProjectTemplateBody } from "./project-template-form";
import { ProjectTemplatesPageView } from "./project-templates-page-view";

const template = {
  id: "pt_1",
  ...toProjectTemplateBody({
    ...createEmptyProjectTemplateForm(),
    name: "App UI strings",
    description: "Everything people see in the apps",
    targetLocales: ["fr-FR", "de-DE"],
    memoryIds: ["tm_working"],
    glossaryIds: ["gl_gone"],
  }),
};

const meta = {
  title: "Packages/Projects/Setting up project templates/Templates page",
  component: ProjectTemplatesPageView,
  parameters: { layout: "padded" },
  args: {
    templates: [
      template,
      {
        ...template,
        id: "pt_2",
        name: "Instructions for use of medical devices, all European markets (ask Regulatory first)",
        targetLocales: ["fr-CA", "de-CH", "nb-NO", "sr-Latn-BA", "ar-EG", "es-419", "pt-BR"],
      },
    ],
    isPending: false,
    loadError: null,
    canManage: true,
    resources: {
      teams: [{ id: "team_1", name: "Localization" }],
      memories: [{ id: "tm_working", name: "Checkout working TM", canWrite: true }],
      glossaries: [],
    },
    resourcesFailed: false,
    jobTemplates: [],
    onRetry: fn(),
    onReload: fn(async () => {}),
    onSave: fn(async () => ({ id: "pt_1" })),
    onDelete: fn(async () => {}),
  },
} satisfies Meta<typeof ProjectTemplatesPageView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Delete App UI strings" }));
    await userEvent.click(await screen.findByRole("button", { name: "Delete template" }));
    await expect(args.onDelete).toHaveBeenCalledWith("pt_1");
  },
};

export const ReadOnly: Story = { args: { canManage: false } };

export const Empty: Story = { args: { templates: [] } };
