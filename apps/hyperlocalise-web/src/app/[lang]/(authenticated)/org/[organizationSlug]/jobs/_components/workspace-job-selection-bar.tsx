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
import { useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { useFailureNotice } from "@/components/ui/failure-notice";
import { operationProgressMessages } from "@/components/ui/operation-progress.messages";
import { useSelectionResult } from "@/components/ui/selection-result";
import { useAction } from "@/hooks/use-action";
import { useBulkRun } from "@/hooks/use-bulk-run";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import type { GoSvcBulkJobActionResult } from "@/lib/go-svc/go-svc-job-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type {
  CustomField,
  CustomFieldValue,
} from "@/packages/custom-fields/defining-fields/custom-field";
import { FieldSelectionAction } from "@/packages/custom-fields/listing-by-fields/field-selection-action";
import { JobDueDateDialog } from "@/packages/jobs/tracking-jobs/job-due-date-form";
import type { JobMenuEditing, JobMenuTarget } from "@/packages/jobs/tracking-jobs/job-row-menu";
import {
  JobSelectionBar,
  type JobSelectionAction,
  type JobSelectionConfirm,
  type SelectedJob,
} from "@/packages/jobs/tracking-jobs/job-selection-bar";
import { isClosedJobStatus } from "@/packages/jobs/tracking-jobs/job-status";

import { getJobName, getJobTargetLocaleIds, type JobRow } from "./job-row";
import { workspaceJobSelectionBarMessages as messages } from "./workspace-job-selection-bar.messages";

/** Small enough that the count moves often; each job is saved on its own, so a split is safe. */
const JOBS_PER_REQUEST = 10;
/** Deleting is one fast step on the server, so it goes out whole, up to what one request takes. */
const DELETED_JOBS_PER_REQUEST = 100;

type BulkAction =
  | {
      action: "update";
      changes: { ownerWorkosUserId?: string | null; dueAt?: string | null; urgent?: boolean };
    }
  | { action: "cancel"; cascade?: boolean }
  | { action: "delete" }
  | { action: "dismiss_failures" };

type SkippedMessage =
  | typeof messages.notFoundSkipped
  | typeof messages.cancelSkipped
  | typeof messages.ownerSkipped
  | typeof messages.tmsSkipped
  | typeof messages.updateSkipped
  | typeof messages.deleteSkipped
  | typeof messages.dismissSkipped;

const OWNER_FAILURES = new Set([
  "owner_not_found",
  "vendor_owner_not_allowed",
  "assignee_not_in_task_audience",
  "assignee_same_as_previous_review",
  "assignee_not_assignable",
  "team_not_assignable",
]);

/** Why one job could not take a bulk action, in words for the person who ran it. */
function skippedMessage(action: BulkAction["action"], error: string | undefined): SkippedMessage {
  if (error === "job_not_found") return messages.notFoundSkipped;
  if (error === "job_finished") return messages.cancelSkipped;
  if (error === "provider_job_not_updatable") return messages.tmsSkipped;
  if (error && OWNER_FAILURES.has(error)) return messages.ownerSkipped;
  if (error === "job_action_unavailable") {
    // A cancel refuses a job that is not open; a delete one that is running or from a TMS.
    if (action === "cancel") return messages.cancelSkipped;
    if (action === "delete") return messages.deleteSkipped;
    if (action === "dismiss_failures") return messages.dismissSkipped;
  }
  return messages.updateSkipped;
}

/**
 * Sums up a bulk action's results: the ticked jobs it changed, the later tasks a cascading cancel
 * took with them (ticked ones are counted once, as ticked), and the failures by reason, so each
 * reason gets its own message.
 */
export function summarizeBulkJobResults(
  action: BulkAction["action"],
  jobs: readonly GoSvcBulkJobActionResult[],
) {
  const changedIds = jobs.filter((job) => job.outcome !== "failed").map((job) => job.id);
  const selected = new Set(jobs.map((job) => job.id));
  const laterIds = new Set(
    jobs.flatMap((job) => job.cancelledLaterJobIds ?? []).filter((id) => !selected.has(id)),
  );
  const skipped = new Map<SkippedMessage, number>();
  for (const job of jobs) {
    if (job.outcome !== "failed") continue;
    const message = skippedMessage(action, job.error);
    skipped.set(message, (skipped.get(message) ?? 0) + 1);
  }
  return { changedIds, laterCount: laterIds.size, skipped: [...skipped] };
}

