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
  ArrowClockwiseIcon,
  ArrowCounterClockwiseIcon,
  ArrowSquareOutIcon,
  ArrowUUpLeftIcon,
  CheckCircleIcon,
  CheckIcon,
  CubeIcon,
  DotsThreeIcon,
  HandGrabbingIcon,
  LinkIcon,
  ListBulletsIcon,
  PlugIcon,
  StopCircleIcon,
  UsersIcon,
  XCircleIcon,
} from "@phosphor-icons/react";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { FailureNotice, useFailureNotice } from "@/components/ui/failure-notice";
import { CancelledIcon } from "@/components/ui/app-icons";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { StatusPanel } from "@/components/ui/status-panel";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { modelMessages } from "@/components/model-picker/model-picker.messages";
import { modelPickerMessages } from "@/packages/choosing-models/model-picker.messages";
import { ProviderLogo } from "@/packages/choosing-models/provider-logo";
import { formatModelName } from "@/lib/models/format-model-name";
import { livePollInterval, useProjectStatusChanges } from "@/lib/harmonia/use-project-status";
import { choiceProviderLabel } from "@/lib/providers/shared/model-preferences";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MarkdownPreview } from "@/packages/editing-markdown/markdown-content";
import { TaskReport } from "@/components/reports/task-report";
import { useAppShellBreadcrumbAppend } from "@/components/app-shell/store/use-app-shell-breadcrumb";
import { apiClient } from "@/lib/api-client-instance";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  buildJobContentEditorHref,
  canOpenJobContentEditor,
} from "@/lib/projects/job-content-editor-routing";
import {
  isAgentAssignedJob,
  readJobFailureDetails,
  shouldShowJobFailureDetails,
} from "@/lib/projects/jobs/job-failure-details";

import { getJobDisplayStatusMessage } from "../../../../../jobs/_components/jobs-page-view.messages";
import { getProviderPayloadString } from "../../../../../jobs/_components/provider-crowdin-job-display";
import { buildJobDetailHref } from "../../../../../jobs/_components/jobs-view-helpers";

