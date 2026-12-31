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
import { observer } from "mobx-react-lite";
import { useState } from "react";
import { http, HttpResponse } from "msw";
import { expect, fn, screen, waitFor, within } from "storybook/test";

import { AppShellSessionProvider } from "@/components/app-shell/store/app-shell-session-context";
import {
  customFieldValuesFixture,
  jobFieldsFixture,
} from "@/packages/custom-fields/defining-fields/custom-fields.fixture";
import { useFieldTableFixture } from "@/packages/custom-fields/listing-by-fields/field-table.fixture";

import { JOB_LIST_TABLE_ID } from "@/packages/jobs/tracking-jobs/job-list";
import {
  savedViewFixture,
  useMemorySavedViewsSource,
} from "@/packages/workspace/saving-views/saved-views.fixture";
import { useSavedViews } from "@/packages/workspace/saving-views/use-saved-views";

import { type JobRow } from "./job-row";
import { jobsListViewFormat } from "./jobs-list-url-state";
import { JobsPageStore } from "./jobs-page-store";
import { JobsPageView } from "./jobs-page-view";

const fixedNow = Date.UTC(2026, 5, 6, 12, 0, 0);

function iso(offsetMs: number) {
  return new Date(fixedNow + offsetMs).toISOString();
}

function createJob(overrides: Partial<JobRow>): JobRow {
  return {
    id: "job_001",
    projectId: "project_website",
    projectName: "Website",
    createdByUserId: "user_001",
    kind: "translation",
    type: "file",
    status: "running",
    createdAt: iso(-3_600_000),
    updatedAt: iso(-600_000),
    completedAt: null,
    workflowRunId: null,
    lastError: null,
    inputPayload: { sourceFileId: "marketing/home.json" },
    outcomeKind: null,
    outcomePayload: null,
    reviewCriteria: null,
    reviewTargetLocale: null,
    syncConnectorKind: null,
    syncDirection: null,
    assetType: null,
    assetOperation: null,
    externalProviderKind: "crowdin",
    externalTaskId: "CR-1204",
    externalStatus: "in_progress",
    externalTitle: "Translate marketing homepage",
    externalDueDate: iso(86_400_000),
    externalTargetLocales: ["fr-FR", "de-DE"],
    externalAssignedUsers: ["Mina", "Otto"],
    externalSyncState: "synced",
    ...overrides,
  };
}

const tmsJobs: JobRow[] = [
  createJob({ id: "job_translate_homepage", status: "running" }),
  createJob({
    id: "job_review_checkout",
    kind: "review",
    type: null,
    status: "waiting_for_review",
    externalTitle: "Review checkout strings",
    externalTaskId: "CR-1205",
    externalTargetLocales: ["ja-JP"],
    externalAssignedUsers: ["Aiko"],
    externalDueDate: iso(172_800_000),
    updatedAt: iso(-1_800_000),
  }),
];

const nativeJobs: JobRow[] = [
  createJob({
    id: "job_sync_mobile",
    kind: "sync",
    type: null,
    status: "succeeded",
    projectId: "project_mobile",
    projectName: "Mobile app",
    externalProviderKind: null,
    externalTaskId: null,
    externalTitle: null,
    externalTargetLocales: null,
    externalAssignedUsers: null,
    syncConnectorKind: "crowdin",
    syncDirection: "pull",
    updatedAt: iso(-7_200_000),
  }),
];

