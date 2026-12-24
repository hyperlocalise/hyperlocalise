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
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Calendar } from "@/components/ui/calendar";
import { DateInput } from "@/components/ui/date-input";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarBlankIcon,
  MinusIcon,
  ProhibitIcon,
  TrashIcon,
  UserCircleIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { JobsIcon, UrgentIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandItems,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DeleteDialog, DeleteDialogAffected } from "@/components/ui/delete-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LanguageList } from "@/components/ui/language";
import { Label } from "@/components/ui/label";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { OperationProgress } from "@/components/ui/operation-progress";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { SelectionBar, SelectionBarAction } from "@/components/ui/selection-bar";
import { useSelectionResult } from "@/components/ui/selection-result";
import { operationProgressMessages } from "@/components/ui/operation-progress.messages";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useBulkRun } from "@/hooks/use-bulk-run";
import type { GoSvcBulkJobActionResult } from "@/lib/go-svc/go-svc-job-api";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { displayTimeZone, endOfCalendarDay } from "@/lib/time-zone/calendar-day";

import { getJobName, getJobTargetLocaleIds, type JobRow } from "./job-row";
import { jobsBulkActionBarMessages as messages } from "./jobs-bulk-action-bar.messages";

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
  | { action: "delete" };

type ConfirmKind = "cancel" | "delete";

type SkippedMessage =
  | typeof messages.notFoundSkipped
  | typeof messages.cancelSkipped
  | typeof messages.ownerSkipped
  | typeof messages.tmsSkipped
  | typeof messages.updateSkipped
  | typeof messages.deleteSkipped;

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

function memberLabel(member: { displayName: string; email: string }) {
  return member.displayName.trim() || member.email;
}

/**
 * The bar shown under the jobs list while jobs are ticked. Each action runs on every ticked job;
 * jobs that cannot take it (a running job cannot be deleted, a finished one cannot be cancelled)
 * stay ticked and are counted in the message, so the person sees which are left.
 */
