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

import {
  createJobDialogMswHandlers,
  createJobDialogNativeProjectId,
} from "@/app/[lang]/(authenticated)/org/[organizationSlug]/jobs/_components/create-job-dialog-msw-handlers";

import {
  NoCreditsDialog,
  ReconnectTmsDialog,
  TranslateConfirmDialog,
} from "./project-overview-dialogs";

const meta = {
  title: "App/Project/Overview/Translate Dialog",
  component: TranslateConfirmDialog,
  parameters: { layout: "centered", msw: { handlers: createJobDialogMswHandlers } },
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

export const NoCredits: Story = {
  render: ({ open, onOpenChange, targets }) => (
    <NoCreditsDialog
      open={open}
      onOpenChange={onOpenChange}
      organizationSlug="acme"
      meter={{
        usage: 5000,
        granted: 5000,
        remaining: 0,
        unlimited: false,
        percent: 100,
        tone: "critical",
        resetAt: null,
      }}
      targets={targets}
      editorHref="/org/acme/projects/project_1/editor"
    />
  ),
  play: async () => {
    const dialog = within(await screen.findByRole("alertdialog"));
    await expect(dialog.getByText("2,245 words")).toBeInTheDocument();
    await expect(dialog.getByText("French (France)")).toBeInTheDocument();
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
      project={{ name: "Acme mobile app", lastSyncedAt: "2026-12-20T09:30:00.000Z" }}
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
