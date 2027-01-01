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
import { CoinsIcon } from "@phosphor-icons/react";
import { JobAiCredit } from "@/packages/jobs/viewing-jobs/job-ai-credit";
import { IssueAssigneeMenu } from "@/packages/queries/tracking-queries/issue-assignee-menu";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import Link from "next/link";
import { expect, userEvent, within, waitFor, screen } from "storybook/test";
import { ArrowClockwiseIcon, ProhibitIcon, StopCircleIcon } from "@phosphor-icons/react/ssr";

import type { ProjectFileRecord } from "@/api/routes/project/project.schema";
import { WorkspaceTaskReport } from "@/components/reports/workspace-task-report";
import { reportsMswHandlers } from "@/components/reports/reports-msw-handlers";
import { Button } from "@/components/ui/button";
import type { IntlShape } from "react-intl";

import { getIntlShape } from "@/lib/app-i18n/intl";
import { buildJobContentEditorHref } from "@/lib/projects/job-content-editor-routing";
import { readJobFailureDetails } from "@/lib/projects/jobs/job-failure-details";

import { JobComments } from "@/packages/jobs/discussing-jobs/job-comments";
import {
  jobCommentActionsFixture,
  jobCommentsFixture,
} from "@/packages/jobs/discussing-jobs/job-comments.fixture";
import { JobManagerNote } from "@/packages/jobs/editing-jobs/job-manager-note";
import { JobDescriptionField } from "@/packages/jobs/editing-jobs/job-description-field";
import {
  createLiveCrowdinJobComments,
  createLiveCrowdinJobDetail,
  createNativeJobDetail,
  createProviderBackedJobDetail,
  toProviderBackedJobFields,
} from "./job-detail.fixture";
import {
  jobDetailTaskLayoutFromLiveJob,
  jobDetailTaskLayoutFromRecord,
} from "./job-detail-layout-helpers";
import { CrowdinJobAssigneesField } from "./crowdin-job-assignees-field";
import { JobDueDateInput } from "@/packages/jobs/editing-jobs/job-due-date-input";
import { buildJobActivity } from "@/packages/jobs/following-jobs/job-activity";
import { JobActivityView } from "@/packages/jobs/following-jobs/job-activity-view";
import {
  JobAgentStatusPanel,
  AGENT_JOB_PANEL_PROPERTY_IDS,
} from "@/packages/jobs/following-jobs/job-agent-status-panel";
import {
  timedOutJobEvents,
  JOB_ACTIVITY_FIXTURE_START,
} from "@/packages/jobs/following-jobs/job-activity.fixture";
import { AppShellStoryFrame } from "@/components/app-shell/app-shell.stories.fixture";
import { JobActions } from "@/packages/jobs/completing-jobs/job-actions";
import { JobTmsActions } from "@/packages/jobs/viewing-jobs/job-tms-actions";
import { JobDetailTaskView } from "@/packages/jobs/viewing-jobs/job-detail-task-view";
import type { JobDetailRecord } from "./job-detail-types";
import { JobFailureNotice } from "@/packages/jobs/following-jobs/job-failure-notice";
import { JobProviderDetailSection } from "./job-provider-detail-section";
import { NativeJobSourceFilesSection } from "./native-job-detail-helpers";
import { WorkspaceJobSourceFiles } from "./tms/workspace-job-source-files";

const meta = {
  title: "App/Project/Jobs/Detail",
  component: JobDetailTaskView,
  decorators: [
    (Story) => (
      <AppShellStoryFrame>
        <Story />
      </AppShellStoryFrame>
    ),
  ],
  parameters: {
    layout: "fullscreen",
    nextjs: { appDirectory: true },
    msw: { handlers: reportsMswHandlers },
  },
} satisfies Meta<typeof JobDetailTaskView>;

export default meta;
type Story = StoryObj<typeof meta>;

const organizationSlug = "acme";
const projectId = "project_website";
const storyIntl = getIntlShape("en") as IntlShape;

const nativeJob = createNativeJobDetail();
const failedJob = createNativeJobDetail({
  assigneeType: "agent",
  ownerUserId: null,
  status: "failed",
  lastError: "Translation provider timed out after 120 seconds.",
  outcomePayload: {
    code: "file_translation_failed",
    message: "Translation provider timed out after 120 seconds.",
    failedLocales: ["ja-JP", "ko-KR"],
  },
});
const syncedJob = createProviderBackedJobDetail();
const syncedJobFields = toProviderBackedJobFields(syncedJob);
const liveJob = createLiveCrowdinJobDetail();
const liveJobContentEditorHref = buildJobContentEditorHref(organizationSlug, projectId, liveJob);

