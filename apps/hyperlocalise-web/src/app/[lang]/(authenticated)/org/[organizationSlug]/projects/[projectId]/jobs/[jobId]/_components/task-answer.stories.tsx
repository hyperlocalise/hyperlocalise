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
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { Box } from "@/components/ui/layout/box";
import { AppShellStoreProvider } from "@/components/app-shell/store/app-shell-store-context";

import { createNativeJobDetail } from "./job-detail.fixture";
import type { JobDetailRecord } from "./job-detail-types";
import { NativeJobDetailContent } from "./native-job-detail-content";

const reader = "user_ana";

const offeredTask = createNativeJobDetail({
  id: "job_proofread_checkout",
  kind: "proofread",
  status: "waiting_for_review",
  createdByUserId: "user_mia",
  ownerUserId: reader,
  ownerAcceptedAt: null,
  assigneeType: "user",
  assignmentMode: "direct",
  dueAt: "2026-06-12T09:00:00.000Z",
  workflowRunId: null,
  contextSnapshot: null,
  inputPayload: {
    sourceFileId: "file_checkout",
    sourceLocale: "en-US",
    targetLocales: ["fr-FR"],
    metadata: {
      title: "Proofread the checkout",
      sourcePath: "locales/checkout.json",
      workflowTaskStep: "proofread",
    },
  },
});

function handlers(job: JobDetailRecord) {
  return [
    http.get("*/v1/orgs/:organizationSlug/jobs/:jobId", () => HttpResponse.json({ job })),
    http.get("*/v1/orgs/:organizationSlug/jobs/:jobId/events", () =>
      HttpResponse.json({ events: [] }),
    ),
    http.get("*/v1/orgs/:organizationSlug/jobs/:jobId/reference-files", () =>
      HttpResponse.json({ files: [] }),
    ),
    http.get("*/v1/orgs/:organizationSlug/jobs/:jobId/assignable-owners", () =>
      HttpResponse.json({ members: [] }),
    ),
    http.get("*/v1/orgs/:organizationSlug/projects/:projectId/issue-sheet/assignable-members", () =>
      HttpResponse.json({ members: [] }),
    ),
    http.get("*/v1/orgs/:organizationSlug/projects/:projectId/issue-sheet", () =>
      HttpResponse.json({ issues: [], total: 0 }),
    ),
    http.post("*/v1/orgs/:organizationSlug/jobs/:jobId/accept", () =>
      HttpResponse.json({ job: { id: job.id, ownerUserId: reader } }),
    ),
    http.post("*/v1/orgs/:organizationSlug/jobs/:jobId/decline", () =>
      HttpResponse.json({ job: { id: job.id, ownerUserId: null } }),
    ),
  ];
}

/** A task's page when it was given to the reader, and how managers see the answers. */
const meta = {
  title: "App/Project/Jobs/Accept or decline",
  component: NativeJobDetailContent,
  decorators: [
    (Story) => (
      <AppShellStoreProvider defaultNavigationGroups={[]}>
        <Box padding="3u">
          <Story />
        </Box>
      </AppShellStoreProvider>
    ),
  ],
  parameters: {
    layout: "fullscreen",
    nextjs: { appDirectory: true },
    msw: { handlers: handlers(offeredTask) },
  },
  args: {
    jobId: offeredTask.id,
    organizationSlug: "acme",
    projectId: offeredTask.projectId!,
    currentUserId: reader,
    taskOwnerOnly: true,
    canMarkOwnTaskDone: true,
  },
} satisfies Meta<typeof NativeJobDetailContent>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Offered: Story = {
  play: async () => {
    await expect(await screen.findByRole("button", { name: "Accept" })).toBeVisible();
    await expect(screen.getByRole("button", { name: "Decline" })).toBeVisible();
  },
};

export const Declining: Story = {
  play: async () => {
    await userEvent.click(await screen.findByRole("button", { name: "Decline" }));
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(dialog).toBeVisible());
    await userEvent.type(within(dialog).getByRole("textbox"), "On holiday until Monday");
  },
};

const failing = (path: string) =>
  http.post(`*/v1/orgs/:organizationSlug/jobs/:jobId/${path}`, () =>
    HttpResponse.json({ error: "job_not_found", message: "Job not found" }, { status: 404 }),
  );

export const AcceptedTooLate: Story = {
  parameters: { msw: { handlers: [failing("accept"), ...handlers(offeredTask)] } },
  play: async () => {
    await userEvent.click(await screen.findByRole("button", { name: "Accept" }));
    await expect(
      (await screen.findByText("Couldn't accept this job")).closest("[role=alert]"),
    ).toBeVisible();
  },
};

/** For a manager: a field of the side panel that did not save, and a job that did not cancel. */
export const ChangesNotSaved: Story = {
  parameters: {
    msw: {
      handlers: [
        http.put("*/v1/orgs/:organizationSlug/jobs/:jobId/urgent", () => HttpResponse.error()),
        http.patch("*/orgs/:organizationSlug/jobs/:jobId", () =>
          HttpResponse.json({ error: "internal" }, { status: 500 }),
        ),
        ...handlers(offeredTask),
      ],
    },
  },
  args: {
    currentUserId: "user_mia",
    taskOwnerOnly: false,
    canEditJobFields: true,
    canManageAnyJobs: true,
  },
  play: async () => {
    await userEvent.click(await screen.findByRole("button", { name: "Mark as urgent" }));
    await expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't change the urgent mark",
    );
    await userEvent.type(screen.getByRole("textbox", { name: /title/i }), " page");
    await userEvent.tab();
    await waitFor(() => expect(screen.getAllByRole("alert")).toHaveLength(2));
  },
};