import { isJobStatusActive } from "./build-job-activity";
import { hasJobActivityFeed, JobActivitySection } from "./job-activity-section";
import type { JobStatusAction } from "./job-status-control";
import {
  AGENT_JOB_PANEL_PROPERTY_IDS,
  JobAgentStatusPanel,
  jobStatusIcon,
} from "./job-agent-status-panel";
import { jobActivityViewMessages } from "./job-activity-view.messages";
import { jobAgentStatusPanelMessages } from "./job-agent-status-panel.messages";
import {
  JOB_PANEL_PROPERTY_IDS,
  JobPropertiesGroup,
  type JobPanelField,
} from "./job-properties-group";
import { NativeJobOwnerField, TeamTaskHandOutField } from "./job-detail-assignee-field";
import { JobDetailEditableTitle } from "./job-detail-editable-title";
import { jobDetailEditableTitleMessages as titleMessages } from "./job-detail-editable-title.messages";
import {
  getInputPayloadMetadataDescription,
  jobDetailTaskLayoutFromRecord,
  shortJobTitle,
} from "./job-detail-layout-helpers";
import { JobDetailTaskView } from "./job-detail-task-view";
import type { JobDetailRecord } from "./job-detail-types";
import { JobFailureNotice } from "./job-failure-notice";
import { JobProviderDetailSection } from "./job-provider-detail-section";
import { NativeJobDescriptionField } from "./native-job-description-field";
import { JobComesAfterField } from "./job-comes-after-field";
import { jobComesAfterFieldMessages } from "./job-comes-after-field.messages";
import { JobFilesSection } from "./job-files-section";
import { JobUrgentField } from "./job-urgent-field";
import { NativeJobDueDateField } from "./native-job-due-date-field";
import {
  isNativeFileTranslationJob,
  NativeJobSourceFilesSection,
} from "./native-job-detail-helpers";
import { reportsQueryKey } from "@/components/reports/reports-queries";
import { isUnansweredTask, isWaitingTask, taskStepOfJob } from "@/lib/projects/jobs/person-task";
import { readJobTargetLocales } from "@/lib/projects/jobs/job-target-locales";
import { Text } from "@/components/ui/typography";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { isClosedJobStatus } from "@/packages/tracking-jobs/job-status";
import { urgentBadgeMessages } from "@/packages/tracking-jobs/urgent-badge.messages";
import { JOB_ACTIVITY_POLL_INTERVAL_MS, useJobActivity } from "./use-job-activity";
import { JobReferenceFiles } from "./job-reference-files";
import { JobOpenQueriesNotice } from "./job-open-queries-notice";
import { TaskAnswerActions, type TaskAnswerState } from "./task-answer-actions";
import { taskAnswerMessages } from "./task-answer.messages";
import { TaskAudienceDialog } from "./task-audience-dialog";
import { nativeJobDetailContentMessages as messages } from "./native-job-detail-content.messages";
import { readJobModel } from "./job-model";
import {
  canCancelJob,
  canMarkJobFailed,
  canMarkTaskDone,
  canReopenTask,
  canRetryJob,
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

/** The task's editor, showing only its strings that are not translated yet. */
function untranslatedStringsHref(contentEditorHref: string) {
  const [path, query = ""] = contentEditorHref.split("?");
  const params = new URLSearchParams(query);
  params.set("queueFilter", "untranslated");
  return `${path}?${params.toString()}`;
}

/** Mark done stopped because queries are still open on the task's languages. */
class OpenQueriesBlockMarkDoneError extends Error {
  constructor(readonly count: number) {
    super("open_queries");
    this.name = "OpenQueriesBlockMarkDoneError";
  }
}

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
  /** Managers reopen any done task; others only a task they created. */
  canManageAnyJobs?: boolean;
  currentUserId?: string;
}) {
  const [markFailedDialogOpen, setMarkFailedDialogOpen] = useState(false);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [markDoneDialogOpen, setMarkDoneDialogOpen] = useState(false);
  const [reopenDialogOpen, setReopenDialogOpen] = useState(false);
  const [audienceDialogOpen, setAudienceDialogOpen] = useState(false);
  // Set when Mark done stopped on open queries; the dialog then offers to finish anyway.
  const [openQueriesBlockingCount, setOpenQueriesBlockingCount] = useState<number | null>(null);
  // Set when Mark done stopped on untranslated strings; a reviewer or manager may then complete
  // the task anyway.
  const [untranslatedBlockingCount, setUntranslatedBlockingCount] = useState<number | null>(null);
  const intl = useIntl();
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
    refetchInterval: (query) =>
      isAtWork(query.state.data)
        ? livePollInterval(isJobLive, query, JOB_ACTIVITY_POLL_INTERVAL_MS)
        : false,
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
    mutationFn: async () => {
      try {
        const body = await goSvcClient.job.retry<JobDetailRecord>(organizationSlug, jobId);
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
        setUntranslatedBlockingCount(error.count);
        return;
      }
      if (error instanceof OpenQueriesBlockMarkDoneError) {
        // Keep the dialog open: it now lists the open queries and offers to finish anyway.
        setOpenQueriesBlockingCount(error.count);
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
      if (gaveBack.current) toast.success(intl.formatMessage(messages.taskReleased));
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

  const jobActionPending =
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
  const followUpHref =
    job && failureDetails?.followUpJobId
      ? buildJobDetailHref(organizationSlug, projectId, failureDetails.followUpJobId)
      : null;
  const contentEditorHref = job
    ? buildJobContentEditorHref(organizationSlug, projectId, job)
    : null;
  // Through a task, the editor is the owner's: a team's manager opens it once the task is theirs.
  const showCatAction =
    job && !(taskOwnerOnly && job.ownerUserId !== currentUserId)
      ? canOpenJobContentEditor(job)
      : false;
  const isProviderBacked = Boolean(job && isProviderBackedJob(job));
  const openQueryLocales =
    job &&
    !isProviderBacked &&
    job.projectId &&
    (job.status === "queued" || job.status === "running" || job.status === "waiting_for_review")
      ? readJobTargetLocales(job.inputPayload)
      : [];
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
  const audienceText =
    (job?.assignmentMode === "claim" || job?.assignmentMode === "auto") &&
    job.audience &&
    job.audience.length > 0
      ? job.audience
          .map((entry) =>
            entry.roles && entry.roles.length > 0
              ? intl.formatMessage(messages.taskAudienceEntryWithRoles, {
                  name: entry.name,
                  roles: entry.roles.map((role) => role.replaceAll("_", " ")).join(", "),
                })
              : entry.name,
          )
          .join(", ")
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
    audienceText || canEditAudience
      ? [
          ...editableProperties,
          {
            id: "audience",
            icon: UsersIcon,
            label: intl.formatMessage(messages.taskAudienceLabel),
            value: (
              <Row
                tagName="span"
                spacing="1u"
                alignY="center"
                wrap="wrap"
                constrainChildren={false}
                width="auto"
              >
                <Text tagName="span" size="inherit">
                  {audienceText ?? intl.formatMessage(messages.taskAudienceOnePerson)}
                </Text>
                {canEditAudience ? (
                  <Button
                    size="xs"
                    variant="ghost"
                    disabled={propertyEditDisabled}
                    onClick={() => setAudienceDialogOpen(true)}
                  >
                    <FormattedMessage {...messages.editTaskAudience} />
                  </Button>
                ) : null}
                {done.markAt("audience")}
              </Row>
            ),
          },
        ]
      : editableProperties;
  const withAnswers =
    job && !taskOwnerOnly ? [...withAudience, ...answerProperties(job, intl)] : withAudience;
  const model = job ? readJobModel(job) : null;
  const modelProperties = model
    ? [
        {
          id: "model",
          icon: CubeIcon,
          label: intl.formatMessage(modelMessages.model),
          value: (
            <Box tagName="span" display="inline-flex" alignY="center" spacing="1u">
              <ProviderLogo provider={model.provider} />
              {formatModelName(model.id)}
            </Box>
          ),
        },
        {
          id: "connection",
          icon: PlugIcon,
          label: intl.formatMessage(modelMessages.connection),
          value:
            model.source === "managed"
              ? intl.formatMessage(modelPickerMessages.managed)
              : intl.formatMessage(modelMessages.ownHeading, {
                  provider: choiceProviderLabel(model.provider),
                }),
        },
      ]
    : [];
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
              <JobComesAfterField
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
  const showCancel = Boolean(job && canManageThisJob && canCancelJob(job));
  const showMarkFailed = Boolean(job && canManageThisJob && canMarkJobFailed(job));
  const showReopen = Boolean(job && canManageThisJob && canReopenTask(job));
  const showMarkDone = Boolean(
    job &&
    (canEditJobFields || (taskOwnerOnly && canMarkOwnTaskDone)) &&
    canMarkTaskDone(job) &&
    (canMarkAnyTaskDone || (currentUserId !== undefined && job.ownerUserId === currentUserId)),
  );
  // The same actions as the header's, where the status itself stands.
  const statusActions: JobStatusAction[] = [
    ...(showMarkDone
      ? [
          {
            id: "mark-done",
            icon: CheckCircleIcon,
            label: <FormattedMessage {...messages.markTaskDone} />,
            onSelect: () => setMarkDoneDialogOpen(true),
          },
        ]
      : []),
    ...(showReopen
      ? [
          {
            id: "reopen",
            icon: ArrowCounterClockwiseIcon,
            label: <FormattedMessage {...messages.reopenTask} />,
            onSelect: () => setReopenDialogOpen(true),
          },
        ]
      : []),
    ...(showRetry
      ? [
          {
            id: "retry",
            icon: ArrowClockwiseIcon,
            label: <FormattedMessage {...messages.retryJob} />,
            onSelect: () => retryJob.mutate(),
          },
        ]
      : []),
    ...(showCancel
      ? [
          {
            id: "cancel",
            icon: CancelledIcon,
            label: <FormattedMessage {...messages.cancelJob} />,
            onSelect: () => setCancelDialogOpen(true),
          },
        ]
      : []),
    ...(showMarkFailed
      ? [
          {
            id: "mark-failed",
            icon: StopCircleIcon,
            label: <FormattedMessage {...messages.markAsFailed} />,
            destructive: true,
            onSelect: () => setMarkFailedDialogOpen(true),
          },
        ]
      : []),
  ];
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
              <JobUrgentField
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
  const mayAssign = canHandOutTask || (isNativeEditable && !taskOwnerOnly);
  const panelProperties = {
    statusLabel: job ? intl.formatMessage(getJobDisplayStatusMessage(job)) : "",
    statusActions: statusActions.map((action) => ({
      ...action,
      onSelect: () => {
        actedIn.current = "status";
        action.onSelect();
      },
    })),
    statusDone: done.markAt("status"),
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
  const retryInNotice = isFailed && showRetry && showFailureNotice;
  const retryInHeader = showRetry && !retryInNotice;
  const retryButton = (
    <Button
      size="sm"
      variant={isFailed ? "default" : "outline"}
      pending={retryJob.isPending}
      pendingLabel={<FormattedMessage {...messages.retrying} />}
      disabled={jobActionPending}
      onClick={() => retryJob.mutate()}
    >
      <ArrowClockwiseIcon data-icon="inline-start" />
      <FormattedMessage {...messages.retryJob} />
    </Button>
  );

  const failureNotice =
    showFailureNotice && failureDetails
      ? {
          details: failureDetails,
          followUpHref,
          variant: isFailed ? ("failed" as const) : ("partial" as const),
          action: retryInNotice ? retryButton : null,
          actionNotice: retryInNotice ? failure.notice : null,
        }
      : null;

  // One filled button per status: Retry on a failed job, the editor otherwise.
  // Destructive and rare actions sit in the overflow menu.
  const headerActions = job ? (
    <Box
      display="flex"
      flexWrap="wrap"
      alignY="center"
      spacing="1u"
      onClickCapture={() => {
        actedIn.current = "header";
      }}
    >
      {job.externalUrl ? (
        <Button
          render={
            <a href={job.externalUrl} target="_blank" rel="noreferrer noopener">
              <ArrowSquareOutIcon />
              <FormattedMessage
                {...messages.openInProvider}
                values={{ providerKind: job.externalProviderKind }}
              />
            </a>
          }
          size="sm"
          variant="outline"
        />
      ) : null}
      {canMarkOwnTaskDone && job.claimableByMe ? (
        <Button
          size="sm"
          variant="default"
          disabled={jobActionPending}
          onClick={() => claimTask.mutate("claim")}
        >
          <HandGrabbingIcon />
          <FormattedMessage {...messages.claimTask} />
        </Button>
      ) : null}
      {answerState ? (
        <TaskAnswerActions
          organizationSlug={organizationSlug}
          jobId={jobId}
          state={answerState}
          disabled={jobActionPending}
          failure={failure}
          onAnswered={async (answer) => {
            await queryClient.invalidateQueries({ queryKey: ["jobs", organizationSlug] });
            if (answer === "declined" && taskOwnerOnly) {
              // The task was all they could see of the project, so the page ends here.
              toast.success(intl.formatMessage(taskAnswerMessages.declined));
              router.replace(myJobsHref);
              return;
            }
            await queryClient.invalidateQueries({ queryKey: jobQueryKey });
            if (answer !== "refused") {
              showActionDone(
                intl.formatMessage(
                  answer === "accepted" ? taskAnswerMessages.accepted : taskAnswerMessages.declined,
                ),
              );
            }
            router.refresh();
          }}
        />
      ) : null}
      {answerState !== "offered" &&
      (job.assignmentMode === "claim" || job.assignmentMode === "auto") &&
      currentUserId !== undefined &&
      job.ownerUserId === currentUserId &&
      isOpenOrWaitingTask(job) ? (
        <Button
          size="sm"
          variant="outline"
          disabled={jobActionPending}
          onClick={() => claimTask.mutate("release")}
        >
          <ArrowUUpLeftIcon />
          <FormattedMessage {...messages.releaseTask} />
        </Button>
      ) : null}
      {showMarkDone ? (
        <Button
          size="sm"
          variant="outline"
          disabled={jobActionPending}
          onClick={() => setMarkDoneDialogOpen(true)}
        >
          <CheckCircleIcon />
          <FormattedMessage {...messages.markTaskDone} />
        </Button>
      ) : null}
      {showReopen ? (
        <Button
          size="sm"
          variant="outline"
          disabled={jobActionPending}
          onClick={() => setReopenDialogOpen(true)}
        >
          <ArrowCounterClockwiseIcon />
          <FormattedMessage {...messages.reopenTask} />
        </Button>
      ) : null}
      {showCatAction && contentEditorHref ? (
        <Button
          size="sm"
          variant={
            (isFailed && showRetry) || job.claimableByMe || answerState === "offered"
              ? "outline"
              : "default"
          }
          render={<Link href={contentEditorHref} />}
        >
          <ListBulletsIcon />
          <FormattedMessage {...messages.openEditor} />
        </Button>
      ) : null}
      {retryInHeader ? retryButton : null}
      {showCancel || showMarkFailed ? (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                type="button"
                size="icon-sm"
                variant="outline"
                disabled={jobActionPending}
                aria-label={intl.formatMessage(messages.moreActions)}
              />
            }
          >
            <DotsThreeIcon />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {showCancel ? (
              <DropdownMenuItem onClick={() => setCancelDialogOpen(true)}>
                <CancelledIcon />
                <FormattedMessage {...messages.cancelJob} />
              </DropdownMenuItem>
            ) : null}
            {showMarkFailed ? (
              <DropdownMenuItem variant="destructive" onClick={() => setMarkFailedDialogOpen(true)}>
                <StopCircleIcon />
                <FormattedMessage {...messages.markAsFailed} />
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </Box>
  ) : null;

  return (
    <>
      <JobDetailTaskView
        jobId={jobId}
        organizationSlug={organizationSlug}
        projectId={projectId}
        headerDone={done.markAt("header")}
        headerNotice={retryInNotice ? null : failure.notice}
        title={
          <JobDetailEditableTitle
            title={layout?.title ?? jobId}
            editable={isNativeEditable}
            disabled={jobActionPending || saveTitle.isPending}
            onSave={async (nextTitle) => {
              await saveTitle.mutateAsync(nextTitle);
            }}
          />
        }
        metrics={layout?.metrics ?? []}
        properties={[...properties, ...modelProperties].filter(
          ({ id }) => !id || !panelPropertyIds.includes(id),
        )}
        statusPanel={
          !job || isProviderBacked ? undefined : showAgentPanel ? (
            <JobAgentStatusPanel
              jobStatus={job.status}
              targetLocales={readJobTargetLocales(job.inputPayload)}
              laterOpenJobCount={laterOpenJobCount}
              activity={activity}
              properties={panelProperties}
            />
          ) : (
            <StatusPanel aria-label={intl.formatMessage(jobAgentStatusPanelMessages.panel)}>
              <JobPropertiesGroup {...panelProperties} statusIcon={jobStatusIcon(job.status)} />
            </StatusPanel>
          )
        }
        secondaryProperties={layout?.secondaryProperties ?? []}
        headerActions={headerActions}
        isLoading={jobQuery.isLoading || taskNoLongerOpen}
        error={jobQuery.isError ? jobQuery.error : undefined}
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
        referenceFiles={
          job && !isProviderBacked && job.projectId ? (
            <JobReferenceFiles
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
                  <JobFilesSection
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
                <TaskReport
                  organizationSlug={organizationSlug}
                  jobId={jobId}
                  defaultStep={job.kind === "proofread" ? "review" : "translation"}
                />
              )
            : undefined
        }
        renderExtraMain={
          showFailureNotice ||
          openQueryLocales.length > 0 ||
          (job && (isProviderBackedJob(job) || hasActivity))
            ? () => (
                <>
                  {openQueryLocales.length > 0 ? (
                    <JobOpenQueriesNotice
                      organizationSlug={organizationSlug}
                      projectId={projectId}
                      targetLocales={openQueryLocales}
                    />
                  ) : null}
                  {job && hasActivity ? (
                    <JobActivitySection
                      organizationSlug={organizationSlug}
                      projectId={projectId}
                      job={job}
                      activity={activity}
                      failureNotice={failureNotice}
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
                      showProviderMetadata={false}
                    />
                  ) : null}
                </>
              )
            : undefined
        }
      />

      <ConfirmDialog
        open={markFailedDialogOpen}
        onOpenChange={(open) => {
          setMarkFailedDialogOpen(open);
          setDialogFailure(undefined);
        }}
        title={<FormattedMessage {...messages.markFailedTitle} />}
        description={<FormattedMessage {...messages.markFailedDescription} />}
        cancelLabel={<FormattedMessage {...messages.cancel} />}
        confirmLabel={<FormattedMessage {...messages.markFailedConfirm} />}
        icon={StopCircleIcon}
        destructive
        pending={markJobFailed.isPending}
        error={dialogFailure}
        onConfirm={() => markJobFailed.mutate()}
      />

      {job && audienceDialogOpen ? (
        <TaskAudienceDialog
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

      <AlertDialog
        open={markDoneDialogOpen}
        onOpenChange={(open) => {
          if (!markTaskDone.isPending) {
            setMarkDoneDialogOpen(open);
            setDialogFailure(undefined);
            if (!open) {
              setOpenQueriesBlockingCount(null);
              setUntranslatedBlockingCount(null);
            }
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <FormattedMessage {...messages.markTaskDoneTitle} />
            </AlertDialogTitle>
            <AlertDialogDescription>
              {untranslatedBlockingCount !== null ? (
                <FormattedMessage
                  {...(canMarkAnyTaskDone
                    ? messages.markTaskDoneUntranslatedManager
                    : messages.markTaskDoneUntranslated)}
                  values={{ count: untranslatedBlockingCount }}
                />
              ) : openQueriesBlockingCount !== null ? (
                <FormattedMessage
                  {...messages.markTaskDoneOpenQueries}
                  values={{ count: openQueriesBlockingCount }}
                />
              ) : (
                <FormattedMessage {...messages.markTaskDoneDescription} />
              )}
            </AlertDialogDescription>
            {untranslatedBlockingCount !== null && contentEditorHref ? (
              <Link
                href={untranslatedStringsHref(contentEditorHref)}
                className="w-fit text-sm font-medium text-foreground underline underline-offset-4"
              >
                <FormattedMessage {...messages.showUntranslatedStrings} />
              </Link>
            ) : null}
          </AlertDialogHeader>
          {dialogFailure ? <FailureNotice title={dialogFailure} /> : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={markTaskDone.isPending}>
              <FormattedMessage {...messages.keepTaskOpen} />
            </AlertDialogCancel>
            {untranslatedBlockingCount === null || canMarkAnyTaskDone ? (
              <Button
                pending={markTaskDone.isPending}
                pendingLabel={<FormattedMessage {...messages.markingTaskDone} />}
                onClick={() =>
                  markTaskDone.mutate({
                    acknowledgeOpenQueries: openQueriesBlockingCount !== null,
                    ...(untranslatedBlockingCount !== null
                      ? { completeWithUntranslated: true }
                      : {}),
                  })
                }
              >
                <CheckIcon data-icon="inline-start" />
                {untranslatedBlockingCount !== null ? (
                  <FormattedMessage {...messages.completeTaskAnyway} />
                ) : openQueriesBlockingCount !== null ? (
                  <FormattedMessage {...messages.markTaskDoneAnyway} />
                ) : (
                  <FormattedMessage {...messages.markTaskDone} />
                )}
              </Button>
            ) : null}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ConfirmDialog
        open={reopenDialogOpen}
        onOpenChange={(open) => {
          setReopenDialogOpen(open);
          setDialogFailure(undefined);
        }}
        title={<FormattedMessage {...messages.reopenTaskTitle} />}
        description={<FormattedMessage {...messages.reopenTaskDescription} />}
        cancelLabel={<FormattedMessage {...messages.cancel} />}
        confirmLabel={<FormattedMessage {...messages.reopenTask} />}
        icon={ArrowCounterClockwiseIcon}
        pending={reopenTask.isPending}
        error={dialogFailure}
        onConfirm={() => reopenTask.mutate()}
      />

      <AlertDialog
        open={cancelDialogOpen}
        onOpenChange={(open) => {
          if (!cancelJob.isPending) {
            setCancelDialogOpen(open);
            setDialogFailure(undefined);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <FormattedMessage {...messages.cancelJobTitle} />
            </AlertDialogTitle>
            <AlertDialogDescription>
              {laterOpenJobCount > 0 ? (
                <FormattedMessage
                  {...messages.cancelChainedJobDescription}
                  values={{ count: laterOpenJobCount }}
                />
              ) : (
                <FormattedMessage {...messages.cancelJobDescription} />
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {dialogFailure ? <FailureNotice title={dialogFailure} /> : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={cancelJob.isPending}>
              <FormattedMessage {...messages.keepJob} />
            </AlertDialogCancel>
            {laterOpenJobCount > 0 ? (
              <>
                <Button
                  variant="outline"
                  disabled={cancelJob.isPending}
                  onClick={() => cancelJob.mutate({ cascade: false })}
                >
                  <FormattedMessage {...messages.skipThisStep} />
                </Button>
                <Button
                  variant="destructive"
                  pending={cancelJob.isPending}
                  pendingLabel={<FormattedMessage {...messages.cancelling} />}
                  onClick={() => cancelJob.mutate({ cascade: true })}
                >
                  <CancelledIcon data-icon="inline-start" />
                  <FormattedMessage {...messages.cancelWithLaterSteps} />
                </Button>
              </>
            ) : (
              <Button
                variant="destructive"
                pending={cancelJob.isPending}
                pendingLabel={<FormattedMessage {...messages.cancelling} />}
                onClick={() => cancelJob.mutate({ cascade: false })}
              >
                <CancelledIcon data-icon="inline-start" />
                <FormattedMessage {...messages.cancelJob} />
              </Button>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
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
            date: intl.formatDate(job.ownerAcceptedAt, { month: "short", day: "numeric" }),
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
      value: (
        <Rows spacing="0.5u">
          {declines.map(({ userId, name, reason }) => (
            <Text key={userId} tagName="span" size="inherit">
              {reason
                ? intl.formatMessage(taskAnswerMessages.declinedByWithReason, { name, reason })
                : name}
            </Text>
          ))}
        </Rows>
      ),
    });
  }
  return properties;
}
