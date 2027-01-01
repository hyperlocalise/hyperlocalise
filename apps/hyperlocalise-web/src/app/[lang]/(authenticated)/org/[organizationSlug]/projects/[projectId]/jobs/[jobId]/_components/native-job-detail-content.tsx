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
import {
  CheckCircleIcon,
  CoinsIcon,
  CubeIcon,
  LinkIcon,
  PlugIcon,
  UsersIcon,
  XCircleIcon,
} from "@phosphor-icons/react";
import { CustomFieldsSection } from "@/components/custom-fields/custom-fields-section";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { StatusPanel } from "@/components/ui/status-panel";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { JobAiCredit } from "@/packages/jobs/viewing-jobs/job-ai-credit";
import { jobAiCreditMessages } from "@/packages/jobs/viewing-jobs/job-ai-credit.messages";
import { useJobAiSpend } from "./use-job-ai-spend";
import { useUndoJobTranslations } from "./use-undo-job-translations";
import { modelMessages } from "@/components/model-picker/model-picker.messages";
import { livePollInterval, useProjectStatusChanges } from "@/lib/harmonia/use-project-status";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { MarkdownPreview } from "@/packages/documents/editing-markdown/markdown-content";
import { WorkspaceTaskReport } from "@/components/reports/workspace-task-report";
import { useAppShellBreadcrumbAppend } from "@/components/app-shell/store/use-app-shell-breadcrumb";
import { apiClient } from "@/lib/api-client-instance";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { saveGoSvcDownload } from "@/lib/go-svc/save-go-svc-download";
import { fetchStoredFile } from "@/lib/go-svc/stored-file-download";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { loadingError } from "@/lib/loading-error";
import {
  buildJobContentEditorHref,
  canOpenJobContentEditor,
} from "@/lib/projects/job-content-editor-routing";
import {
  isAgentAssignedJob,
  formatJobFailureReason,
  readJobFailureDetails,
  shouldShowJobFailureDetails,
} from "@/lib/projects/jobs/job-failure-details";

import { getJobDisplayStatusMessage } from "../../../../../jobs/_components/jobs-page-view.messages";
import { getProviderPayloadString } from "../../../../../jobs/_components/provider-crowdin-job-display";

import { isJobStatusActive } from "@/packages/jobs/following-jobs/job-activity";
import { hasJobActivityFeed, JobActivitySection } from "./job-activity-section";
import {
  JobActions,
  jobStatusActions,
  RetryJobButton,
} from "@/packages/jobs/completing-jobs/job-actions";
import { TaskAudienceField } from "@/packages/jobs/completing-jobs/task-audience-field";
import { taskAudienceFieldMessages } from "@/packages/jobs/completing-jobs/task-audience-field.messages";
import { TaskDeclines } from "@/packages/jobs/completing-jobs/task-declines";
import {
  AGENT_JOB_PANEL_PROPERTY_IDS,
  JobAgentStatusPanel,
  jobStatusIcon,
} from "@/packages/jobs/following-jobs/job-agent-status-panel";
import { jobActivityViewMessages } from "@/packages/jobs/following-jobs/job-activity-view.messages";
import { jobAgentStatusPanelMessages } from "@/packages/jobs/following-jobs/job-agent-status-panel.messages";
import {
  JOB_PANEL_PROPERTY_IDS,
  JobPropertiesGroup,
  type JobPanelField,
} from "@/packages/jobs/completing-jobs/job-properties-group";
import { NativeJobOwnerField, TeamTaskHandOutField } from "./job-detail-assignee-field";
import { JobDetailEditableTitle } from "@/packages/jobs/editing-jobs/job-detail-editable-title";
import { jobDetailEditableTitleMessages as titleMessages } from "@/packages/jobs/editing-jobs/job-detail-editable-title.messages";
import {
  getInputPayloadMetadataDescription,
  jobDetailTaskLayoutFromRecord,
  shortJobTitle,
} from "./job-detail-layout-helpers";
import { JobDetailTaskView } from "@/packages/jobs/viewing-jobs/job-detail-task-view";
import type { JobDetailRecord } from "./job-detail-types";
import {
  CancelJobDialog,
  MarkJobFailedDialog,
  MarkTaskDoneDialog,
  ReopenTaskDialog,
  type JobStatusMove,
  type MarkDoneBlock,
  type UntranslatedLinkRenderer,
} from "@/packages/jobs/completing-jobs/job-status-dialogs";
import { JobFailureNotice } from "@/packages/jobs/following-jobs/job-failure-notice";
import { JobProviderDetailSection } from "./job-provider-detail-section";
import { NativeJobDescriptionField } from "./native-job-description-field";
import { WorkspaceJobComesAfterField } from "./workspace-job-comes-after-field";
import { jobComesAfterFieldMessages } from "@/packages/jobs/editing-jobs/job-comes-after-field.messages";
import { WorkspaceJobFiles } from "./workspace-job-files";
import { WorkspaceJobUrgentField } from "./workspace-job-urgent-field";
import { NativeJobDueDateField } from "./native-job-due-date-field";
import {
  isNativeFileTranslationJob,
  NativeJobSourceFilesSection,
} from "./native-job-detail-helpers";
import { reportsQueryKey } from "@/components/reports/reports-queries";
import { isUnansweredTask, isWaitingTask, taskStepOfJob } from "@/lib/projects/jobs/person-task";
import { readSampledJobId } from "@/lib/projects/jobs/quality-sample-job";
import { readJobTargetLocales } from "@/lib/projects/jobs/job-target-locales";
import { isClosedJobStatus, type JobStatus } from "@/packages/jobs/tracking-jobs/job-status";
import { urgentBadgeMessages } from "@/packages/jobs/tracking-jobs/urgent-badge.messages";
import { JOB_ACTIVITY_POLL_INTERVAL_MS, useJobActivity } from "./use-job-activity";
import { WorkspaceJobManagerNote } from "./workspace-job-manager-note";
import { WorkspaceJobQualityCheck } from "./workspace-job-quality-check";
import { WorkspaceJobReferenceFiles } from "./workspace-job-reference-files";
import { useAssignableIssueMembersQuery } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/issue-detail/use-assignable-issue-members";
import { HereToo } from "@/components/ui/here-too";
import { useItemPeople } from "@/lib/harmonia/use-item-people";
import { WorkspaceJobComments } from "./workspace-job-comments";
import { editorWithFilter, WorkspaceJobDoneChecks } from "./workspace-job-done-checks";
import { JobNextSteps } from "@/packages/jobs/following-jobs/job-next-steps";
import { jobTurn } from "@/packages/jobs/completing-jobs/job-turn";
import { useRoomBeside } from "@/components/ui/side-panel";
import { useIsPhone } from "@/components/ui/use-is-phone";
import { WorkspaceJobOpenQueriesNotice } from "./workspace-job-open-queries-notice";
import type { TaskAnswerState } from "@/packages/jobs/completing-jobs/task-answer-actions";
import { nextJobLink, workspaceJobLink } from "./workspace-job-link";
import { WorkspaceTaskAnswerActions } from "./workspace-task-answer-actions";
import { taskAnswerMessages } from "@/packages/jobs/completing-jobs/task-answer.messages";
import { WorkspaceTaskAudienceDialog } from "./workspace-task-audience-dialog";
import { nativeJobDetailContentMessages as messages } from "./native-job-detail-content.messages";
import { ModelName } from "@/components/model-picker/model-name";
import { formatDay } from "@/lib/time-zone/format-timestamp";
import { jobModelConnection, JobLanguageModels } from "./job-language-models";
import { readJobLanguageModels, readJobModel } from "./job-model";
import {
  canCancelJob,
  canMarkJobFailed,
  canMarkTaskDone,
  canReopenTask,
  canRetryJob,
  canUndoTranslations,
  retryableLanguageCount,
  isProviderBackedJob,
} from "./job-detail-types";

