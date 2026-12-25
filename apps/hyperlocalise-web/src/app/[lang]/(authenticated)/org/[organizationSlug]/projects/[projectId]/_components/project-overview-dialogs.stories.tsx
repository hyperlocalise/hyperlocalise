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
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import { jobCostEstimate, jobCostHandler } from "@/components/model-picker/job-cost.fixture";
import {
  createJobDialogMswHandlers,
  createJobDialogNativeProjectId,
} from "@/app/[lang]/(authenticated)/org/[organizationSlug]/jobs/_components/create-job-dialog-msw-handlers";

import { ReconnectTmsDialog, TranslateConfirmDialog } from "./project-overview-dialogs";

/** The words of `targets`, priced. */
const LANGUAGE_COSTS = [
  { locale: "fr-FR", characters: 7_700, words: 1284, costUsd: 1.06 },
  { locale: "de-DE", characters: 5_760, words: 960, costUsd: 0.79 },
  { locale: "ja-JP", characters: 6, words: 1, costUsd: 0.01 },
];

const meta = {
  title: "App/Project/Overview/Translate Dialog",
  component: TranslateConfirmDialog,
  parameters: {
    layout: "centered",
    msw: {
      handlers: [
        jobCostHandler(jobCostEstimate({ languages: LANGUAGE_COSTS })),
        ...createJobDialogMswHandlers,
      ],
    },
  },
  args: {
    open: true,
    onOpenChange: fn(),
    organizationSlug: "acme",
    projectId: createJobDialogNativeProjectId,
    sourceLocale: "en-US",
    branch: null,
    targets: [
      { locale: "fr-FR", words: 1284 },
      { locale: "de-DE", words: 960 },
      { locale: "ja-JP", words: 1 },
    ],
    fromSelection: false,
    onBack: fn(),
    onStarted: fn(),
  },
} satisfies Meta<typeof TranslateConfirmDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SeveralLanguages: Story = {
  play: async () => {
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Start translation" })).toBeEnabled(),
    );
    await expect(screen.getByText("2,245 words")).toBeInTheDocument();
  },
};

/** Opened from ticked languages, it has a way back to them. */
export const OneLanguageFromSelection: Story = {
  args: {
    targets: [{ locale: "fr-FR", words: 1284 }],
    fromSelection: true,
    branch: "feature/checkout-redesign",
  },
  play: async () => {
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Start translation" })).toBeEnabled(),
    );
  },
};

export const StartFails: Story = {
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
    const start = await screen.findByRole("button", { name: "Start translation" });
    await waitFor(() => expect(start).toBeEnabled());
    await userEvent.click(start);
    await expect(await screen.findByRole("alert")).toHaveTextContent("Job queue is unavailable");
  },
};

/** Nothing can start without AI credit, but people can still translate it themselves. */
export const NoCreditLeft: Story = {
  args: { editorHref: "/org/acme/projects/project_1/editor" },
  parameters: {
    msw: {
      handlers: [
        jobCostHandler(
          jobCostEstimate({
            amounts: { costUsd: 1.86, leftUsd: 0, grantedUsd: 50 },
            credit: { level: "none", enough: false, resetAt: Date.UTC(2027, 0, 1, 12) },
          }),
        ),
        ...createJobDialogMswHandlers,
      ],
    },
  },
  play: async () => {
    await waitFor(() => expect(screen.getByText("No AI credit left")).toBeVisible());
    await expect(screen.getByRole("link", { name: "Change plan" })).toBeVisible();
    await expect(screen.getByRole("link", { name: "Open editor" })).toBeVisible();
    await expect(screen.queryByRole("button", { name: "Start translation" })).toBeNull();
  },
};

/** The jobs may cost more than what is left. */
export const MoreThanIsLeft: Story = {
  parameters: {
    msw: {
      handlers: [
        jobCostHandler(
          jobCostEstimate({
            languages: LANGUAGE_COSTS.map((language) => ({
              ...language,
              costUsd: (language.costUsd * 18.4) / 1.86,
            })),
            amounts: { costUsd: 18.4, leftUsd: 14.3, grantedUsd: 50 },
            credit: { level: "left", enough: false, resetAt: Date.UTC(2027, 0, 1, 12) },
          }),
        ),
        ...createJobDialogMswHandlers,
      ],
    },
  },
  play: async () => {
    await expect(await screen.findByRole("button", { name: "Start anyway" })).toBeEnabled();
  },
};

/** A failure stays in the dialog, beside the button that tries again. */
export const Reconnect: Story = {
  parameters: {
    msw: {
      handlers: [
        http.all("*/api/orgs/:organizationSlug/*", () =>
          HttpResponse.json({ error: "unavailable" }, { status: 503 }),
        ),
      ],
    },
  },
  render: ({ open, onOpenChange }) => (
    <ReconnectTmsDialog
      open={open}
      onOpenChange={onOpenChange}
      organizationSlug="acme"
      projectId="project_1"
      project={{ name: "Acme mobile app" }}
      providerKind="crowdin"
      providerLabel="Crowdin"
      connectMethod="oauth"
    />
  ),
  play: async () => {
    const dialog = within(await screen.findByRole("alertdialog"));
    await userEvent.click(dialog.getByRole("button", { name: /Crowdin/ }));
    await expect(await dialog.findByRole("alert")).toBeInTheDocument();
  },
};