const meta = {
  title: "App/Jobs/Page",
  component: JobsPageView,
  parameters: {
    layout: "fullscreen",
  },
} satisfies Meta<typeof JobsPageView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WorkspaceJobs: Story = {
  args: {
    organizationSlug: "acme",
    nativeJobs,
    tmsJobs,
    hasActiveTmsConnection: true,
    isNativeLoading: false,
    isTmsLoading: false,
    now: fixedNow,
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await expect(await canvas.findByRole("heading", { name: "Jobs" })).toBeInTheDocument();
    await expect(await canvas.findByRole("button", { name: "Filter" })).toBeInTheDocument();
    await userEvent.click(await canvas.findByRole("button", { name: "TMS" }));
    await expect(await canvas.findByText("Translate marketing homepage")).toBeInTheDocument();
    await expect((await canvas.findAllByText("Running")).length).toBeGreaterThan(0);
    await expect((await canvas.findAllByText("Needs review")).length).toBeGreaterThan(0);
    await expect(canvasElement.querySelector("table")).not.toBeNull();

    const filter = await canvas.findByRole("button", { name: "Filter" });
    await userEvent.click(filter);
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await body.findByRole("menuitem", { name: "Status" }));
    await userEvent.click(await body.findByRole("menuitemradio", { name: "Running" }));
    await expect(
      await canvas.findByRole("button", { name: "Status: Running. Change" }),
    ).toBeInTheDocument();
    await userEvent.keyboard("{Escape}{Escape}");
    await expect(filter).toHaveFocus();
  },
};

function nativeFileJob(id: string, locale: string, overrides: Partial<JobRow> = {}): JobRow {
  return createJob({
    id,
    status: "succeeded",
    projectName: "Hyperlocalise website",
    externalProviderKind: null,
    externalTaskId: null,
    externalTitle: null,
    externalStatus: null,
    externalTargetLocales: null,
    externalAssignedUsers: null,
    externalDueDate: null,
    inputPayload: {
      sourceFileId: "file_en_us",
      targetLocales: [locale],
      metadata: { title: "en-US.json · 2026-06-05 11:03" },
    },
    createdAt: iso(-86_400_000),
    updatedAt: iso(-86_000_000),
    completedAt: iso(-86_000_000),
    ...overrides,
  });
}

export const FilteredJobs: Story = {
  args: { ...WorkspaceJobs.args, statusFilter: "waiting_for_review", onStatusFilterChange: fn() },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "TMS" }));
    await expect(
      await canvas.findByRole("button", { name: /^Status: .*Change$/ }),
    ).toBeInTheDocument();
    const page = within(document.body);
    await userEvent.click(canvas.getByRole("button", { name: "Filter 1" }));
    await userEvent.click(await page.findByRole("menuitem", { name: /^Status/ }));
    await expect(await page.findByRole("menuitemradio", { name: "Failed" })).toBeInTheDocument();
  },
};