/**
 * go-svc refuses retry, cancel and mark failed with `job_action_unavailable` once the job is no
 * longer in a state for it, which on an open page means someone else finished or cancelled it.
 */
function isJobAlreadyClosed(error: unknown) {
  return error instanceof GoSvcClientError && error.code === "job_action_unavailable";
}

function errorCount(error: GoSvcClientError) {
  const { count } = (error.details ?? {}) as { count?: number };
  return count ?? 1;
}

/** The job changed under the reader, so its confirmation has nothing left to confirm. */
class JobChangedError extends Error {}

/** The task behind a task owner's page is finished, cancelled or was given to someone else. */
class TaskNoLongerOpenError extends Error {}

/** Mark done stopped because some of the task's strings are not translated yet. */
class UntranslatedStringsBlockMarkDoneError extends Error {
  constructor(readonly count: number) {
    super("untranslated_strings");
    this.name = "UntranslatedStringsBlockMarkDoneError";
  }
}

/** Mark done stopped because queries are still open on the task's languages. */
class OpenQueriesBlockMarkDoneError extends Error {
  constructor(readonly count: number) {
    super("open_queries");
    this.name = "OpenQueriesBlockMarkDoneError";
  }
}

/**
 * How often an open page reads a job again while nobody reports its changes: a colleague may finish
 * it, answer a query or translate its last strings.
 */
const OPEN_JOB_REFRESH_MS = 30_000;

/** Whether the job's agent is at work, so that its page has something to wait for. */
const isAtWork = (job: JobDetailRecord | undefined) =>
  job !== undefined && hasJobActivityFeed(job) && isJobStatusActive(job.status);

