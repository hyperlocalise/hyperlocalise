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
import { http, HttpResponse } from "msw";
import { expect, fn, screen, waitFor } from "storybook/test";

import { createJobDialogMswHandlers } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/jobs/_components/create-job-dialog-msw-handlers";

import { ContentEditorKeyTaskDialog } from "./content-editor-key-task-dialog";

const openTasks = [
  "Review checkout",
  "Release 12: every string of the new subscription page, for a last look before legal signs it off",
  "Typos from the community",
];

const meta = {
  title: "Content Editor/Key Task Dialog",
  component: ContentEditorKeyTaskDialog,
  parameters: {
    layout: "centered",
    msw: {
      handlers: [
        http.get("*/v1/orgs/:organizationSlug/projects/:projectId/jobs", () =>
          HttpResponse.json({
            jobs: openTasks.map((title, index) => ({
              id: `job_${index}`,
              inputPayload: { metadata: { title } },
            })),
          }),
        ),
        ...createJobDialogMswHandlers,
      ],
    },
  },
  args: {
    open: true,
    onOpenChange: fn(),
    organizationSlug: "acme",
    projectId: "project_website",
    sourceLocale: "en-US",
    targetLocales: ["fr-FR", "de-DE", "ja-JP", "pt-BR"],
    defaultLocale: "de-DE",
    stringIds: Array.from({ length: 24 }, (_, index) => `string_${index}`),
    onSaved: fn(),
    onAiTranslationStarted: fn(),
    onOpenTask: fn(),
  },
} satisfies Meta<typeof ContentEditorKeyTaskDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NewTask: Story = {
  play: async ({ userEvent }) => {
    const create = await screen.findByRole("button", { name: "Create job" });
    await userEvent.click(create);
    await waitFor(() => expect(screen.getByText("Enter a title.")).toBeVisible());
    await userEvent.type(screen.getByLabelText("Title"), "Review checkout");
    await expect(screen.queryByText("Enter a title.")).not.toBeInTheDocument();
    await expect(screen.getByText("24 strings. Hidden ones are left out.")).toBeInTheDocument();
  },
};

/** AI starts with the language that is open in the editor. */
export const AiTranslation: Story = {
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole("radio", { name: "AI translation" }));
    await expect(
      await screen.findByRole("button", { name: "Target languages: German (Germany)" }),
    ).toBeInTheDocument();
    await expect(
      await screen.findByRole("combobox", { name: /Model for this job/ }),
    ).toBeInTheDocument();
  },
};

export const OpenTask: Story = {
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole("radio", { name: "Open job" }));
    await userEvent.click(await screen.findByRole("button", { name: "Job: Choose a job" }));
    await userEvent.click(await screen.findByRole("option", { name: /Release 12/ }));
    await expect(screen.getByRole("button", { name: "Add to job" })).toBeEnabled();
  },
};