const liveSourceFiles: ProjectFileRecord[] = [
  {
    origin: "provider",
    sourcePath: "marketing/home.json",
    sourceHash: null,
    commitSha: null,
    workflowRunId: null,
    uploadedAt: "2026-06-06T11:50:00.000Z",
    storedFileId: null,
    metadata: {},
    filename: "home.json",
    byteSize: null,
    provider: {
      kind: "crowdin",
      resourceType: "file",
      externalProjectId: "project_website",
      externalResourceId: "file_home_json",
      externalUrl: "https://crowdin.example/project/files/home.json",
      syncState: "synced",
      sourceLocale: "en",
      targetLocales: ["fr-FR", "de-DE"],
      localeReadiness: {
        "fr-FR": { translationProgress: 68, approvalProgress: 24 },
        "de-DE": { translationProgress: 52, approvalProgress: 10 },
      },
      revision: "18",
      format: "json",
      lastSyncedAt: "2026-06-06T11:50:00.000Z",
    },
    latestJob: null,
  },
];

function syncedProviderMain() {
  return (
    <JobProviderDetailSection
      job={syncedJobFields}
      jobId={syncedJob.id}
      organizationSlug={organizationSlug}
      projectId={projectId}
    />
  );
}

function taskViewArgsFromRecord(job: JobDetailRecord) {
  const layout = jobDetailTaskLayoutFromRecord(job, storyIntl);
  return {
    jobId: job.id,
    isLoading: false,
    title: layout.title,
    metrics: layout.metrics,
    properties: layout.properties,
    secondaryProperties: layout.secondaryProperties,
  };
}

function taskViewArgsFromLiveJob(job: typeof liveJob) {
  const layout = jobDetailTaskLayoutFromLiveJob(job, storyIntl);
  return {
    jobId: job.id,
    isLoading: false,
    title: layout.title,
    metrics: layout.metrics,
    properties: layout.properties,
    secondaryProperties: layout.secondaryProperties,
  };
}

function liveCrowdinHeaderActions() {
  return (
    <JobTmsActions
      external={{ url: liveJob.externalUrl!, providerName: "Crowdin" }}
      editorLink={liveJobContentEditorHref ? <Link href={liveJobContentEditorHref} /> : undefined}
      onRefresh={() => {}}
    />
  );
}

function liveFilesSection() {
  return (
    <WorkspaceJobSourceFiles
      organizationSlug={organizationSlug}
      projectId={projectId}
      encodedJobId={liveJob.id}
      files={liveSourceFiles}
      highlightLocale="fr-FR"
    />
  );
}

function liveCommentsSection() {
  const comments = createLiveCrowdinJobComments();

  return (
    <ul className="divide-y divide-border rounded-md border border-border bg-card">
      {comments.map((comment) => (
        <li key={comment.id} className="px-3 py-3">
          <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-foreground">
            {comment.text}
          </p>
        </li>
      ))}
    </ul>
  );
}

export const RunningFileTranslation: Story = {
  args: {
    ...taskViewArgsFromRecord(nativeJob),
    renderFilesSection: () => (
      <NativeJobSourceFilesSection
        organizationSlug={organizationSlug}
        projectId={projectId}
        job={nativeJob}
      />
    ),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Properties")).toBeInTheDocument();
    await expect(canvas.getByText("Job type")).toBeInTheDocument();
    await expect(canvas.getByText("Running")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("tab", { name: "Files" }));
    await expect(
      within(await canvas.findByRole("tabpanel", { name: "Files" })).getByText("home.json"),
    ).toBeInTheDocument();
  },
};