export function NativeJobDetailContent({
  jobId,
  organizationSlug,
  projectId,
  canEditJobFields = false,
  canMarkAnyTaskDone = false,
  taskOwnerOnly = false,
  canHandOutTask = false,
  canMarkOwnTaskDone = false,
  canManageAnyJobs = false,
  currentUserId,
}: {
  jobId: string;
  organizationSlug: string;
  projectId: string;
  canEditJobFields?: boolean;
  /** Reviewers and managers may finish any proofread task; others only their own. */
  canMarkAnyTaskDone?: boolean;
  /**
   * The person is here only through a task they own, not the project's team: a vendor, or a
   * member given a task outside their teams. They get the task's details, Open Editor and Mark
   * done. The page's other controls all go through the team, so they are not offered.
   */
  taskOwnerOnly?: boolean;
  /**
   * A manager of the vendor team the task was given to: they see its page and hand it to a
   * person in the team, and open the editor or mark it done only once it is theirs.
   */
  canHandOutTask?: boolean;
  /** Whether a task owner may finish their own task: a vendor, or a role that works on jobs. */
  canMarkOwnTaskDone?: boolean;
  /** Managers reopen any done task; others only a task they created. Only managers see its note. */
  canManageAnyJobs?: boolean;
  currentUserId?: string;
}) {
  const [markFailedDialogOpen, setMarkFailedDialogOpen] = useState(false);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [markDoneDialogOpen, setMarkDoneDialogOpen] = useState(false);
  const [reopenDialogOpen, setReopenDialogOpen] = useState(false);
  const [audienceDialogOpen, setAudienceDialogOpen] = useState(false);
  // Set when Mark done stopped on unfinished work. The dialog then says so, and may offer to finish
  // the task anyway.
  const [markDoneBlock, setMarkDoneBlock] = useState<MarkDoneBlock | null>(null);
  const intl = useIntl();
  const room = useRoomBeside();
  const isPhone = useIsPhone();
  const panelSlidesOver = !room && !isPhone;
  const renderNextJobLink = nextJobLink(organizationSlug, projectId);
  // Under the header's buttons, or in the confirmation that is open.
  const failure = useFailureNotice();
  const done = useDoneMark();
  // The header's buttons and the status menu in the side panel do the same things.
  const actedIn = useRef<"header" | "status">("header");
  const showActionDone = (label: string) => done.show(label, actedIn.current);
  const [dialogFailure, setDialogFailure] = useState<string>();
  const clearFailures = () => {
    failure.clear();
    setDialogFailure(undefined);
  };
  const showDialogFailure = (title: string, error: Error, closeDialog: () => void) => {
    if (error instanceof JobChangedError) {
      closeDialog();
      failure.show(title, error);
    } else {
      setDialogFailure(error.message);
    }
  };
  const openMarkDoneDialog = () => {
    setMarkDoneBlock(null);
    setMarkDoneDialogOpen(true);
  };
  const { client: goSvcClient } = useGoSvcClient();
  const queryClient = useQueryClient();
  const router = useRouter();
  const myJobsHref = `/org/${organizationSlug}/my-jobs`;
  const jobQueryKey = ["job", organizationSlug, projectId, jobId] as const;

  const [isJobLive, setIsJobLive] = useState(false);
  const jobQuery = useQuery({
    queryKey: jobQueryKey,
    queryFn: async () => {
      try {
        const body = await goSvcClient.job.get<JobDetailRecord>(organizationSlug, jobId);
        if (body.job.projectId !== projectId) {
          throw new Error(intl.formatMessage(messages.jobWrongProject));
        }
        return body.job;
      } catch (error) {
        if (!(error instanceof GoSvcClientError) || error.status !== 404) {
          throw error;
        }
        if (taskOwnerOnly) {
          // A task owner's page ends with the task: finished, cancelled or given to someone else.
          throw new TaskNoLongerOpenError(intl.formatMessage(messages.taskNoLongerYours), {
            cause: error,
          });
        }
      }
      const response = await apiClient.api.orgs[":organizationSlug"].jobs[":jobId"].$get({
        param: { organizationSlug, jobId },
      });

      if (!response.ok) {
        throw new Error(intl.formatMessage(messages.failedToLoadJob, { status: response.status }));
      }

      const body = (await response.json()) as { job: JobDetailRecord };
      if (body.job.projectId !== projectId) {
        throw new Error(intl.formatMessage(messages.jobWrongProject));
      }
      return body.job;
    },
    refetchInterval: (query) => {
      const { data } = query.state;
      if (isAtWork(data)) return livePollInterval(isJobLive, query, JOB_ACTIVITY_POLL_INTERVAL_MS);
      return data && !isClosedJobStatus(data.status) ? OPEN_JOB_REFRESH_MS : false;
    },
    refetchOnWindowFocus: "always",
  });
  useProjectStatusChanges({
    projectId,
    kind: "jobs",
    ids: [jobId],
    enabled: isAtWork(jobQuery.data),
    onChange: () => void queryClient.invalidateQueries({ queryKey: jobQueryKey }),
    onLive: setIsJobLive,
  });

  const retryJob = useMutation({
    onMutate: clearFailures,
    mutationFn: async (scope: "remaining" | undefined) => {
      try {
        const body = await goSvcClient.job.retry<JobDetailRecord>(
          organizationSlug,
          jobId,
          scope ? { scope } : {},
        );
        return body.job;
      } catch (error) {
        if (isJobAlreadyClosed(error)) {
          throw new JobChangedError(intl.formatMessage(messages.taskAlreadyClosed), {
            cause: error,
          });
        }
        throw new Error(intl.formatMessage(messages.failedToRetryJob), { cause: error });
      }
    },
    onSuccess: async (updatedJob) => {
      queryClient.setQueryData(jobQueryKey, updatedJob);
      await queryClient.invalidateQueries({ queryKey: ["jobs", organizationSlug] });
      showActionDone(intl.formatMessage(messages.jobQueuedForRetry));
    },
    onError: async (error) => {
      failure.show(intl.formatMessage(messages.failedToRetryJob), error);
      // Show the job as it is now, in case someone else changed it.
      await queryClient.invalidateQueries({ queryKey: jobQueryKey });
    },
  });

  const markJobFailed = useMutation({
    onMutate: clearFailures,
    mutationFn: async () => {
      try {
        const body = await goSvcClient.job.markFailed<JobDetailRecord>(organizationSlug, jobId);
        return body.job;
      } catch (error) {
        if (isJobAlreadyClosed(error)) {
          throw new JobChangedError(intl.formatMessage(messages.taskAlreadyClosed), {
            cause: error,
          });
        }
        throw new Error(intl.formatMessage(messages.failedToMarkJobFailed), { cause: error });
      }
    },
    onSuccess: async (updatedJob) => {
      queryClient.setQueryData(jobQueryKey, updatedJob);
      await queryClient.invalidateQueries({ queryKey: ["jobs", organizationSlug] });
      setMarkFailedDialogOpen(false);
      showActionDone(intl.formatMessage(messages.jobMarkedAsFailed));
    },
    onError: async (error) => {
      showDialogFailure(intl.formatMessage(messages.failedToMarkJobFailed), error, () =>
        setMarkFailedDialogOpen(false),
      );
      await queryClient.invalidateQueries({ queryKey: jobQueryKey });
    },
  });

  const cancelJob = useMutation({
    onMutate: clearFailures,
    mutationFn: async ({ cascade }: { cascade: boolean }) => {
      try {
        return await goSvcClient.job.cancel<JobDetailRecord>(organizationSlug, jobId, { cascade });
      } catch (error) {
        if (isJobAlreadyClosed(error)) {
          throw new JobChangedError(intl.formatMessage(messages.taskAlreadyClosed), {
            cause: error,
          });
        }
        throw new Error(intl.formatMessage(messages.failedToCancelJob), { cause: error });
      }
    },
    onSuccess: async ({ job: updatedJob, cancelledLaterJobIds = [] }) => {
      queryClient.setQueryData(jobQueryKey, { ...updatedJob, laterOpenJobCount: 0 });
      await queryClient.invalidateQueries({ queryKey: ["jobs", organizationSlug] });
      setCancelDialogOpen(false);
      showActionDone(
        cancelledLaterJobIds.length > 0
          ? intl.formatMessage(messages.cancelledWithLaterSteps, {
              count: cancelledLaterJobIds.length,
            })
          : intl.formatMessage(messages.jobCancelled),
      );
    },
    onError: async (error) => {
      showDialogFailure(intl.formatMessage(messages.failedToCancelJob), error, () =>
        setCancelDialogOpen(false),
      );
      await queryClient.invalidateQueries({ queryKey: jobQueryKey });
    },
  });

  const reopenTask = useMutation({
    onMutate: clearFailures,
    mutationFn: async () => {
      try {
        return await goSvcClient.job.reopen<JobDetailRecord>(organizationSlug, jobId);
      } catch (error) {
        if (error instanceof GoSvcClientError && error.code === "later_step_finished") {
          throw new Error(intl.formatMessage(messages.laterStepFinished), { cause: error });
        }
        throw new Error(intl.formatMessage(messages.failedToReopenTask), { cause: error });
      }
    },
    onSuccess: async ({ job: updatedJob, requeuedLaterJobIds = [] }) => {
      queryClient.setQueryData(jobQueryKey, updatedJob);
      setReopenDialogOpen(false);
      await queryClient.invalidateQueries({ queryKey: jobQueryKey });
      await queryClient.invalidateQueries({ queryKey: ["jobs", organizationSlug] });
      showActionDone(
        requeuedLaterJobIds.length > 0
          ? intl.formatMessage(messages.taskReopenedWithLaterSteps, {
              count: requeuedLaterJobIds.length,
            })
          : intl.formatMessage(messages.taskReopened),
      );
    },
    onError: async (error) => {
      showDialogFailure(intl.formatMessage(messages.failedToReopenTask), error, () =>
        setReopenDialogOpen(false),
      );
      await queryClient.invalidateQueries({ queryKey: jobQueryKey });
    },
  });

  const markTaskDone = useMutation({
    onMutate: clearFailures,
    mutationFn: async (input?: {
      acknowledgeOpenQueries?: boolean;
      completeWithUntranslated?: boolean;
    }) => {
      try {
        const body = await goSvcClient.job.markDone<JobDetailRecord>(
          organizationSlug,
          jobId,
          input,
        );
        return body.job;
      } catch (error) {
        if (error instanceof GoSvcClientError) {
          if (error.code === "open_queries") {
            throw new OpenQueriesBlockMarkDoneError(errorCount(error));
          }
          if (error.code === "untranslated_strings") {
            throw new UntranslatedStringsBlockMarkDoneError(errorCount(error));
          }
          if (error.code === "qa_must_fix_findings") {
            throw new Error(
              intl.formatMessage(messages.taskQaMustFix, { count: errorCount(error) }),
              { cause: error },
            );
          }
          if (error.status === 409) {
            throw new JobChangedError(intl.formatMessage(messages.taskAlreadyClosed), {
              cause: error,
            });
          }
          if (error.status === 403) {
            throw new Error(intl.formatMessage(messages.taskNotAssignedToYou), { cause: error });
          }
        }
        throw new Error(intl.formatMessage(messages.failedToMarkTaskDone), { cause: error });
      }
    },
    onSuccess: async (updatedJob) => {
      if (taskOwnerOnly) {
        // The finished task is no longer theirs to open, so the page ends here.
        setMarkDoneDialogOpen(false);
        // oxlint-disable-next-line hyperlocalise/no-success-toast -- The finished task is no longer theirs to open.
        toast.success(intl.formatMessage(messages.taskMarkedDone));
        await queryClient.invalidateQueries({ queryKey: ["jobs", organizationSlug] });
        router.replace(myJobsHref);
        return;
      }
      queryClient.setQueryData(jobQueryKey, updatedJob);
      await queryClient.invalidateQueries({ queryKey: ["jobs", organizationSlug] });
      setMarkDoneDialogOpen(false);
      // The task's Report tab shows its fee and pricing lock, which marking done changes.
      await queryClient.invalidateQueries({ queryKey: reportsQueryKey(organizationSlug) });
      showActionDone(intl.formatMessage(messages.taskMarkedDone));
    },
    onError: async (error) => {
      if (error instanceof UntranslatedStringsBlockMarkDoneError) {
        // Keep the dialog open: it now says how many are left and links to them.
        setMarkDoneBlock({ kind: "untranslated", count: error.count });
        return;
      }
      if (error instanceof OpenQueriesBlockMarkDoneError) {
        // Keep the dialog open: it now lists the open queries and offers to finish anyway.
        setMarkDoneBlock({ kind: "openQueries", count: error.count });
        await queryClient.invalidateQueries({ queryKey: ["job-open-queries", organizationSlug] });
        return;
      }
      // Someone else may have finished or cancelled the task meanwhile.
      showDialogFailure(intl.formatMessage(messages.failedToMarkTaskDone), error, () =>
        setMarkDoneDialogOpen(false),
      );
      await queryClient.invalidateQueries({ queryKey: jobQueryKey });
    },
  });

  // Someone who gives a task back may not be able to open it any more.
  const gaveBack = useRef(false);
  const taskNoLongerOpen = jobQuery.error instanceof TaskNoLongerOpenError;
  useEffect(() => {
    if (taskNoLongerOpen) {
      // oxlint-disable-next-line hyperlocalise/no-success-toast -- The page closes, because they can't open it any more.
      if (gaveBack.current) toast.success(intl.formatMessage(messages.taskReleased));
      // oxlint-disable-next-line hyperlocalise/no-success-toast -- The page closes, because they can't open it any more.
      else toast.info(intl.formatMessage(messages.taskNoLongerYours));
      router.replace(myJobsHref);
    }
  }, [intl, myJobsHref, router, taskNoLongerOpen]);

  const job = jobQuery.data;
  const layout = job ? jobDetailTaskLayoutFromRecord(job, intl) : null;
  const hasActivity = Boolean(job && !taskOwnerOnly && hasJobActivityFeed(job));
  const activity = useJobActivity({
    organizationSlug,
    projectId,
    job: job && hasActivity ? job : null,
  });
  const showAgentPanel = Boolean(job && hasActivity && isAgentAssignedJob(job));
  const membersQuery = useAssignableIssueMembersQuery({
    organizationSlug,
    projectId,
    enabled: showAgentPanel,
  });
  const claimTask = useMutation({
    onMutate: clearFailures,
    mutationFn: async (action: "claim" | "release") => {
      try {
        if (action === "claim") {
          await goSvcClient.job.claim(organizationSlug, jobId);
        } else {
          await goSvcClient.job.release(organizationSlug, jobId);
          gaveBack.current = true;
        }
      } catch (error) {
        if (error instanceof GoSvcClientError && error.status === 409) {
          throw new Error(
            intl.formatMessage(
              error.code === "task_already_claimed"
                ? messages.taskAlreadyClaimed
                : messages.taskAlreadyClosed,
            ),
            { cause: error },
          );
        }
        throw new Error(
          intl.formatMessage(
            action === "claim" ? messages.failedToClaimTask : messages.failedToReleaseTask,
          ),
          { cause: error },
        );
      }
      return action;
    },
    onSuccess: async (action) => {
      await queryClient.invalidateQueries({ queryKey: jobQueryKey });
      await queryClient.invalidateQueries({ queryKey: ["jobs", organizationSlug] });
      showActionDone(
        intl.formatMessage(action === "claim" ? messages.taskClaimed : messages.taskReleased),
      );
      router.refresh();
    },
    onError: async (error, action) => {
      failure.show(
        intl.formatMessage(
          action === "claim" ? messages.failedToClaimTask : messages.failedToReleaseTask,
        ),
        error,
      );
      await queryClient.invalidateQueries({ queryKey: jobQueryKey });
    },
  });

  const undoTranslations = useUndoJobTranslations({
    organizationSlug,
    projectId,
    jobId,
    locales: job ? readJobTargetLocales(job.inputPayload) : [],
    onStart: clearFailures,
  });

  const jobActionPending =
    undoTranslations.isPending ||
    retryJob.isPending ||
    markJobFailed.isPending ||
    cancelJob.isPending ||
    markTaskDone.isPending ||
    reopenTask.isPending ||
    claimTask.isPending;
  const failureDetails = job ? readJobFailureDetails(job) : null;
  // Any failed job that a person did not own explains itself, whether or not an
  // agent was formally assigned; partial agent runs list their unfinished locales.
  const showFailureNotice = Boolean(
    job &&
    failureDetails &&
    ((job.status === "failed" && job.assigneeType !== "user") ||
      shouldShowJobFailureDetails(job, failureDetails)),
  );
  const contentEditorHref = job
    ? buildJobContentEditorHref(organizationSlug, projectId, job)
    : null;
  // Through a task, the editor is the owner's: a team's manager opens it once the task is theirs.
  const showCatAction =
    job && !(taskOwnerOnly && job.ownerUserId !== currentUserId)
      ? canOpenJobContentEditor(job)
      : false;
  const isProviderBacked = Boolean(job && isProviderBackedJob(job));
  const people = useItemPeople({
    kind: "job",
    projectId,
    id: isProviderBacked ? undefined : job?.id,
  });
  const openQueryLocales =
    job &&
    !isProviderBacked &&
    job.projectId &&
    (job.status === "queued" || job.status === "running" || job.status === "waiting_for_review")
      ? readJobTargetLocales(job.inputPayload)
      : [];
  // The side panel names them. Between a phone and a computer it is closed, so the page says it.
  const showQueriesNotice = openQueryLocales.length > 0 && (!job?.doneChecks || panelSlidesOver);
  const nextJobs = (job?.nextJobs ?? []).map((next) => ({
    ...next,
    isMine: currentUserId !== undefined && next.ownerUserId === currentUserId,
  }));
  const isQualityCheck = Boolean(job && readSampledJobId(job));
  // Also on a task that a check sent back, for the errors in it.
  const showQualityCheck = Boolean(
    job &&
    !isProviderBacked &&
    (isQualityCheck ||
      ((job.kind === "translation" || job.kind === "proofread") &&
        (job.status === "succeeded" || job.status === "waiting_for_review"))),
  );
  const isNativeEditable = Boolean(job && canEditJobFields && !isProviderBacked);
  const description = job
    ? isProviderBacked
      ? (getProviderPayloadString(job.externalProviderPayload, "description") ?? "")
      : getInputPayloadMetadataDescription(job)
    : "";

  const saveTitle = useMutation({
    mutationFn: async (nextTitle: string) => {
      const response = await apiClient.api.orgs[":organizationSlug"].jobs[":jobId"].$patch({
        param: { organizationSlug, jobId },
        json: { title: nextTitle },
      });
      if (!response.ok) {
        throw new Error(intl.formatMessage(titleMessages.saveFailed));
      }
      const body = (await response.json()) as { job: JobDetailRecord };
      return body.job;
    },
    onSuccess: async (updatedJob) => {
      // This answer has less than the page read, such as no files.
      queryClient.setQueryData(jobQueryKey, (current: JobDetailRecord | undefined) => ({
        ...current,
        ...updatedJob,
      }));
      await queryClient.invalidateQueries({ queryKey: ["jobs", organizationSlug] });
    },
  });

  const propertyEditDisabled = jobActionPending || saveTitle.isPending;
  const editableProperties = (layout?.properties ?? []).map((property) => {
    if (canHandOutTask && property.id === "assignees" && job) {
      return {
        ...property,
        value: (
          <TeamTaskHandOutField
            locales={readJobTargetLocales(job.inputPayload)}
            organizationSlug={organizationSlug}
            jobId={jobId}
            ownerUserId={job.ownerUserId}
            queryKey={jobQueryKey}
            disabled={propertyEditDisabled}
          />
        ),
      };
    }
    // A task owner cannot read the member list, and the task is their own.
    if (
      taskOwnerOnly &&
      property.id === "assignees" &&
      job?.ownerUserId &&
      job.ownerUserId === currentUserId
    ) {
      return { ...property, value: intl.formatMessage(messages.taskOwnerIsYou) };
    }
    // Someone who may claim the task sees that nobody has it yet.
    if (taskOwnerOnly && property.id === "assignees" && job && isUnclaimedTask(job)) {
      return { ...property, value: intl.formatMessage(messages.taskUnclaimed) };
    }
    if (!isNativeEditable || !job) {
      // Who may not change the assignee still reads who it is.
      return property.id === "assignees" && !isProviderBacked && job?.ownerName
        ? { ...property, value: job.ownerName }
        : property;
    }
    if (property.id === "due-date") {
      return {
        ...property,
        value: (
          <NativeJobDueDateField
            organizationSlug={organizationSlug}
            jobId={jobId}
            dueAt={job.dueAt}
            closed={isClosedJobStatus(job.status)}
            queryKey={jobQueryKey}
            disabled={propertyEditDisabled}
          />
        ),
      };
    }
    if (property.id !== "assignees") {
      return property;
    }
    return {
      ...property,
      value: (
        <NativeJobOwnerField
          locales={readJobTargetLocales(job.inputPayload)}
          organizationSlug={organizationSlug}
          projectId={projectId}
          jobId={jobId}
          ownerUserId={job.ownerUserId}
          ownerTeamId={job.ownerTeamId ?? null}
          assigneeType={job.assigneeType}
          queryKey={jobQueryKey}
          disabled={propertyEditDisabled}
        />
      ),
    };
  });
  const answerState = job ? taskAnswerState(job, currentUserId, canMarkOwnTaskDone) : null;
  const audience =
    (job?.assignmentMode === "claim" || job?.assignmentMode === "auto") &&
    job.audience &&
    job.audience.length > 0
      ? job.audience
      : null;
  // A manager may change who an open or waiting task for people is for.
  const canEditAudience = Boolean(
    job &&
    isNativeEditable &&
    !taskOwnerOnly &&
    job.assigneeType !== "agent" &&
    isOpenOrWaitingTask(job) &&
    (job.kind === "proofread" || taskStepOfJob(job) === "translate"),
  );
  const withAudience =
    audience || canEditAudience
      ? [
          ...editableProperties,
          {
            id: "audience",
            icon: UsersIcon,
            label: intl.formatMessage(taskAudienceFieldMessages.taskAudienceLabel),
            value: (
              <TaskAudienceField
                audience={audience}
                disabled={propertyEditDisabled}
                done={done.markAt("audience")}
                onChange={canEditAudience ? () => setAudienceDialogOpen(true) : undefined}
              />
            ),
          },
        ]
      : editableProperties;
  const withAnswers =
    job && !taskOwnerOnly ? [...withAudience, ...answerProperties(job, intl)] : withAudience;
  const languageModels = job ? readJobLanguageModels(job) : [];
  const model = job && languageModels.length === 0 ? readJobModel(job) : null;
  const modelProperties = model
    ? [
        {
          id: "model",
          icon: CubeIcon,
          label: intl.formatMessage(modelMessages.model),
          value: <ModelName model={model} />,
        },
        {
          id: "connection",
          icon: PlugIcon,
          label: intl.formatMessage(modelMessages.connection),
          value: jobModelConnection(intl, model),
        },
      ]
    : languageModels.length > 0
      ? [
          {
            id: "model",
            icon: CubeIcon,
            label: intl.formatMessage(modelMessages.models),
            value: <JobLanguageModels groups={languageModels} />,
          },
        ]
      : [];
  const aiSpend = useJobAiSpend({
    organizationSlug,
    projectId,
    jobId,
    status: job?.status,
    enabled: job?.assigneeType === "agent" && !isProviderBacked,
  });
  const aiCreditProperties = aiSpend
    ? [
        {
          id: "ai-credit",
          icon: CoinsIcon,
          label: intl.formatMessage(jobAiCreditMessages.label),
          value: (
            <JobAiCredit
              usedUsd={aiSpend.usedUsd}
              estimatedUsd={aiSpend.estimatedUsd}
              finished={aiSpend.finished}
            />
          ),
        },
      ]
    : [];
  const jobName = layout?.title ?? jobId;
  const laterOpenJobCount = job?.laterOpenJobCount ?? 0;
  // A manager may make an open or waiting proofread or edit task wait for another task of the
  // project, or stop it waiting (`waiting-task.ts`: only those tasks can wait).
  const canEditComesAfter = Boolean(
    job &&
    isNativeEditable &&
    !taskOwnerOnly &&
    job.kind === "proofread" &&
    job.assigneeType !== "agent" &&
    (job.status === "queued" || job.status === "waiting_for_review"),
  );
  const properties =
    job && (job.afterJobId || canEditComesAfter)
      ? [
          ...withAnswers,
          {
            id: "comes-after",
            icon: LinkIcon,
            label: intl.formatMessage(jobComesAfterFieldMessages.label),
            value: (
              <WorkspaceJobComesAfterField
                organizationSlug={organizationSlug}
                projectId={projectId}
                afterJobId={job.afterJobId ?? null}
                waiting={isWaitingTask(job)}
                linkOnlyWhenReadable={taskOwnerOnly}
                editing={
                  canEditComesAfter
                    ? { jobId, queryKey: jobQueryKey, disabled: propertyEditDisabled }
                    : undefined
                }
              />
            ),
          },
        ]
      : withAnswers;

  useAppShellBreadcrumbAppend({
    id: "job-detail",
    label: layout ? shortJobTitle(layout.title) : undefined,
    isLoading: jobQuery.isLoading,
  });

  const isFailed = job?.status === "failed";
  // Retry, cancel, mark failed and reopen are for managers and the job's creator, as go-svc's
  // `mayManageJob`. A task owner outside the project's team gets Mark done and the editor only.
  const canManageThisJob = Boolean(
    job &&
    !taskOwnerOnly &&
    canEditJobFields &&
    (canManageAnyJobs || (currentUserId !== undefined && job.createdByUserId === currentUserId)),
  );
  const showRetry = Boolean(job && canManageThisJob && canRetryJob(job));
  // A job that finished without some languages retries only those.
  const languagesToRetry = job && canManageThisJob ? retryableLanguageCount(job) : 0;
  const showCancel = Boolean(job && canManageThisJob && canCancelJob(job));
  const showMarkFailed = Boolean(job && canManageThisJob && canMarkJobFailed(job));
  const showReopen = Boolean(job && canManageThisJob && canReopenTask(job));
  // For managers only, as go-svc's route.
  const showUndoTranslations = Boolean(
    job && !taskOwnerOnly && canEditJobFields && canManageAnyJobs && canUndoTranslations(job),
  );
  const showMarkDone = Boolean(
    job &&
    (canEditJobFields || (taskOwnerOnly && canMarkOwnTaskDone)) &&
    canMarkTaskDone(job) &&
    (canMarkAnyTaskDone || (currentUserId !== undefined && job.ownerUserId === currentUserId)),
  );
  // The same actions as the header's, where the status itself stands.
  const statusChanges = {
    onMarkDone: showMarkDone ? openMarkDoneDialog : undefined,
    onReopen: showReopen ? () => setReopenDialogOpen(true) : undefined,
    onRetry: showRetry ? () => retryJob.mutate(undefined) : undefined,
    onCancel: showCancel ? () => setCancelDialogOpen(true) : undefined,
    onMarkFailed: showMarkFailed ? () => setMarkFailedDialogOpen(true) : undefined,
  };
  const isOpenJob =
    job?.status === "queued" || job?.status === "running" || job?.status === "waiting_for_review";
  const canMarkUrgent = isNativeEditable && canManageThisJob && isOpenJob;
  const files = job?.type === "keys" ? (job.files ?? []) : [];
  const urgentFileCount = job?.urgent ? 0 : (job?.urgentFileCount ?? 0);
  const urgentFilesText = urgentFileCount > 0 && (
    <FormattedMessage {...urgentBadgeMessages.urgentFiles} values={{ count: urgentFileCount }} />
  );
  const urgentField: JobPanelField | null =
    !job || !isOpenJob
      ? null
      : canMarkUrgent
        ? {
            control: (
              <WorkspaceJobUrgentField
                organizationSlug={organizationSlug}
                jobId={jobId}
                urgent={job.urgent ?? false}
                queryKey={jobQueryKey}
                disabled={propertyEditDisabled}
              />
            ),
            detail: urgentFilesText,
          }
        : job.urgent
          ? { text: <FormattedMessage {...urgentBadgeMessages.urgent} /> }
          : urgentFilesText
            ? { text: urgentFilesText }
            : null;
  const panelPropertyIds = isProviderBacked
    ? []
    : showAgentPanel
      ? AGENT_JOB_PANEL_PROPERTY_IDS
      : JOB_PANEL_PROPERTY_IDS;
  const panelField = (id: string, editable: boolean): JobPanelField | null => {
    const value = properties.find((property) => property.id === id)?.value;
    if (!value) return null;
    return editable ? { control: value } : { text: value };
  };
  const starterName = showAgentPanel
    ? membersQuery.data?.members.find(({ userId }) => userId === job?.createdByUserId)?.displayName
    : undefined;
  const mayAssign = canHandOutTask || (isNativeEditable && !taskOwnerOnly);
  const panelProperties = {
    statusLabel: job ? intl.formatMessage(getJobDisplayStatusMessage(job)) : "",
    statusActions: jobStatusActions(statusChanges).map((action) => ({
      ...action,
      onSelect: () => {
        actedIn.current = "status";
        action.onSelect();
      },
    })),
    statusDone: done.markAt("status"),
    turn: job
      ? jobTurn({
          status: job.status,
          isMine: currentUserId !== undefined && job.ownerUserId === currentUserId,
          isUnanswered: answerState === "offered",
          canRetry: showRetry,
          checks: job.doneChecks,
        })
      : null,
    startedBy: starterName ? { userId: job?.createdByUserId, name: starterName } : null,
    assignee:
      job?.assigneeType === "agent" && !mayAssign
        ? {
            text: <FormattedMessage {...jobActivityViewMessages.agentName} />,
            icon: <UnicornIcon className="size-4" />,
          }
        : panelField("assignees", mayAssign),
    dueDate: isNativeEditable
      ? panelField("due-date", true)
      : job?.dueAt
        ? panelField("due-date", false)
        : null,
    urgent: urgentField,
    disabled: jobActionPending,
  };
  // A failed job's notice carries Retry next to the reason; the header keeps it otherwise.
  const showAnyRetry = showRetry || languagesToRetry > 0;
  const retryInNotice = (isFailed || languagesToRetry > 0) && showAnyRetry && showFailureNotice;
  const retryInHeader = showAnyRetry && !retryInNotice;
  const retryButton = (
    <RetryJobButton
      prominent={isFailed}
      pending={retryJob.isPending}
      disabled={jobActionPending}
      languageCount={languagesToRetry}
      onRetry={() => retryJob.mutate(languagesToRetry > 0 ? "remaining" : undefined)}
    />
  );

  const failureNotice =
    showFailureNotice && failureDetails
      ? {
          details: {
            ...failureDetails,
            reason: failureDetails.reason && formatJobFailureReason(failureDetails.reason),
          },
          renderJobLink: workspaceJobLink(organizationSlug, projectId),
          onDownloadIncomplete: async (file: { fileId: string; filename: string }) => {
            const blob = await fetchStoredFile(goSvcClient, organizationSlug, file.fileId);
            saveGoSvcDownload({ blob, filename: file.filename }, file.filename);
          },
          variant: isFailed ? ("failed" as const) : ("partial" as const),
          action: retryInNotice ? retryButton : null,
          actionNotice: retryInNotice ? failure.notice : null,
        }
      : null;

  // One filled button per status: Retry on a failed job, the editor otherwise.
  // Destructive and rare actions sit in the overflow menu.
  const mayRelease =
    answerState !== "offered" &&
    (job?.assignmentMode === "claim" || job?.assignmentMode === "auto") &&
    currentUserId !== undefined &&
    job.ownerUserId === currentUserId &&
    isOpenOrWaitingTask(job);
  const headerActions = job ? (
    <JobActions
      external={
        job.externalUrl
          ? { url: job.externalUrl, providerName: job.externalProviderKind }
          : undefined
      }
      onClaim={
        canMarkOwnTaskDone && job.claimableByMe ? () => claimTask.mutate("claim") : undefined
      }
      answer={
        answerState ? (
          <WorkspaceTaskAnswerActions
            organizationSlug={organizationSlug}
            jobId={jobId}
            state={answerState}
            disabled={jobActionPending}
            failure={failure}
            onAnswered={async (answer) => {
              await queryClient.invalidateQueries({ queryKey: ["jobs", organizationSlug] });
              if (answer === "declined" && taskOwnerOnly) {
                // oxlint-disable-next-line hyperlocalise/no-success-toast -- The task was all they could see of the project.
                toast.success(intl.formatMessage(taskAnswerMessages.declined));
                router.replace(myJobsHref);
                return;
              }
              await queryClient.invalidateQueries({ queryKey: jobQueryKey });
              if (answer !== "refused") {
                showActionDone(
                  intl.formatMessage(
                    answer === "accepted"
                      ? taskAnswerMessages.accepted
                      : taskAnswerMessages.declined,
                  ),
                );
              }
              router.refresh();
            }}
          />
        ) : null
      }
      onRelease={mayRelease ? () => claimTask.mutate("release") : undefined}
      onMarkDone={statusChanges.onMarkDone}
      onReopen={statusChanges.onReopen}
      editorLink={
        showCatAction && contentEditorHref ? <OrgNavLink href={contentEditorHref} /> : undefined
      }
      editorIsSecondary={(isFailed && showRetry) || job.claimableByMe || answerState === "offered"}
      retry={retryInHeader ? retryButton : null}
      onCancel={statusChanges.onCancel}
      onUndoTranslations={showUndoTranslations ? undoTranslations.ask : undefined}
      onMarkFailed={statusChanges.onMarkFailed}
      disabled={jobActionPending}
      onAct={() => {
        actedIn.current = "header";
      }}
    />
  ) : null;

  return (
    <>
      <JobDetailTaskView
        jobId={jobId}
        headerDone={done.markAt("header")}
        // A failure of another action comes first: the result of an undo can stay until it is closed.
        headerNotice={(retryInNotice ? null : failure.notice) ?? undoTranslations.notice}
        title={
          <JobDetailEditableTitle
            title={jobName}
            editable={isNativeEditable}
            disabled={jobActionPending || saveTitle.isPending}
            onSave={async (nextTitle) => {
              await saveTitle.mutateAsync(nextTitle);
            }}
          />
        }
        metrics={layout?.metrics ?? []}
        people={people.length > 0 ? <HereToo people={people} /> : null}
        properties={[...properties, ...modelProperties, ...aiCreditProperties].filter(
          ({ id }) => !id || !panelPropertyIds.includes(id),
        )}
        statusPanel={
          !job || isProviderBacked ? undefined : showAgentPanel ? (
            <JobAgentStatusPanel
              jobStatus={job.status}
              targetLocales={readJobTargetLocales(job.inputPayload)}
              laterOpenJobCount={laterOpenJobCount}
              nextJobs={nextJobs}
              renderJobLink={renderNextJobLink}
              activity={activity}
              properties={panelProperties}
            />
          ) : (
            <StatusPanel aria-label={intl.formatMessage(jobAgentStatusPanelMessages.panel)}>
              <JobPropertiesGroup {...panelProperties} statusIcon={jobStatusIcon(job.status)} />
              {job.doneChecks ? (
                <WorkspaceJobDoneChecks
                  organizationSlug={organizationSlug}
                  projectId={projectId}
                  checks={job.doneChecks}
                  targetLocales={readJobTargetLocales(job.inputPayload)}
                  contentEditorHref={showCatAction ? contentEditorHref : null}
                />
              ) : null}
              <JobNextSteps
                count={laterOpenJobCount}
                jobs={nextJobs}
                renderLink={renderNextJobLink}
              />
            </StatusPanel>
          )
        }
        secondaryProperties={layout?.secondaryProperties ?? []}
        headerActions={headerActions}
        isLoading={jobQuery.isLoading || taskNoLongerOpen}
        error={loadingError(jobQuery) ?? undefined}
        description={description}
        canEditDescription={isNativeEditable}
        renderDescriptionField={
          isNativeEditable
            ? ({ description: fieldDescription, editable, startEditing, onCancel, onSaved }) => (
                <NativeJobDescriptionField
                  organizationSlug={organizationSlug}
                  jobId={jobId}
                  description={fieldDescription}
                  editable={editable}
                  queryKey={jobQueryKey}
                  startEditing={startEditing}
                  onCancel={onCancel}
                  onSaved={onSaved}
                />
              )
            : description.trim().length > 0
              ? ({ description: fieldDescription }) => (
                  <MarkdownPreview value={fieldDescription} variant="minimal" />
                )
              : undefined
        }
        managerNote={
          job && !isProviderBacked && canManageAnyJobs ? (
            <WorkspaceJobManagerNote organizationSlug={organizationSlug} jobId={jobId} />
          ) : null
        }
        referenceFiles={
          job && !isProviderBacked && job.projectId ? (
            <WorkspaceJobReferenceFiles
              organizationSlug={organizationSlug}
              projectId={projectId}
              jobId={jobId}
              canAdd={isNativeEditable}
            />
          ) : null
        }
        renderFilesSection={
          job && isNativeFileTranslationJob(job)
            ? () => (
                <NativeJobSourceFilesSection
                  organizationSlug={organizationSlug}
                  projectId={projectId}
                  job={job}
                  // A task owner's editor opens with the task, not while it waits.
                  canOpenEditor={
                    !(taskOwnerOnly && (isWaitingTask(job) || job.ownerUserId !== currentUserId))
                  }
                />
              )
            : files.length > 1
              ? () => (
                  <WorkspaceJobFiles
                    organizationSlug={organizationSlug}
                    jobId={jobId}
                    files={files}
                    contentEditorHref={showCatAction ? contentEditorHref : null}
                    canMarkUrgent={canMarkUrgent}
                    showUrgent={isOpenJob}
                    queryKey={jobQueryKey}
                    disabled={propertyEditDisabled}
                  />
                )
              : undefined
        }
        renderReportSection={
          job && !isProviderBackedJob(job) && !taskOwnerOnly
            ? () => (
                <WorkspaceTaskReport
                  organizationSlug={organizationSlug}
                  jobId={jobId}
                  defaultStep={job.kind === "proofread" ? "review" : "translation"}
                />
              )
            : undefined
        }
        renderExtraMain={
          showFailureNotice || showQualityCheck || showQueriesNotice || job
            ? () => (
                <>
                  {showQualityCheck ? (
                    <WorkspaceJobQualityCheck
                      organizationSlug={organizationSlug}
                      projectId={projectId}
                      jobId={jobId}
                      jobName={jobName}
                      isOwnPage={isQualityCheck}
                      jobQueryKey={jobQueryKey}
                    />
                  ) : null}
                  {showQueriesNotice ? (
                    <WorkspaceJobOpenQueriesNotice
                      organizationSlug={organizationSlug}
                      projectId={projectId}
                      targetLocales={openQueryLocales}
                    />
                  ) : null}
                  {job && !isProviderBackedJob(job) && !taskOwnerOnly ? (
                    <CustomFieldsSection
                      organizationSlug={organizationSlug}
                      target="job"
                      id={jobId}
                      values={job.customFieldValues}
                      canEdit={canManageThisJob}
                    />
                  ) : null}
                  {job && !isProviderBackedJob(job) ? (
                    <WorkspaceJobComments
                      organizationSlug={organizationSlug}
                      projectId={projectId}
                      jobId={jobId}
                    />
                  ) : null}
                  {job && hasActivity ? (
                    <JobActivitySection
                      organizationSlug={organizationSlug}
                      projectId={projectId}
                      job={job}
                      activity={activity}
                      failureNotice={failureNotice}
                      canUndo={canManageAnyJobs}
                      undoLarge={showUndoTranslations ? undoTranslations : undefined}
                    />
                  ) : failureNotice ? (
                    <JobFailureNotice {...failureNotice} />
                  ) : null}
                  {job && isProviderBackedJob(job) ? (
                    <JobProviderDetailSection
                      job={job}
                      jobId={jobId}
                      organizationSlug={organizationSlug}
                      projectId={projectId}
                    />
                  ) : null}
                </>
              )
            : undefined
        }
      />

      {undoTranslations.dialog}

      <MarkJobFailedDialog
        open={markFailedDialogOpen}
        onOpenChange={(open) => {
          setMarkFailedDialogOpen(open);
          setDialogFailure(undefined);
        }}
        name={jobName}
        change={job ? jobStatusMove(job, "failed", intl) : null}
        pending={markJobFailed.isPending}
        error={dialogFailure}
        onConfirm={() => markJobFailed.mutate()}
      />

      {job && audienceDialogOpen ? (
        <WorkspaceTaskAudienceDialog
          locales={readJobTargetLocales(job.inputPayload)}
          open={audienceDialogOpen}
          onOpenChange={setAudienceDialogOpen}
          organizationSlug={organizationSlug}
          jobId={jobId}
          initial={{
            mode: job.assignmentMode ?? "direct",
            strategy: job.autoStrategy ?? null,
            claimWithinHours: job.claimWithinHours ?? null,
            audience: job.audience ?? [],
          }}
          queryKey={jobQueryKey}
          onSaved={() => done.show(intl.formatMessage(doneMarkMessages.saved), "audience")}
        />
      ) : null}

      {job ? (
        <MarkTaskDoneDialog
          open={markDoneDialogOpen}
          onOpenChange={(open) => {
            setMarkDoneDialogOpen(open);
            setDialogFailure(undefined);
          }}
          name={jobName}
          change={jobStatusMove(job, "succeeded", intl)}
          pending={markTaskDone.isPending}
          error={dialogFailure}
          block={markDoneBlock}
          canCompleteUntranslated={canMarkAnyTaskDone}
          renderUntranslatedLink={
            contentEditorHref
              ? untranslatedLinkRenderer(editorWithFilter(contentEditorHref, "untranslated"))
              : null
          }
          onMarkDone={(block) =>
            markTaskDone.mutate({
              acknowledgeOpenQueries: block?.kind === "openQueries",
              ...(block?.kind === "untranslated" ? { completeWithUntranslated: true } : {}),
            })
          }
        />
      ) : null}

      <ReopenTaskDialog
        open={reopenDialogOpen}
        onOpenChange={(open) => {
          setReopenDialogOpen(open);
          setDialogFailure(undefined);
        }}
        name={jobName}
        change={job ? jobStatusMove(job, "waiting_for_review", intl) : null}
        pending={reopenTask.isPending}
        error={dialogFailure}
        onConfirm={() => reopenTask.mutate()}
      />

      {job ? (
        <CancelJobDialog
          open={cancelDialogOpen}
          onOpenChange={(open) => {
            setCancelDialogOpen(open);
            setDialogFailure(undefined);
          }}
          name={jobName}
          change={jobStatusMove(job, "cancelled", intl)}
          pending={cancelJob.isPending}
          error={dialogFailure}
          laterCount={laterOpenJobCount}
          onCancelJob={cancelJob.mutate}
        />
      ) : null}
    </>
  );
}