export const MyJobs: Story = {
  args: {
    organizationSlug: "acme",
    scope: "personal",
    assignedNativeJobs: [],
    createdNativeJobs: [
      nativeFileJob("job_failed_pricing", "de-DE", {
        status: "failed",
        lastError: "Provider timed out",
        externalDueDate: iso(-3_600_000),
        inputPayload: {
          sourceFileId: "file_pricing",
          targetLocales: ["de-DE"],
          metadata: { title: "Pricing page" },
        },
        updatedAt: iso(-1_800_000),
      }),
      nativeFileJob("job_running_blog", "fr-FR", {
        status: "running",
        inputPayload: {
          sourceFileId: "file_blog",
          targetLocales: ["fr-FR"],
          metadata: { title: "what-the-eu-ai-act-means.md" },
        },
        updatedAt: iso(-300_000),
      }),
      nativeFileJob("job_it", "it-IT"),
      nativeFileJob("job_es", "es-ES"),
      nativeFileJob("job_pt", "pt-BR"),
    ],
    nativeJobs: [],
    tmsJobs: [
      createJob({
        id: "ext:crowdin:902807:6",
        projectId: "ext:crowdin:902807",
        projectName: "HL-Test",
        status: "queued",
        externalTitle: "TEst",
        externalTaskId: "6",
        externalTargetLocales: ["vi"],
        externalDueDate: null,
        updatedAt: iso(-150 * 86_400_000),
      }),
    ],
    hasActiveTmsConnection: true,
    isNativeLoading: false,
    isTmsLoading: false,
    now: fixedNow,
  },
  play: async ({ canvas, userEvent }) => {
    // Only an idle provider task is assigned, so the page opens on the jobs you created.
    await expect(canvas.getByRole("button", { name: /Created by me/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(canvas.getByRole("region", { name: "Needs your attention" })).toBeInTheDocument();
    await expect(canvas.getByText("View error")).toBeInTheDocument();
    await expect(canvas.queryByText("en-US.json")).toBeNull();

    await userEvent.click(canvas.getByRole("button", { name: /^Done/ }));
    await expect(canvas.getByText("en-US.json")).toBeInTheDocument();
    await expect(canvas.getByText(/3 jobs/)).toBeInTheDocument();

    await userEvent.click(canvas.getByRole("button", { name: /Assigned to me/ }));
    await expect(canvas.getByRole("region", { name: "No recent activity" })).toBeInTheDocument();
  },
};

export const MyJobsAllDone: Story = {
  args: {
    ...MyJobs.args,
    createdNativeJobs: [nativeFileJob("job_it", "it-IT"), nativeFileJob("job_es", "es-ES")],
    tmsJobs: [],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("You're all caught up")).toBeInTheDocument();
    await expect(canvas.getByRole("region", { name: "Done" })).toBeInTheDocument();
  },
};

export const MyJobsNothingYet: Story = {
  args: { ...MyJobs.args, createdNativeJobs: [], tmsJobs: [] },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Nothing is assigned to you yet.")).toBeInTheDocument();
  },
};

export const ProjectJobs: Story = {
  args: {
    organizationSlug: "acme",
    projectId: "project_website",
    isProviderProjectScope: true,
    nativeJobs: [],
    tmsJobs: tmsJobs.slice(0, 2),
    hasActiveTmsConnection: true,
    isNativeLoading: false,
    isTmsLoading: false,
    now: fixedNow,
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Display options" }));
    const body = within(document.body);
    await userEvent.click(await body.findByRole("radio", { name: "Row" }));
    await expect(body.getByRole("radio", { name: "Board" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await expect(canvas.getAllByRole("link", { name: "Open editor" }).length).toBeGreaterThan(0);
    await expect(canvas.getAllByRole("columnheader", { name: "Job" }).length).toBeGreaterThan(0);
  },
};

const boardJobs: JobRow[] = [
  createJob({
    id: "job_queued_legal",
    status: "queued",
    externalTitle: "Translate legal terms update",
    externalTaskId: "CR-1210",
    externalTargetLocales: ["fr-FR", "de-DE", "es-ES", "it-IT", "pt-BR"],
    externalAssignedUsers: ["Lena Fischer"],
    externalDueDate: iso(5 * 86_400_000),
  }),
  createJob({
    id: "job_queued_undated",
    status: "queued",
    externalTitle: "Localize onboarding emails",
    externalTaskId: "CR-1211",
    externalTargetLocales: ["ja-JP"],
    externalAssignedUsers: null,
    externalDueDate: null,
  }),
  ...tmsJobs,
  createJob({
    id: "job_running_overdue",
    status: "running",
    externalTitle: "Pricing page refresh for Q3 launch campaign across all regions",
    externalTaskId: "CR-1199",
    externalTargetLocales: ["ko-KR", "zh-CN"],
    externalAssignedUsers: ["Jun", "Mei", "Sora"],
    externalDueDate: iso(-2 * 86_400_000),
  }),
  createJob({
    id: "job_review_soon",
    kind: "review",
    type: null,
    status: "waiting_for_review",
    externalTitle: "Review release notes 4.2",
    externalTaskId: "CR-1207",
    externalTargetLocales: ["nl-NL"],
    externalAssignedUsers: ["Daan"],
    externalDueDate: iso(3 * 3_600_000),
  }),
  createJob({
    id: "job_failed_agent",
    status: "failed",
    assigneeType: "agent",
    externalTitle: "Translate help center articles",
    externalTaskId: "CR-1190",
    externalTargetLocales: ["th-TH", "vi-VN"],
    externalAssignedUsers: null,
    lastError: "provider rate limit exceeded while uploading translations",
    externalDueDate: iso(86_400_000),
  }),
  ...Array.from({ length: 3 }, (_, index) =>
    createJob({
      id: `job_done_${index}`,
      status: "succeeded",
      externalTitle: `Translate blog post #${index + 41}`,
      externalTaskId: `CR-11${70 + index}`,
      externalTargetLocales: ["fr-FR"],
      externalAssignedUsers: ["Mina"],
      externalDueDate: iso(-(index + 1) * 86_400_000),
      completedAt: iso(-(index + 1) * 3_600_000),
    }),
  ),
  createJob({
    id: "job_cancelled",
    status: "cancelled",
    externalTitle: "Translate deprecated FAQ",
    externalTaskId: "CR-1150",
  }),
];

export const ProjectJobsKanban: Story = {
  args: {
    organizationSlug: "acme",
    projectId: "project_website",
    isProviderProjectScope: true,
    nativeJobs: [],
    tmsJobs: boardJobs,
    hasActiveTmsConnection: true,
    isNativeLoading: false,
    isTmsLoading: false,
    now: fixedNow,
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Display options" }));
    await userEvent.click(await within(document.body).findByRole("radio", { name: "Board" }));
    await userEvent.keyboard("{Escape}");
    await expect(canvas.getByRole("region", { name: "Queued, 2 jobs" })).toBeInTheDocument();
    await expect(canvas.getByRole("region", { name: "Failed, 1 job" })).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: /Cancelled$/ })).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Filter" })).toBeNull();
  },
};

export const Loading: Story = {
  args: {
    organizationSlug: "acme",
    nativeJobs: [],
    tmsJobs: [],
    hasActiveTmsConnection: true,
    isNativeLoading: true,
    isTmsLoading: true,
    now: fixedNow,
  },
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByRole("heading", { name: "Jobs" })).toBeInTheDocument();
    await expect(canvasElement.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(
      0,
    );
  },
};