export const FailedJob: Story = {
  args: {
    ...taskViewArgsFromRecord(failedJob),
    renderExtraMain: () => (
      <JobFailureNotice details={readJobFailureDetails(failedJob)} variant="failed" />
    ),
    renderFilesSection: () => (
      <NativeJobSourceFilesSection
        organizationSlug={organizationSlug}
        projectId={projectId}
        job={failedJob}
      />
    ),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Failed")).toBeInTheDocument();
    // The reason lives in the notice only, not repeated as a property row.
    await expect(canvas.queryByText("Failure reason")).not.toBeInTheDocument();
    await expect(canvas.queryByText("Progress")).not.toBeInTheDocument();
    await expect(
      canvas.getByText("Translation provider timed out after 120 seconds."),
    ).toBeInTheDocument();
    await expect(canvas.getByText(/^Unfinished languages:/)).toBeInTheDocument();
    await expect(canvas.getByText("This job failed")).toBeInTheDocument();
  },
};

const waitingForReviewJob = createNativeJobDetail({
  status: "waiting_for_review",
  kind: "review",
  type: null,
});

export const WaitingForReview: Story = {
  args: taskViewArgsFromRecord(waitingForReviewJob),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Needs review")).toBeInTheDocument();
  },
};

/** What a manager sees: the description says that everyone reads it, and the note that few do. */
export const NoteForManagers: Story = {
  args: {
    ...taskViewArgsFromRecord(waitingForReviewJob),
    description:
      "Translate the launch campaign strings for the marketing homepage refresh. Keep product names as they are.",
    canEditDescription: true,
    renderDescriptionField: ({ description, editable }) => (
      <JobDescriptionField maxLength={20_000} description={description} editable={editable} />
    ),
    managerNote: (
      <JobManagerNote
        note={{
          text: "The real deadline is Friday noon. Ana was told Thursday, because the last two deliveries were late.\n\nBudget is A$1,200 and the quote was A$1,140.",
          version: 1,
          updatedAt: new Date(Date.now() - 5 * 3_600_000).toISOString(),
          updatedBy: { userId: "mia", name: "Mia Tran" },
        }}
        maxLength={20_000}
        onSave={async () => "saved"}
      />
    ),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Everyone on this job sees this")).toBeVisible();
    await expect(canvas.getByText("Only managers see this")).toBeVisible();
  },
};

/** What the people on a job write to each other, a vendor included. */
export const Comments: Story = {
  args: {
    ...NoteForManagers.args,
    renderExtraMain: () => (
      <JobComments
        jobId={waitingForReviewJob.id}
        comments={jobCommentsFixture}
        actions={jobCommentActionsFixture()}
        showReaders
      />
    ),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "Comments" })).toBeVisible();
    await expect(canvas.getByText("Everyone on this job sees these")).toBeVisible();
  },
};

export const SyncedCrowdinFallback: Story = {
  args: {
    ...taskViewArgsFromRecord(syncedJob),
    description: "Translate the launch campaign strings.",
    renderDescriptionField: ({ description }) => (
      <JobDescriptionField
        maxLength={2048}
        description={description}
        editable={false}
        onSaveDescription={async (nextDescription) => nextDescription}
      />
    ),
    renderExtraMain: () => syncedProviderMain(),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Translate marketing homepage")).toBeInTheDocument();
    await expect(canvas.getByText("Properties")).toBeInTheDocument();
    await expect(canvas.queryByText("Provider Details")).not.toBeInTheDocument();
  },
};

export const LiveCrowdinTask: Story = {
  args: {
    ...taskViewArgsFromLiveJob(liveJob),
    headerActions: liveCrowdinHeaderActions(),
    description:
      "Translate the launch campaign strings for the marketing homepage refresh. Preserve product names, ICU placeholders, and analytics event keys exactly as written.",
    canEditDescription: true,
    renderDescriptionField: ({ description, editable }) => (
      <JobDescriptionField
        maxLength={2048}
        description={description}
        editable={editable}
        onSaveDescription={async (nextDescription) => nextDescription}
      />
    ),
    renderFilesSection: liveFilesSection,
    renderCommentsSection: liveCommentsSection,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Translate marketing homepage")).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: "Open editor" })).toBeInTheDocument();
    await expect(canvas.getByText("68% translated · 24% approved")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("tab", { name: "Files" }));
    await expect(
      within(await canvas.findByRole("tabpanel", { name: "Files" })).getByText("home.json"),
    ).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("tab", { name: "Comments" }));
    await expect(canvas.getByText(/preserve the product name casing/i)).toBeInTheDocument();
  },
};

const manyAssigneeNames = ["Ada", "Beau", "Cora", "Drew", "Eden"];
const manyAssigneesJob = createLiveCrowdinJobDetail({
  externalAssignedUsers: manyAssigneeNames,
});