function jobStatusMove(job: JobDetailRecord, to: JobStatus, intl: IntlShape): JobStatusMove {
  const step = (status: JobStatus) => ({
    status,
    label: intl.formatMessage(getJobDisplayStatusMessage({ ...job, status })),
  });
  return { from: step(job.status), to: step(to) };
}

function untranslatedLinkRenderer(href: string): UntranslatedLinkRenderer {
  return function renderUntranslatedLink({ kind, children }) {
    return kind === "button" ? (
      <Button autoFocus render={<OrgNavLink href={href} />}>
        {children}
      </Button>
    ) : (
      <OrgNavLink href={href} className="w-fit font-medium underline underline-offset-4">
        {children}
      </OrgNavLink>
    );
  };
}

/** A task given to a group that nobody has claimed yet. */
function isUnclaimedTask(job: JobDetailRecord): boolean {
  return job.assignmentMode === "claim" && !job.ownerUserId && isOpenOrWaitingTask(job);
}

function isOpenOrWaitingTask(job: JobDetailRecord): boolean {
  return job.status === "waiting_for_review" || isWaitingTask(job);
}

/** What the reader may answer to the task, or null when there is nothing to answer. */
function taskAnswerState(
  job: JobDetailRecord,
  currentUserId: string | undefined,
  worksOnJobs: boolean,
): TaskAnswerState | null {
  if (!worksOnJobs || currentUserId === undefined) return null;
  if (job.claimableByMe) return "available";
  if (job.ownerUserId !== currentUserId) return null;
  if (isUnansweredTask(job)) return "offered";
  // A task with an audience has its own Give back, which returns it to the group.
  const direct = !job.assignmentMode || job.assignmentMode === "direct";
  return direct && job.ownerAcceptedAt && isOpenOrWaitingTask(job) ? "accepted" : null;
}

/** Whether the owner accepted the task, and who declined it, for the people who hand it out. */
function answerProperties(job: JobDetailRecord, intl: IntlShape) {
  const properties = [];
  if (isUnansweredTask(job) || (job.ownerAcceptedAt && job.ownerUserId !== job.createdByUserId)) {
    properties.push({
      id: "answer",
      icon: CheckCircleIcon,
      label: intl.formatMessage(taskAnswerMessages.answerLabel),
      value: job.ownerAcceptedAt
        ? intl.formatMessage(taskAnswerMessages.answerAccepted, {
            date: formatDay(job.ownerAcceptedAt, intl),
          })
        : intl.formatMessage(taskAnswerMessages.answerPending),
    });
  }
  // Someone given the task again after they declined it is asked again.
  const declines = (job.declinedBy ?? []).filter(({ userId }) => userId !== job.ownerUserId);
  if (declines.length > 0) {
    properties.push({
      id: "declined-by",
      icon: XCircleIcon,
      label: intl.formatMessage(taskAnswerMessages.declinedByLabel),
      value: <TaskDeclines declines={declines} />,
    });
  }
  return properties;
}