export const Empty: Story = {
  args: {
    organizationSlug: "acme",
    nativeJobs: [],
    tmsJobs: [],
    hasActiveTmsConnection: true,
    isNativeLoading: false,
    isTmsLoading: false,
    now: fixedNow,
  },
};

export const GeneralError: Story = {
  args: {
    organizationSlug: "acme",
    nativeJobs,
    tmsJobs,
    hasActiveTmsConnection: true,
    isNativeLoading: false,
    isTmsLoading: false,
    nativeError: new Error("The jobs API returned a 500."),
    now: fixedNow,
  },
};

export const TmsConnectionRequired: Story = {
  args: {
    organizationSlug: "acme",
    nativeJobs: [],
    tmsJobs: [],
    hasActiveTmsConnection: true,
    isNativeLoading: false,
    isTmsLoading: false,
    tmsError: new Error("Crowdin needs a user connection."),
    renderError: ({ error }) => (
      <div>
        <p className="text-sm font-medium text-destructive">
          Connect Crowdin to view provider jobs.
        </p>
        {error instanceof Error ? (
          <p className="mt-1 text-xs text-muted-foreground">{error.message}</p>
        ) : null}
      </div>
    ),
    now: fixedNow,
  },
};

export const SelectedRows: Story = {
  args: {
    organizationSlug: "acme",
    canManageJobs: true,
    nativeJobs: ["de-DE", "fr-FR", "ja-JP", "vi-VN"].map((locale, index) =>
      nativeFileJob(`job_selected_${locale}`, locale, {
        status: index === 0 ? "succeeded" : "running",
        completedAt: null,
      }),
    ),
    isNativeLoading: false,
    now: fixedNow,
  },
  render: function SelectedRowsPage(args) {
    const [pageStore] = useState(() => new JobsPageStore(undefined, new URLSearchParams()));
    return <JobsPageView {...args} pageStore={pageStore} />;
  },
  play: async ({ canvas, userEvent }) => {
    // The first checkbox selects the whole day.
    const rows = await canvas.findAllByRole("checkbox");
    await userEvent.click(rows[1]!);
    await userEvent.keyboard("{Shift>}");
    await userEvent.click(rows[3]!);
    await userEvent.keyboard("{/Shift}");
    const bar = within(canvas.getByRole("toolbar", { name: "Actions for selected rows" }));
    await expect(bar.getByText("3 selected")).toBeInTheDocument();
  },
};