export const ManyCrowdinAssignees: Story = {
  args: taskViewArgsFromLiveJob(manyAssigneesJob),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Ada")).toBeInTheDocument();
    await expect(canvas.getByText("+4")).toBeInTheDocument();
    await expect(canvas.queryByText("Eden")).not.toBeInTheDocument();
  },
};

export const CrowdinAssigneesPicker: Story = {
  args: {
    ...taskViewArgsFromLiveJob(manyAssigneesJob),
    properties: taskViewArgsFromLiveJob(manyAssigneesJob).properties.map((property) =>
      property.id === "assignees"
        ? {
            ...property,
            value: (
              <CrowdinJobAssigneesField
                organizationSlug={organizationSlug}
                encodedJobId="ext:crowdin:project_website:1204"
                projectId="ext:crowdin:7"
                selectedExternalUserIds={["1", "2", "3", "4", "5"]}
                fallbackLabels={manyAssigneeNames}
                queryKey={["story-crowdin-assignees"]}
              />
            ),
          }
        : property,
    ),
  },
  play: async ({ canvas }) => {
    const trigger = canvas.getByRole("button", { name: /Assignees:/ });
    await expect(trigger).toHaveTextContent("Ada");
    await expect(trigger).toHaveTextContent("+4");
    await expect(canvas.queryByText("Eden")).not.toBeInTheDocument();
  },
};

export const CommentsLoading: Story = {
  args: {
    ...taskViewArgsFromLiveJob(liveJob),
    renderFilesSection: liveFilesSection,
    renderCommentsSection: () => <p className="text-sm text-muted-foreground">Loading comments…</p>,
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("tab", { name: "Comments" }));
    await expect(canvas.getByText("Loading comments…")).toBeInTheDocument();
  },
};

export const Loading: Story = {
  args: {
    jobId: nativeJob.id,
    isLoading: true,
    properties: [],
  },
};

export const LoadError: Story = {
  args: {
    jobId: nativeJob.id,
    isLoading: false,
    error: "Failed to load job (404)",
    properties: [],
  },
};

const timeoutJob = createNativeJobDetail({
  assigneeType: "agent",
  ownerUserId: null,
  status: "failed",
  externalAssignedUsers: ["Agent"],
  sourcePath: "checkout.json",
  workflowRunId: "run-1",
  inputPayload: {
    targetLocales: ["fr-FR", "de-DE"],
    sourceLocale: "en",
    fileFormat: "json",
    sourceFileId: "checkout.json",
  },
  externalTitle: "Checkout UI · FR + DE",
  outcomePayload: { code: "timeout", failedLocales: ["de-DE"] },
  updatedAt: timedOutJobEvents.at(-1)!.createdAt,
});

const timedOutActivity = buildJobActivity(timedOutJobEvents, { jobStatus: "failed" });
const failedRun = timedOutActivity.at(-1);

function agentPanel(events: typeof timedOutJobEvents, jobStatus: string, label: string) {
  return (
    <JobAgentStatusPanel
      jobStatus={jobStatus}
      targetLocales={["fr-FR", "de-DE"]}
      laterOpenJobCount={1}
      activity={{
        items: buildJobActivity(events, { jobStatus }),
        isPrevious: false,
        loadFailed: false,
        now: JOB_ACTIVITY_FIXTURE_START + 240000,
      }}
      properties={{
        statusLabel: label,
        statusActions:
          jobStatus === "failed"
            ? [{ id: "retry", icon: ArrowClockwiseIcon, label: "Retry job", onSelect: () => {} }]
            : [
                { id: "cancel", icon: ProhibitIcon, label: "Cancel job", onSelect: () => {} },
                {
                  id: "mark-failed",
                  icon: StopCircleIcon,
                  label: "Mark as failed",
                  destructive: true,
                  onSelect: () => {},
                },
              ],
        assignee: {
          control: (
            <IssueAssigneeMenu
              value="agent"
              currentLabel="Hyperlocalise agent"
              currentIcon={<UnicornIcon className="size-4" />}
              members={[]}
              onChange={() => {}}
            />
          ),
        },
        dueDate: {
          control: <JobDueDateInput appearance="pill" dueAt={null} onSave={() => {}} />,
        },
      }}
    />
  );
}