const acceptedTask: JobDetailRecord = {
  ...offeredTask,
  ownerAcceptedAt: "2026-06-10T09:00:00.000Z",
  doneChecks: { untranslatedStrings: 3, mustFixFindings: 1, openQueries: 2 },
  laterOpenJobCount: 1,
  nextJobs: [
    {
      id: "job_publish_checkout",
      title: "Final check of the checkout",
      taskStep: "proofread",
      status: "queued",
      assigneeType: "user",
      ownerUserId: "user_mia",
      ownerName: "Mia Chen",
    },
  ],
};

const openQuery = {
  id: "query_1",
  title: "Is “Cart” formal on this page?",
  status: "open",
  assigneeUserId: "user_mia",
  assignee: "Mia Chen",
};

/** What stops the reader from finishing, and who waits for it. */
export const WorkLeft: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get("*/v1/orgs/:organizationSlug/projects/:projectId/issue-sheet", () =>
          HttpResponse.json({
            issues: [
              openQuery,
              {
                ...openQuery,
                id: "query_2",
                title: "Can “Hold my order” be shorter?",
                assigneeUserId: null,
                assignee: null,
              },
            ],
            total: 2,
          }),
        ),
        http.get("*/v1/orgs/:organizationSlug/jobs/:jobId/assignable-owners", () =>
          HttpResponse.json({
            members: [
              {
                userId: reader,
                workosUserId: "workos_ana",
                email: "ana@example.com",
                displayName: "Ana Ruiz",
                avatarUrl: null,
                isCurrentUser: true,
              },
            ],
          }),
        ),
        http.get("*/v1/orgs/:organizationSlug/jobs/:jobId/manager-note", () =>
          HttpResponse.json({ note: { text: "", version: 0, updatedAt: null, updatedBy: null } }),
        ),
        http.get("*/v1/orgs/:organizationSlug/jobs/:jobId/quality-samples", () =>
          HttpResponse.json({
            samples: [],
            choices: [],
            reviewers: [],
            translator: null,
            canManage: false,
          }),
        ),
        ...handlers(acceptedTask),
      ],
    },
  },
  args: { taskOwnerOnly: false, canEditJobFields: true, canManageAnyJobs: true },
  play: async () => {
    const panel = await screen.findByRole("region", { name: /job|status/i });
    await expect(await within(panel).findByText("Needs you")).toBeVisible();
    await waitFor(() =>
      expect(within(panel).getByRole("link", { name: openQuery.title })).toBeVisible(),
    );
    await expect(within(panel).getByRole("link", { name: "3 left" })).toHaveAttribute(
      "href",
      expect.stringContaining("queueFilter=untranslated"),
    );
    await expect(screen.queryByText("2 queries are still open")).toBeNull();
  },
};

const declinedTask: JobDetailRecord = {
  ...offeredTask,
  ownerUserId: null,
  declinedBy: [
    {
      userId: "user_ana",
      name: "Ana Ruiz",
      reason: "On holiday until Monday",
      declinedAt: "2026-06-08T09:00:00.000Z",
    },
    {
      userId: "user_ben",
      name: "Ben Okafor",
      reason: null,
      declinedAt: "2026-06-07T09:00:00.000Z",
    },
  ],
};

/** For a manager: nobody has the task, two people declined it, and one said why. */
export const DeclinedForManager: Story = {
  parameters: { msw: { handlers: handlers(declinedTask) } },
  args: {
    currentUserId: "user_mia",
    taskOwnerOnly: false,
    canEditJobFields: true,
    canManageAnyJobs: true,
  },
  play: async () => {
    await expect(await screen.findByText("Ana Ruiz: On holiday until Monday")).toBeVisible();
    await expect(screen.getByText("Ben Okafor")).toBeVisible();
    // A manager edits the title in a field, and the page still has its heading.
    await expect(
      screen.getByRole("heading", { level: 1, name: "Proofread the checkout" }),
    ).toBeInTheDocument();
  },
};

const managerArgs = {
  currentUserId: "user_mia",
  taskOwnerOnly: false,
  canEditJobFields: true,
  canManageAnyJobs: true,
};

/** For a manager: a field of the side panel says it saved, and the page's buttons what they did. */
export const ChangesSaved: Story = {
  parameters: {
    msw: {
      handlers: [
        http.put("*/v1/orgs/:organizationSlug/jobs/:jobId/urgent", () =>
          HttpResponse.json({ job: { ...offeredTask, urgent: true } }),
        ),
        http.post("*/v1/orgs/:organizationSlug/jobs/:jobId/cancel", () =>
          HttpResponse.json({
            job: { ...offeredTask, urgent: true, status: "cancelled" },
            cancelledLaterJobIds: ["job_review"],
          }),
        ),
        ...handlers(offeredTask),
      ],
    },
  },
  args: managerArgs,
  play: async () => {
    await userEvent.click(await screen.findByRole("button", { name: "Mark as urgent" }));
    await waitFor(() => expect(screen.getByText("Saved")).toBeVisible());

    await userEvent.click(screen.getByRole("button", { name: "More job actions" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Cancel job" }));
    const dialog = await screen.findByRole("alertdialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel job" }));
    await waitFor(() => expect(screen.getByText("Job cancelled, with 1 later job")).toBeVisible());
    await expect(document.querySelector("[data-sonner-toast]")).toBeNull();
  },
};