/** The question names every job that goes, with its languages, and says which ones stay. */
export const DeleteSelected: Story = {
  ...SelectedRows,
  args: {
    ...SelectedRows.args,
    nativeJobs: ["de-DE", "fr-FR", "ja-JP", "vi-VN"].map((locale, index) =>
      nativeFileJob(`job_selected_${locale}`, locale, {
        status: index === 2 ? "running" : "succeeded",
        completedAt: null,
      }),
    ),
  },
  play: async ({ canvas, userEvent }) => {
    for (const box of await canvas.findAllByRole("checkbox", { name: /^Select (?!all)/ })) {
      if (box.getAttribute("aria-checked") !== "true") await userEvent.click(box);
    }
    const bar = within(canvas.getByRole("toolbar", { name: "Actions for selected rows" }));
    await userEvent.click(bar.getByRole("button", { name: "Delete" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Delete 3 jobs?" });
    await expect(within(dialog).getAllByRole("listitem")).toHaveLength(3);
    await expect(within(dialog).getByText(/^1 job stays/)).toBeInTheDocument();
    await waitFor(() => expect(dialog).toBeVisible());
  },
};

/** Nothing changed, so the rows stay selected and the bar says why. */
export const SelectedRowsNotUpdated: Story = {
  ...SelectedRows,
  parameters: {
    msw: {
      handlers: [
        http.post("*/v1/orgs/:organizationSlug/jobs/bulk", () =>
          HttpResponse.json(
            { error: "internal", message: "The server is busy. Try again in a minute." },
            { status: 500 },
          ),
        ),
      ],
    },
  },
  play: async (context) => {
    await SelectedRows.play?.(context);
    const { canvas, userEvent } = context;
    const bar = within(canvas.getByRole("toolbar", { name: "Actions for selected rows" }));
    await userEvent.click(bar.getByRole("button", { name: "Urgent" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Mark as urgent" }));
    await expect(await bar.findByRole("alert")).toHaveTextContent(
      "Couldn't update the selected jobs",
    );
  },
};

/** Two jobs changed and one could not: the bar says so, and the one left stays selected. */
export const SelectedRowsPartlyUpdated: Story = {
  ...SelectedRows,
  parameters: {
    msw: {
      handlers: [
        http.post("*/v1/orgs/:organizationSlug/jobs/bulk", async ({ request }) => {
          const { jobIds } = (await request.json()) as { jobIds: string[] };
          return HttpResponse.json({
            jobs: jobIds.map((id, index) =>
              index === 0
                ? { id, outcome: "failed", error: "job_action_unavailable" }
                : { id, outcome: "updated" },
            ),
          });
        }),
      ],
    },
  },
  play: async (context) => {
    await SelectedRows.play?.(context);
    const { canvas, userEvent } = context;
    const bar = within(canvas.getByRole("toolbar", { name: "Actions for selected rows" }));
    await userEvent.click(bar.getByRole("button", { name: "Urgent" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Mark as urgent" }));
    await waitFor(() => expect(bar.getByText("2 jobs updated")).toBeVisible());
    await expect(bar.getByText(/couldn't take this change and is still selected/)).toBeVisible();
    await expect(bar.getByText("1 selected")).toBeVisible();
  },
};

/** The workspace's own fields are columns, which people fill in down the list. */
export const JobFields: Story = {
  args: {
    ...SelectedRows.args,
    nativeJobs: ["de-DE", "fr-FR", "ja-JP", "vi-VN"].map((locale, index) =>
      nativeFileJob(`job_selected_${locale}`, locale, {
        status: index === 0 ? "succeeded" : "running",
        completedAt: null,
        customFieldValues: index % 2 === 0 ? customFieldValuesFixture : {},
      }),
    ),
  },
  render: function JobFieldsPage(args) {
    const [pageStore] = useState(
      () => new JobsPageStore(undefined, new URLSearchParams({ view: "table" })),
    );
    const table = useFieldTableFixture(
      args.nativeJobs.map((job) => ({
        id: job.id,
        name: job.id,
        values: job.customFieldValues ?? {},
        editable: true,
        job,
      })),
      { fields: jobFieldsFixture },
    );
    return (
      <AppShellSessionProvider
        canDeleteQueries={false}
        canManageJobs
        currentUser={{ name: "Mina Tran", email: "mina@example.com", avatarUrl: null }}
      >
        <JobsPageView
          {...args}
          pageStore={pageStore}
          nativeJobs={table.rows.map((row) => ({ ...row.job, customFieldValues: row.values }))}
          fieldTable={{
            ...table.data,
            isUseful: true,
            setMany: async (ids, field, value) => table.setMany(ids, field, value),
            notice: null,
            dialogs: null,
          }}
        />
      </AppShellSessionProvider>
    );
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Display options" }));
    await userEvent.click(await within(document.body).findByRole("radio", { name: "Table" }));
    await userEvent.keyboard("{Escape}");
    await expect(await canvas.findByRole("columnheader", { name: "PO number" })).toBeVisible();
  },
};

const JobsWithSavedViews = observer(function JobsWithSavedViews(
  args: Parameters<typeof JobsPageView>[0],
) {
  const [pageStore] = useState(() => new JobsPageStore(undefined, new URLSearchParams()));
  const savedViews = useSavedViews({
    source: useMemorySavedViewsSource([
      savedViewFixture({
        id: "planning",
        name: "Planning",
        icon: { type: "icon", name: "calendar", color: "sky" },
        state: {
          status: "running",
          columns: { order: ["due", "assignees"], widths: {}, hidden: ["updated", "project"] },
        },
      }),
    ]),
    format: jobsListViewFormat("workspace"),
    state: pageStore.shownState,
    onOpen: (state) => pageStore.openView(state),
    tableId: JOB_LIST_TABLE_ID,
  });
  return <JobsPageView {...args} pageStore={pageStore} savedViews={savedViews} />;
});

/** A saved view has its own columns. The usual ones are back when it closes. */
export const SavedViewWithColumns: Story = {
  args: SelectedRows.args,
  render: (args) => <JobsWithSavedViews {...args} />,
  play: async ({ canvas, canvasElement, userEvent }) => {
    const headings = () =>
      [...canvasElement.querySelectorAll("thead th")].map((heading) => heading.textContent?.trim());
    await canvas.findByRole("columnheader", { name: /Updated/ });
    const usual = headings();

    await userEvent.click(canvas.getByRole("button", { name: "Planning" }));
    await waitFor(() =>
      expect(canvas.queryByRole("columnheader", { name: /Updated/ })).not.toBeInTheDocument(),
    );
    await expect(headings().join()).toMatch(/Due.*Assigned to/);

    // A change belongs to the view, which now offers to save it.
    await userEvent.click(canvas.getByRole("button", { name: "Columns" }));
    await userEvent.click(await screen.findByRole("menuitemcheckbox", { name: "Languages" }));
    await userEvent.keyboard("{Escape}");
    await expect(
      await canvas.findByRole("button", { name: /^Planning ?, changed$/ }),
    ).toBeVisible();

    await userEvent.click(canvas.getByRole("button", { name: "Remove Status filter" }));
    await waitFor(() => expect(headings()).toEqual(usual));
  },
};