export function JobsBulkActionBar({
  organizationSlug,
  selectedJobIds,
  jobs,
  onSelectAll,
  onClearSelection,
  onJobsSettled,
}: {
  organizationSlug: string;
  selectedJobIds: readonly string[];
  /** The jobs the list shows. */
  jobs: readonly JobRow[];
  onSelectAll: () => void;
  onClearSelection: () => void;
  /** Called with the jobs the action changed, so they can be unticked. */
  onJobsSettled: (changedJobIds: string[]) => void;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const actionResult = useSelectionResult();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const [assignOpen, setAssignOpen] = useState(false);
  const [dueOpen, setDueOpen] = useState(false);
  const [dueDraft, setDueDraft] = useState("");
  const [dueMissing, setDueMissing] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmKind | null>(null);
  // Cancel also cancels every unfinished task that comes after each ticked job.
  const [cancelLaterSteps, setCancelLaterSteps] = useState(false);
  const count = selectedJobIds.length;
  const selectedJobs = jobs.filter((job) => selectedJobIds.includes(job.id));
  // The server doesn't delete a job that is running or from a TMS.
  const going = selectedJobs.filter((job) => job.status !== "running" && !job.externalProviderKind);
  const staying = selectedJobs.length - going.length;

  const membersQuery = useQuery({
    queryKey: ["workspace-members", organizationSlug] as const,
    enabled: assignOpen,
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
            ? (await goSvcClient.job.bulk(organizationSlug, { ...input, jobIds })).jobs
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
        results.length > 0 || action === "update"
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
    await queryClient.invalidateQueries({ queryKey: ["jobs", organizationSlug] });
  };
  const isPending = bulkRun.isRunning;
  // Jobs can be unticked while the action runs; its own count and progress stay as they were.
  const pendingCount = bulkRun.progress?.total ?? count;
  const countedProgress =
    bulkRun.action !== "delete" && pendingCount > JOBS_PER_REQUEST
      ? { ...bulkRun.progress, onStop: bulkRun.stop, isStopping: bulkRun.isStopping }
      : {};

  const assign = (ownerWorkosUserId: string | null) => {
    setAssignOpen(false);
    void runBulkAction({ action: "update", changes: { ownerWorkosUserId } });
  };

  const setDueAt = (dueAt: string | null) => {
    setDueOpen(false);
    setDueDraft("");
    setDueMissing(false);
    void runBulkAction({ action: "update", changes: { dueAt } });
  };

  const openConfirm = (kind: ConfirmKind) => {
    failure.clear();
    setConfirm(kind);
  };

  const closeConfirm = () => {
    setConfirm(null);
    failure.clear();
  };

  const setUrgent = (urgent: boolean) =>
    void runBulkAction({ action: "update", changes: { urgent } });

  return (
    <>
      <SelectionBar
        count={count}
        total={jobs.length}
        onSelectAll={onSelectAll}
        onClear={onClearSelection}
        busy={isPending}
        failure={confirm === null ? failure.notice : null}
        result={actionResult}
        progress={
          isPending && confirm === null
            ? {
                label: (
                  <FormattedMessage
                    {...messages.updatingProgress}
                    values={{ count: pendingCount }}
                  />
                ),
                ...countedProgress,
              }
            : null
        }
      >
        <Popover open={assignOpen} onOpenChange={setAssignOpen}>
          <PopoverTrigger render={<SelectionBarAction icon={<UserCircleIcon />} opensMenu />}>
            <FormattedMessage {...messages.assign} />
          </PopoverTrigger>
          <PopoverContent align="end" padding="0" sideOffset={4}>
            <Command>
              <CommandInput placeholder={intl.formatMessage(messages.searchMembers)} />
              <CommandList>
                <CommandGroup>
                  <CommandItem value="__unassign__" onSelect={() => assign(null)}>
                    <FormattedMessage {...messages.unassign} />
                  </CommandItem>
                </CommandGroup>
                {members.length > 0 ? <CommandSeparator /> : null}
                <CommandGroup heading={intl.formatMessage(messages.membersGroup)}>
                  <CommandItems
                    items={members}
                    search={(member) => ({
                      label: memberLabel(member),
                      keywords: [member.email],
                    })}
                  >
                    {(member) => (
                      <CommandItem
                        key={member.workosUserId}
                        value={member.workosUserId}
                        onSelect={() => assign(member.workosUserId)}
                      >
                        <PersonAvatar
                          userId={member.workosUserId}
                          name={memberLabel(member)}
                          size="xs"
                        />
                        <Text
                          tagName="span"
                          minWidth="0"
                          flexSize="grow"
                          lineClamp={1}
                          size="inherit"
                        >
                          <Text tagName="span" display="block" lineClamp={1} size="inherit">
                            {memberLabel(member)}
                          </Text>
                          {memberLabel(member) !== member.email ? (
                            <Text
                              tagName="span"
                              display="block"
                              lineClamp={1}
                              size="xsmall"
                              tone="subtle"
                            >
                              {member.email}
                            </Text>
                          ) : null}
                        </Text>
                      </CommandItem>
                    )}
                  </CommandItems>
                </CommandGroup>
              </CommandList>
              <CommandEmpty>
                {membersQuery.isLoading ? (
                  <FormattedMessage {...messages.membersLoading} />
                ) : membersQuery.error ? (
                  membersQuery.error.message
                ) : (
                  <FormattedMessage {...messages.membersEmpty} />
                )}
              </CommandEmpty>
            </Command>
          </PopoverContent>
        </Popover>

        <Popover open={dueOpen} onOpenChange={setDueOpen}>
          <PopoverTrigger render={<SelectionBarAction icon={<CalendarBlankIcon />} opensMenu />}>
            <FormattedMessage {...messages.dueDate} />
          </PopoverTrigger>
          <PopoverContent align="end" width="auto" padding="1.5u" spacing="1.5u" sideOffset={4}>
            <DateInput
              calendar={false}
              aria-label={intl.formatMessage(messages.dueDateInputAria)}
              aria-invalid={(dueMissing && !dueDraft) || undefined}
              value={dueDraft}
              onValueChange={setDueDraft}
            />
            <Calendar value={dueDraft || null} onValueChange={setDueDraft} />
            <Row spacing="1u" alignX="spaceBetween" alignY="center" width="auto">
              <Button type="button" variant="ghost" size="sm" onClick={() => setDueAt(null)}>
                <FormattedMessage {...messages.clearDueDate} />
              </Button>
              <Button
                type="button"
                size="sm"
                // Never disabled: a typed date only counts once this press leaves its field.
                onClick={() => {
                  if (dueDraft) setDueAt(endOfCalendarDay(dueDraft, displayTimeZone(intl)));
                  else setDueMissing(true);
                }}
              >
                <FormattedMessage {...messages.applyDueDate} />
              </Button>
            </Row>
          </PopoverContent>
        </Popover>

        <DropdownMenu>
          <DropdownMenuTrigger
            render={<SelectionBarAction icon={<UrgentIcon />} tone="critical" opensMenu />}
          >
            <FormattedMessage {...messages.urgent} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => setUrgent(true)}>
              <UrgentIcon className="text-destructive" />
              <FormattedMessage {...messages.markUrgent} />
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setUrgent(false)}>
              <MinusIcon className="text-muted-foreground" />
              <FormattedMessage {...messages.markNotUrgent} />
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <SelectionBarAction
          icon={<ProhibitIcon />}
          tone="warning"
          onClick={() => openConfirm("cancel")}
        >
          <FormattedMessage {...messages.cancelJobs} />
        </SelectionBarAction>
        <SelectionBarAction icon={<TrashIcon />} destructive onClick={() => openConfirm("delete")}>
          <FormattedMessage {...messages.deleteJobs} />
        </SelectionBarAction>
      </SelectionBar>

      <DeleteDialog
        open={confirm === "delete"}
        onOpenChange={closeConfirm}
        title={
          <FormattedMessage {...messages.deleteTitle} values={{ count: going.length || count }} />
        }
        description={<FormattedMessage {...messages.deleteDescription} />}
        confirmLabel={
          <FormattedMessage {...messages.confirmDelete} values={{ count: going.length || count }} />
        }
        pending={isPending}
        failure={failure.notice}
        confirmDisabled={going.length === 0}
        // Only the jobs it names, because one that was running may have finished since.
        onConfirm={() =>
          void runBulkAction(
            { action: "delete" },
            going.map((job) => job.id),
          )
        }
      >
        <DeleteDialogAffected
          title={<FormattedMessage {...messages.deleteList} values={{ count: going.length }} />}
          items={going.map((job) => ({ id: job.id, name: <JobToDelete job={job} /> }))}
          icon={JobsIcon}
          note={
            staying > 0 ? (
              <FormattedMessage {...messages.deleteStaying} values={{ count: staying }} />
            ) : null
          }
        />
      </DeleteDialog>

      <ConfirmDialog
        open={confirm === "cancel"}
        onOpenChange={closeConfirm}
        title={<FormattedMessage {...messages.cancelTitle} values={{ count }} />}
        description={<FormattedMessage {...messages.cancelDescription} />}
        cancelLabel={<FormattedMessage {...messages.keepJobs} />}
        confirmLabel={<FormattedMessage {...messages.confirmCancel} values={{ count }} />}
        icon={ProhibitIcon}
        destructive
        pending={isPending}
        failure={failure.notice}
        onConfirm={() => void runBulkAction({ action: "cancel", cascade: cancelLaterSteps })}
      >
        <Box display="flex" alignY="center" spacing="1u">
          <Checkbox
            id="jobs-bulk-cancel-later-steps"
            checked={cancelLaterSteps}
            disabled={isPending}
            onCheckedChange={(value) => setCancelLaterSteps(value === true)}
          />
          <Label htmlFor="jobs-bulk-cancel-later-steps">
            <FormattedMessage {...messages.cancelLaterSteps} />
          </Label>
        </Box>
        {isPending ? (
          <OperationProgress
            label={
              <FormattedMessage {...messages.cancellingProgress} values={{ count: pendingCount }} />
            }
            {...countedProgress}
          />
        ) : null}
      </ConfirmDialog>
    </>
  );
}

/** Jobs for one file often share a name, so the languages tell them apart. */
function JobToDelete({ job }: { job: JobRow }) {
  const intl = useIntl();
  const locales = getJobTargetLocaleIds(job);
  return (
    <>
      <bdi>{getJobName(job, intl)}</bdi>
      {locales.length > 0 ? (
        <Text tagName="span" size="xsmall" tone="subtle" display="block">
          <LanguageList locales={locales} show="name" limit={4} />
        </Text>
      ) : null}
    </>
  );
}
