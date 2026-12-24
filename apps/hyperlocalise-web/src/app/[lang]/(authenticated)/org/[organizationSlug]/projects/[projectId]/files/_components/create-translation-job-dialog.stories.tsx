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
import { DEFAULT_PRETRANSLATION_POLICY } from "@/lib/projects/pretranslation-policy";

import { CreateTranslationJobDialog } from "./create-translation-job-dialog";
import { createProjectFileRecord } from "./project-files.fixture";

const manyTargetLocales = [
  "da-DK",
  "de-DE",
  "fil-PH",
  "fr-FR",
  "ja-JP",
  "ko-KR",
  "nl-NL",
  "th-TH",
  "vi-VN",
  "zh-CN",
];

const meta = {
  title: "App/Project/Files/Translate With Agent Dialog",
  component: CreateTranslationJobDialog,
  parameters: {
    layout: "centered",
    msw: {
      handlers: [
        http.get("*/v1/orgs/:organizationSlug/projects/:projectId/content-editor-behavior", () =>
          HttpResponse.json({
            contentEditorBehavior: {
              canManage: true,
              pretranslation: DEFAULT_PRETRANSLATION_POLICY,
            },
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
    file: createProjectFileRecord({
      sourcePath: "_posts/en/hyperlocalise-featured-in-startmate-launchpad-club.md",
    }),
    sourceLocale: "en-US",
    targetLocales: manyTargetLocales,
    onCreated: fn(),
  },
} satisfies Meta<typeof CreateTranslationJobDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ManyLocales: Story = {
  play: async ({ userEvent }) => {
    await expect(
      await screen.findByRole("dialog", { name: "Translate with agent" }),
    ).toBeInTheDocument();
    const locales = screen.getByRole("button", { name: /^Target locales:/ });
    await expect(locales).toHaveTextContent("All 10 locales");
    await expect(
      await screen.findByRole("combobox", { name: /Model for this job/ }),
    ).toBeInTheDocument();
    await expect(screen.getByRole("combobox", { name: "Pre-translation" })).toHaveTextContent(
      "Project settings",
    );

    await userEvent.click(locales);
    await userEvent.click(await screen.findByRole("option", { name: "Clear" }));
    await expect(screen.getByRole("button", { name: "Translate with agent" })).toBeDisabled();
    await userEvent.type(await screen.findByPlaceholderText("Search locales"), "japan");
    await userEvent.click(await screen.findByRole("option", { name: /Japanese \(Japan\)/ }));
    await userEvent.keyboard("{Escape}");
    await expect(locales).toHaveTextContent("Japanese (Japan)");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Translate with agent" })).toBeEnabled(),
    );
  },
};

/** This job's own settings start from the project's, and show as more rows. */
export const PretranslationForThisJob: Story = {
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole("combobox", { name: "Pre-translation" }));
    await userEvent.click(await screen.findByRole("option", { name: "Change for this job" }));
    await expect(
      await screen.findByRole("checkbox", { name: /Strings without a memory match go to AI/ }),
    ).toBeChecked();
  },
};

export const CreateFails: Story = {
  parameters: {
    msw: {
      handlers: [
        http.post("/api/orgs/:organizationSlug/projects/:projectId/jobs", () =>
          HttpResponse.json(
            { error: "job_queue_unavailable", message: "Job queue is unavailable" },
            { status: 503 },
          ),
        ),
        ...createJobDialogMswHandlers,
      ],
    },
  },
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole("button", { name: "Translate with agent" }));
    await expect(await screen.findByRole("alert")).toHaveTextContent("Job queue is unavailable");
  },
};

export const NoTargetLocales: Story = {
  args: { targetLocales: [] },
  play: async () => {
    await expect(
      await screen.findByText(/Add target locales in project settings/),
    ).toBeInTheDocument();
  },
};