/** The server doesn't delete a job that is running or from a TMS. */
const isDeletable = (job: JobRow) => job.status !== "running" && !job.externalProviderKind;

const isCancellable = (job: JobRow) => !isClosedJobStatus(job.status) && !job.externalProviderKind;

const isDismissable = (job: JobRow) =>
  job.status === "failed" && !job.failureSettled && !job.externalProviderKind;

function readAssignee(job: JobRow, memberId: string | null): JobMenuTarget["assignee"] {
  if (job.assigneeType === "agent") return "agent";
  const [name] = job.externalAssignedUsers ?? [];
  return name ? { id: memberId, name } : null;
}

function memberLabel(member: { displayName: string; email: string }) {
  return member.displayName.trim() || member.email;
}

/**
 * What people who manage jobs can do with them: the `JobSelectionBar` for the ticked jobs, and what
 * the menu of a job can change. The menu acts on every ticked job when it opens on one of them, and
 * otherwise on its own job. The bar says how both went. Jobs change a few at a time; those that cannot take it (a running job cannot be deleted, a finished one
 * cannot be cancelled) stay ticked and are counted in the message, so the person sees which are
 * left.
 */
export function WorkspaceJobActions({
  organizationSlug,
  selectedJobIds,
  jobs,
  fields,
  onSetField,
  onSelectAll,
  onClearSelection,
  onJobsSettled,
  children,
}: {
  organizationSlug: string;
  selectedJobIds: readonly string[];
  /** The jobs the list shows. */
  jobs: readonly JobRow[];
  /** The workspace's own fields on jobs. */
  fields?: readonly CustomField[];
  /** Gives the jobs the same value of a field. Fails with the reason to show. */
  onSetField?: (
    jobIds: readonly string[],
    field: CustomField,
    value: CustomFieldValue,
  ) => Promise<void>;
  onSelectAll: () => void;
  onClearSelection: () => void;
  /** Called with the jobs the action changed, so they can be unticked. */
  onJobsSettled: (changedJobIds: string[]) => void;
  /** Draws the jobs with the bar below them. */
  children: (actions: {
    selectionBar: ReactNode;
    editing: (jobId: string) => JobMenuEditing | null;
  }) => ReactNode;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const actionResult = useSelectionResult();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const [peopleWanted, setPeopleWanted] = useState(false);
  /** The jobs that a row's menu asked about, for a question or a calendar. */
  const [menuJobIds, setMenuJobIds] = useState<readonly string[] | null>(null);
  const [pickingDueDate, setPickingDueDate] = useState(false);
  const [confirm, setConfirm] = useState<JobSelectionConfirm | null>(null);
  const count = selectedJobIds.length;
  const selectedJobs = jobs.filter((job) => selectedJobIds.includes(job.id));

  const membersQuery = useQuery({
    queryKey: ["workspace-members", organizationSlug] as const,
    enabled: peopleWanted,
    queryFn: async () => {
      try {
        return await goSvcClient.member.list(organizationSlug);
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.membersLoadFailed)), {
          cause: error,
        });
      }
    },
  });
  const members = (membersQuery.data?.members ?? []).filter((member) => member.status === "active");

  const bulkRun = useBulkRun<BulkAction["action"]>();
  const runBulkAction = async (
    input: BulkAction,
    actionJobIds: readonly string[] = selectedJobIds,
  ) => {
    const { action } = input;
    failure.clear();
    actionResult.clear();
    const results: GoSvcBulkJobActionResult[] = [];
    // Jobs that a cascading cancel took along in an earlier request count as cancelled.
    const cancelledLater = new Set<string>();
    const result = await bulkRun.run(action, {
      items: actionJobIds,
      batchSize: action === "delete" ? DELETED_JOBS_PER_REQUEST : JOBS_PER_REQUEST,
      run: async (batch) => {
        const jobIds = batch.filter((id) => !cancelledLater.has(id));
        const alreadyCancelled = batch
          .filter((id) => cancelledLater.has(id))
          .map((id): GoSvcBulkJobActionResult => ({ id, outcome: "cancelled" }));
        const jobs =
          jobIds.length > 0
            ? input.action === "dismiss_failures"
              ? (await goSvcClient.job.setFailuresDismissed(organizationSlug, jobIds, true)).jobs
              : (await goSvcClient.job.bulk(organizationSlug, { ...input, jobIds })).jobs
            : [];
        for (const job of jobs) {
          for (const id of job.cancelledLaterJobIds ?? []) cancelledLater.add(id);
        }
        const batchResults = [...alreadyCancelled, ...jobs];
        results.push(...batchResults);
        return batchResults;
      },
      failedItems: (jobs) => jobs.filter((job) => job.outcome === "failed").map((job) => job.id),
    });

    const { changedIds, laterCount, skipped } = summarizeBulkJobResults(action, results);
    // A cascade's count includes the later tasks it cancelled.
    const changedCount = changedIds.length + laterCount;
    const reasons = skipped.map(([message, count]) => intl.formatMessage(message, { count }));
    let title: string | undefined;
    if (result.skipped.length > 0) {
      reasons.unshift(intl.formatMessage(messages.stopped, { count: changedCount }));
    } else if (changedIds.length > 0) {
      const successMessage =
        action === "delete"
          ? messages.deleted
          : action === "dismiss_failures"
            ? messages.dismissed
            : action === "cancel"
              ? laterCount > 0
                ? messages.cancelledWithLater
                : messages.cancelled
              : messages.updated;
      title = intl.formatMessage(successMessage, { count: changedCount });
    }
    onJobsSettled(changedIds);
    // When no request went through, the dialog stays open to try again.
    if (results.length > 0) setConfirm(null);
    if (title || reasons.length > 0) actionResult.show({ title, reasons });
    if (result.firstError !== undefined) {
      const failedTitle = intl.formatMessage(messages.actionFailed);
      const answered = new Set(results.map((job) => job.id));
      failure.show(
        failedTitle,
        goSvcErrorMessage(result.firstError, failedTitle),
        // The dialog that is still open has its own button for this.
        results.length > 0 || action === "update" || action === "dismiss_failures"
          ? {
              label: intl.formatMessage(operationProgressMessages.retryFailed),
              onClick: () =>
                void runBulkAction(
                  input,
                  result.failed.filter((id) => !answered.has(id)),
                ),
            }
          : undefined,
      );
    }
    if (action === "dismiss_failures") {
      // The Overview and the project pages show failures too.
      for (const list of ["workspace-overview", "project-overview-jobs"]) {
        void queryClient.invalidateQueries({ queryKey: [list, organizationSlug] });
      }
    }
    await queryClient.invalidateQueries({ queryKey: ["jobs", organizationSlug] });
  };
  const setField = useAction({
    onStart: () => {
      failure.clear();
      actionResult.clear();
    },
    run: async ({
      jobIds,
      field,
      value,
    }: {
      jobIds: readonly string[];
      field: CustomField;
      value: CustomFieldValue;
    }) => onSetField?.(jobIds, field, value),
    // The jobs stay selected, because people often set another field after this one.
    onDone: (_result, { jobIds }) =>
      actionResult.show({
        title: intl.formatMessage(messages.updated, { count: jobIds.length }),
        reasons: [],
      }),
    onFail: (_input, error) => failure.show(intl.formatMessage(messages.actionFailed), error),
  });
  const isPending = bulkRun.isRunning || setField.isPending;
  // Jobs can be unticked while the action runs; its own count and progress stay as they were.
  const pendingCount = bulkRun.progress?.total ?? count;
  const countedProgress =
    bulkRun.action !== "delete" && pendingCount > JOBS_PER_REQUEST
      ? { ...bulkRun.progress, onStop: bulkRun.stop, isStopping: bulkRun.isStopping }
      : {};

  const changeConfirm = (next: JobSelectionConfirm | null) => {
    failure.clear();
    setConfirm(next);
  };

  const describe = (job: JobRow): SelectedJob => ({
    id: job.id,
    name: getJobName(job, intl),
    locales: getJobTargetLocaleIds(job),
    dismissable: isDismissable(job),
    deletable: isDeletable(job),
  });
  const jobsById = new Map(jobs.map((job) => [job.id, job]));
  const jobsOf = (jobIds: readonly string[]) => jobIds.flatMap((id) => jobsById.get(id) ?? []);
  const memberIdOf = (userId: string | null | undefined) =>
    members.find((member) => member.userId === userId)?.workosUserId ?? null;

  const runAction = (input: JobSelectionAction, jobIds: readonly string[]) => {
    switch (input.action) {
      case "update": {
        const { assigneeId, ...changes } = input.changes;
        void runBulkAction(
          {
            action: "update",
            changes:
              assigneeId === undefined ? changes : { ...changes, ownerWorkosUserId: assigneeId },
          },
          jobIds,
        );
        return;
      }
      case "cancel":
        void runBulkAction(input, jobIds);
        return;
      // Only the jobs it names, because one that was running may have finished since.
      case "delete":
        void runBulkAction({ action: "delete" }, input.jobIds);
        return;
      case "dismiss_failures":
        void runBulkAction({ action: "dismiss_failures" }, input.jobIds);
    }
  };

  const people = {
    list: members.map((member) => ({
      id: member.workosUserId,
      name: memberLabel(member),
      email: member.email,
      userId: member.userId,
      avatarUrl: member.avatarUrl,
      isCurrentUser: member.isCurrentUser,
      languages: member.languages,
      workload: member.workload,
      availability: member.availability,
    })),
    isLoading: membersQuery.isLoading,
    error: membersQuery.error?.message,
  };

  const editing = (jobId: string): JobMenuEditing | null => {
    const jobIds = selectedJobIds.includes(jobId) ? selectedJobIds : [jobId];
    const targets = jobsOf(jobIds);
    // The server doesn't change a job from a TMS.
    if (targets.every((job) => job.externalProviderKind)) return null;
    return {
      targets: targets.map((job) => ({
        id: job.id,
        assignee: readAssignee(job, memberIdOf(job.ownerUserId)),
        locales: getJobTargetLocaleIds(job),
        dueAt: job.dueAt ?? null,
        urgent: job.urgent === true,
        cancellable: isCancellable(job),
        deletable: isDeletable(job),
        dismissable: isDismissable(job),
      })),
      people,
      disabled: isPending,
      onOpen: () => setPeopleWanted(true),
      onAction: (input) => runAction(input, jobIds),
      onPickDueDate: () => {
        setMenuJobIds(jobIds);
        setPickingDueDate(true);
      },
      onConfirm: (next) => {
        // The question names the jobs that stay when it is about deleting.
        setMenuJobIds(
          next === "cancel" ? targets.filter(isCancellable).map((job) => job.id) : jobIds,
        );
        changeConfirm(next);
      },
    };
  };

  const asked = menuJobIds ? jobsOf(menuJobIds) : null;
  const selectionBar = (
    <>
      <JobDueDateDialog
        // Starts from the date of the jobs it opens for.
        key={menuJobIds?.join()}
        open={pickingDueDate}
        count={menuJobIds?.length ?? 1}
        value={asked && new Set(asked.map((job) => job.dueAt)).size === 1 ? asked[0]?.dueAt : null}
        onOpenChange={setPickingDueDate}
        onSubmit={(dueAt) => {
          setPickingDueDate(false);
          runAction({ action: "update", changes: { dueAt } }, menuJobIds ?? []);
        }}
      />
      <JobSelectionBar
        count={count}
        total={jobs.length}
        jobs={selectedJobs.map(describe)}
        question={
          menuJobIds
            ? { count: menuJobIds.length, jobs: jobsOf(menuJobIds).map(describe) }
            : undefined
        }
        people={{ ...people, onOpenChange: (open) => open && setPeopleWanted(true) }}
        confirm={confirm}
        onConfirmChange={(next) => {
          if (next) setMenuJobIds(null);
          changeConfirm(next);
        }}
        run={isPending ? { count: pendingCount, progress: countedProgress } : null}
        failure={failure.notice}
        result={actionResult}
        moreActions={
          fields && onSetField ? (
            <FieldSelectionAction
              fields={fields}
              onSet={(field, value) => setField.start({ jobIds: selectedJobIds, field, value })}
            />
          ) : null
        }
        onAction={(input) => runAction(input, confirm && menuJobIds ? menuJobIds : selectedJobIds)}
        onSelectAll={onSelectAll}
        onClear={onClearSelection}
      />
    </>
  );

  return children({ selectionBar, editing });
}