/** The page leaves out the properties that the status panel already shows. */
function agentViewArgs(job: typeof timeoutJob) {
  const args = taskViewArgsFromRecord(job);
  return {
    ...args,
    properties: args.properties.filter(
      ({ id }) => !id || !AGENT_JOB_PANEL_PROPERTY_IDS.includes(id),
    ),
  };
}

export const AgentTimeline: Story = {
  args: {
    ...agentViewArgs(timeoutJob),
    statusPanel: agentPanel(timedOutJobEvents, "failed", "Failed"),
    renderReportSection: () => (
      <WorkspaceTaskReport
        organizationSlug={organizationSlug}
        jobId={timeoutJob.id}
        defaultStep="translation"
      />
    ),
    headerActions: <JobActions editorLink={<Link href="/editor" />} editorIsSecondary />,
    description:
      "Translate the checkout copy into French and German. Keep {amount} and {currency} unchanged.",
    renderDescriptionField: ({ description }) => (
      <JobDescriptionField maxLength={2048} description={description} editable />
    ),
    renderFilesSection: () => (
      <NativeJobSourceFilesSection
        organizationSlug={organizationSlug}
        projectId={projectId}
        job={timeoutJob}
      />
    ),
    renderExtraMain: () => (
      <>
        <JobFailureNotice
          details={readJobFailureDetails(timeoutJob)}
          showDetails={false}
          variant="failed"
          action={<Button size="sm">Retry job</Button>}
        />
        <JobActivityView
          items={timedOutActivity}
          explainedRunId={failedRun?.id}
          createdAt={new Date(JOB_ACTIVITY_FIXTURE_START - 120000).toISOString()}
          createdByName="Alex Morgan"
          resolveActorName={() => null}
          renderJobLink={() => null}
          loadFailed={false}
          now={JOB_ACTIVITY_FIXTURE_START + 240000}
        />
      </>
    ),
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Show timeline" }));
    await userEvent.click(await canvas.findByRole("button", { name: /The run failed/ }));
    await waitFor(async () =>
      expect(await canvas.findByRole("heading", { name: "Failure details" })).toBeVisible(),
    );
    await userEvent.click(canvas.getByText("Event payload"));
  },
};

export const AgentRunning: Story = {
  args: {
    ...AgentTimeline.args,
    ...agentViewArgs({ ...timeoutJob, status: "running", outcomePayload: null }),
    statusPanel: agentPanel(timedOutJobEvents.slice(0, -3), "running", "Running"),
    headerActions: <JobActions editorLink={<Link href="/editor" />} />,
    renderExtraMain: () => (
      <JobActivityView
        items={buildJobActivity(timedOutJobEvents.slice(0, -3), { jobStatus: "running" })}
        createdAt={new Date(JOB_ACTIVITY_FIXTURE_START - 120000).toISOString()}
        createdByName="Alex Morgan"
        resolveActorName={() => null}
        renderJobLink={() => null}
        loadFailed={false}
        now={JOB_ACTIVITY_FIXTURE_START + 190000}
      />
    ),
  },
};

/** The status is where the job is retried, cancelled or marked as failed. */
export const AgentStatusMenu: Story = {
  args: AgentRunning.args,
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Change status: Running" }));
    await waitFor(async () =>
      expect(await screen.findByRole("menuitem", { name: "Cancel job" })).toBeVisible(),
    );
  },
};

export const AgentContext: Story = {
  args: AgentRunning.args,
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Show timeline" }));
    await userEvent.click(await canvas.findByRole("button", { name: /Guidelines and glossary/ }));
    await waitFor(async () =>
      expect(await canvas.findByRole("heading", { name: "Translation context" })).toBeVisible(),
    );
  },
};

const finishedJob = { ...timeoutJob, status: "succeeded", lastError: null } as typeof timeoutJob;

/** Once the work has run, the details say what it used beside what was estimated. */
export const AgentFinished: Story = {
  args: {
    ...AgentRunning.args,
    ...agentViewArgs(finishedJob),
    properties: [
      ...agentViewArgs(finishedJob).properties,
      {
        id: "ai-credit",
        icon: CoinsIcon,
        label: "AI credit",
        value: <JobAiCredit usedUsd={1.79} estimatedUsd={1.86} finished />,
      },
    ],
    statusPanel: agentPanel(timedOutJobEvents.slice(0, -3), "succeeded", "Done"),
    renderExtraMain: undefined,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("img", { name: "about $1.86" })).toBeVisible();
  },
};
