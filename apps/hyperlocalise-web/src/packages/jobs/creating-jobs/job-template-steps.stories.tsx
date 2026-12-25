"use client";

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

import { JobTemplateSteps } from "./job-template-steps";

const meta = {
  title: "Packages/Jobs/Creating jobs/Job Template Steps",
  component: JobTemplateSteps,
  tags: ["autodocs"],
  args: {
    templateId: "mtpe",
    name: "AI translation, post-edit and proofread",
    startsWith: "ai",
    stepNames: ["Post-edit", "Proofread"],
    chosenByPerson: false,
    preview: { state: "ready", files: 2, locales: 3, chains: 6, jobs: 14 },
  },
} satisfies Meta<typeof JobTemplateSteps>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** A person translates first, so nothing comes before the template's own steps. */
export const StartsWithPerson: Story = {
  args: { startsWith: "person", stepNames: ["Translate", "Proofread"] },
};

/** The template's steps wait for the job that the dialog makes. */
export const AfterThisJob: Story = { args: { startsWith: "this_job" } };

export const NoFiles: Story = { args: { preview: { state: "needs_files" } } };

export const Loading: Story = { args: { preview: { state: "loading" } } };

export const Failed: Story = {
  args: { preview: { state: "failed", message: "Couldn't preview the template." } },
};
