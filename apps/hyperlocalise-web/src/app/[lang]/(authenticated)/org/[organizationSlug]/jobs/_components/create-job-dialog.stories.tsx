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
import type { Editor } from "@tiptap/core";
import { delay, http, HttpResponse } from "msw";
import { expect, fn, screen, waitFor } from "storybook/test";

import {
  initialPreferences,
  managedMachineTranslationEngines,
} from "@/lib/providers/shared/model-preferences";

import { CreateJobDialog } from "./create-job-dialog";
import { longJobContext } from "./long-job-context.fixture";
import {
  createJobDialogMswHandlers,
  createJobDialogNativeProjectId,
  createJobDialogOrganizationSlug,
} from "./create-job-dialog-msw-handlers";

const meta = {
  title: "App/Jobs/Create Dialog",
  component: CreateJobDialog,
  parameters: {
    layout: "centered",
    msw: {
      handlers: createJobDialogMswHandlers,
    },
  },
  args: {
    open: true,
    organizationSlug: createJobDialogOrganizationSlug,
    projectId: createJobDialogNativeProjectId,
    sourceLocale: "en-US",
    targetLocales: ["fr-FR", "de-DE", "ja-JP"],
    onOpenChange: fn(),
    onCreated: fn(),
  },
} satisfies Meta<typeof CreateJobDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async () => {
    await expect(await screen.findByRole("dialog", { name: "New job" })).toBeInTheDocument();
    await expect(await screen.findByLabelText("Title")).toBeInTheDocument();
    await expect(await screen.findByLabelText("Description")).toBeInTheDocument();
    await expect(screen.queryByLabelText("Source locale")).not.toBeInTheDocument();
    await expect(await screen.findByLabelText("Task type")).toHaveTextContent("Translation");
    await expect(await screen.findByLabelText(/^Target locales:/)).toHaveTextContent("All locales");
    await expect(await screen.findByLabelText(/^Assignees:/)).toHaveTextContent(
      "Hyperlocalise agent",
    );
    await expect(await screen.findByRole("button", { name: "Create job" })).toBeInTheDocument();

    const files = await screen.findByRole("group", { name: "Files" });
    await expect(files).toBeInTheDocument();
    await expect(
      await screen.findByRole("checkbox", { name: "marketing/home.json" }),
    ).not.toBeChecked();
    await expect(
      await screen.findByRole("checkbox", { name: "marketing/pricing.json" }),
    ).not.toBeChecked();
    await expect(
      await screen.findByRole("button", { name: "Collapse marketing" }),
    ).toBeInTheDocument();
    await expect(
      screen.queryByRole("checkbox", { name: "marketing/campaigns/spring.json" }),
    ).not.toBeInTheDocument();
  },
};

/** Lara for one job: what it costs and what it ignores show before the job is created. */
export const LaraSelected: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get("/api/orgs/:organizationSlug/provider-credential/models", () =>
          HttpResponse.json({
            models: {
              canManage: false,
              connections: [],
              engineConnections: [],
              preferences: initialPreferences(),
              machineTranslationEngines: managedMachineTranslationEngines,
            },
          }),
        ),
        http.post(
          "/api/orgs/:organizationSlug/projects/:projectId/machine-translation-estimates",
          () =>
            HttpResponse.json({
              estimate: {
                characters: 123_000,
                words: 20_500,
                costUsd: 12.3,
                memory: "excluded",
                uncountedFiles: 1,
              },
            }),
        ),
        ...createJobDialogMswHandlers,
      ],
    },
  },
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole("checkbox", { name: "marketing/home.json" }));
    await userEvent.click(await screen.findByRole("combobox", { name: /Model for this job/ }));
    await userEvent.click(await screen.findByRole("option", { name: "Lara" }));
    await waitFor(async () =>
      expect(await screen.findByText("Estimated cost: $12.30")).toBeVisible(),
    );
    await waitFor(() => expect(screen.getByText(/20,500 words/)).toBeVisible());
  },
};

/** One job per file, with a count of files and Stop. The dialog can't close meanwhile. */
export const CreatingJobs: Story = {
  parameters: {
    msw: {
      handlers: [
        http.post("/api/orgs/:organizationSlug/projects/:projectId/jobs", async () => {
          await delay("infinite");
          return new HttpResponse(null, { status: 204 });
        }),
        ...createJobDialogMswHandlers,
      ],
    },
  },
  play: async ({ userEvent }) => {
    await userEvent.type(screen.getByLabelText("Title"), "Release notes");
    await userEvent.click(await screen.findByRole("checkbox", { name: "marketing/home.json" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "marketing/pricing.json" }));
    await userEvent.click(screen.getByRole("button", { name: "Create job" }));
    await expect(await screen.findByRole("button", { name: "Stop" })).toBeInTheDocument();
    await expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
  },
};

/** Two people share the strings of the picked files by words, each with a proofread after it. */
export const SplitByWords: Story = {
  play: async ({ userEvent }) => {
    await userEvent.type(screen.getByLabelText("Title"), "Handbook");
    await userEvent.click(await screen.findByRole("checkbox", { name: "marketing/home.json" }));
    await userEvent.click(screen.getByLabelText(/^Assignees:/));
    await userEvent.click(await screen.findByRole("option", { name: /Mina Chen/ }));
    await userEvent.click(await screen.findByRole("option", { name: /Otto Berg/ }));
    await userEvent.keyboard("{Escape}");
    await userEvent.click(await screen.findByRole("button", { name: "Split by words" }));
    await userEvent.click(screen.getByRole("button", { name: "Then proofread" }));
    await expect(screen.getByText(/split in file order between 2 people/)).toBeInTheDocument();
  },
};

/** Fills the editor as formatted text; pasting plain markdown would keep its marks as text. */
async function writeMarkdown(field: HTMLElement, markdown: string) {
  const { editor } = field as HTMLElement & { editor?: Editor };
  await waitFor(() =>
    editor?.commands.setContent(markdown, { contentType: "markdown", emitUpdate: true }),
  );
}

/** A whole brief as context: ten or so lines show, the files stay in view, and Expand gives it room. */
export const LongContext: Story = {
  play: async ({ userEvent }) => {
    await userEvent.type(screen.getByLabelText("Title"), "Release notes · JP + KO");
    await writeMarkdown(screen.getByLabelText("Description"), longJobContext);
    await expect(await screen.findByRole("group", { name: "Files" })).toBeVisible();
    await expect(await screen.findByRole("button", { name: "Expand" })).toBeVisible();
  },
};

/** The context fills the dialog. Escape goes back to the job and keeps the text. */
export const LongContextExpanded: Story = {
  play: async (context) => {
    const { userEvent } = context;
    await LongContext.play?.(context);
    await userEvent.click(screen.getByRole("button", { name: "Expand" }));
    await expect(await screen.findByRole("button", { name: "Back to the job" })).toBeVisible();
    await expect(screen.queryByLabelText("Title")).not.toBeVisible();
    await waitFor(() => expect(screen.getByLabelText("Description")).toHaveFocus());
    await userEvent.keyboard("{Escape}");
    await expect(await screen.findByRole("button", { name: "Create job" })).toBeVisible();
    await expect(screen.getByLabelText("Description")).toHaveTextContent("About this release");
    await userEvent.click(screen.getByRole("button", { name: "Expand" }));
  },
};
