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
import { Calendar } from "@/components/ui/calendar";
import { DateInput } from "@/components/ui/date-input";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarBlankIcon,
  ProhibitIcon,
  TrashIcon,
  UserCircleIcon,
  XIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";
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
import { UrgentIcon } from "@/components/ui/app-icons";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { OperationProgress } from "@/components/ui/operation-progress";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useBulkRun } from "@/hooks/use-bulk-run";
import type { GoSvcBulkJobActionResult } from "@/lib/go-svc/go-svc-job-api";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { displayTimeZone, endOfCalendarDay } from "@/lib/time-zone/calendar-day";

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
  | typeof messages.notFoundSkippedToast
  | typeof messages.cancelSkippedToast
  | typeof messages.ownerSkippedToast
  | typeof messages.tmsSkippedToast
  | typeof messages.updateSkippedToast
  | typeof messages.deleteSkippedToast;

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
  if (error === "job_not_found") return messages.notFoundSkippedToast;
  if (error === "job_finished") return messages.cancelSkippedToast;
  if (error === "provider_job_not_updatable") return messages.tmsSkippedToast;
  if (error && OWNER_FAILURES.has(error)) return messages.ownerSkippedToast;
  if (error === "job_action_unavailable") {
    // A cancel refuses a job that is not open; a delete one that is running or from a TMS.
    if (action === "cancel") return messages.cancelSkippedToast;
    if (action === "delete") return messages.deleteSkippedToast;
  }
  return messages.updateSkippedToast;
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
 * The bar shown over the jobs list while jobs are ticked. Each action runs on every ticked job;
 * jobs that cannot take it (a running job cannot be deleted, a finished one cannot be cancelled)
 * stay ticked and are counted in the message, so the person sees which are left.
 */
export function JobsBulkActionBar({
  organizationSlug,
  selectedJobIds,
  onClearSelection,
  onJobsSettled,
}: {
  organizationSlug: string;
  selectedJobIds: readonly string[];
  onClearSelection: () => void;
  /** Called with the jobs the action changed, so they can be unticked. */
  onJobsSettled: (changedJobIds: string[]) => void;
}) {
  const intl = useIntl();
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
  const runBulkAction = async (input: BulkAction) => {
    const { action } = input;
    const results: GoSvcBulkJobActionResult[] = [];
    // Jobs that a cascading cancel took along in an earlier request count as cancelled.
    const cancelledLater = new Set<string>();
    const result = await bulkRun.run(action, {
      items: selectedJobIds,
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
    if (result.skipped.length > 0) {
      toast.info(intl.formatMessage(messages.stoppedToast, { count: changedCount }));
    } else if (changedIds.length > 0) {
      const successMessage =
        action === "delete"
          ? messages.deletedToast
          : action === "cancel"
            ? laterCount > 0
              ? messages.cancelledWithLaterToast
              : messages.cancelledToast
            : messages.updatedToast;
      toast.success(intl.formatMessage(successMessage, { count: changedCount }));
    }
    for (const [message, count] of skipped) {
      toast.warning(intl.formatMessage(message, { count }));
    }
    if (result.firstError !== undefined) {
      toast.error(goSvcErrorMessage(result.firstError, intl.formatMessage(messages.actionFailed)));
    }
    onJobsSettled(changedIds);
    // When no request went through, the dialog stays open to try again.
    if (results.length > 0) setConfirm(null);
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

  const setUrgent = (urgent: boolean) =>
    void runBulkAction({ action: "update", changes: { urgent } });

  if (count === 0 && !isPending) {
    return null;
  }

  return (
    <>
      <div
        role="toolbar"
        aria-label={intl.formatMessage(messages.toolbarAria)}
        className="sticky top-2 z-10 flex flex-wrap items-center gap-2 rounded-xl border bg-card px-3 py-2 shadow-resting"
      >
        <Text tagName="span" size="small" weight="medium" numeric="tabular" aria-live="polite">
          <FormattedMessage {...messages.selectedCount} values={{ count }} />
        </Text>
        {isPending && confirm === null ? (
          <OperationProgress
            layout="inline"
            label={
              <FormattedMessage {...messages.updatingProgress} values={{ count: pendingCount }} />
            }
            {...countedProgress}
          />
        ) : null}
        <Row
          spacing="1u"
          pushToEnd
          alignY="center"
          wrap="wrap"
          constrainChildren={false}
          width="auto"
        >
          <Popover open={assignOpen} onOpenChange={setAssignOpen}>
            <PopoverTrigger
              render={<Button type="button" variant="outline" size="sm" disabled={isPending} />}
            >
              <UserCircleIcon />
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
            <PopoverTrigger
              render={<Button type="button" variant="outline" size="sm" disabled={isPending} />}
            >
              <CalendarBlankIcon />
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
              render={<Button type="button" variant="outline" size="sm" disabled={isPending} />}
            >
              <UrgentIcon />
              <FormattedMessage {...messages.urgent} />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => setUrgent(true)}>
                <FormattedMessage {...messages.markUrgent} />
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setUrgent(false)}>
                <FormattedMessage {...messages.markNotUrgent} />
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isPending}
            onClick={() => setConfirm("cancel")}
          >
            <ProhibitIcon />
            <FormattedMessage {...messages.cancelJobs} />
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            disabled={isPending}
            onClick={() => setConfirm("delete")}
          >
            <TrashIcon />
            <FormattedMessage {...messages.deleteJobs} />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            disabled={isPending}
            aria-label={intl.formatMessage(messages.clearSelection)}
            onClick={onClearSelection}
          >
            <XIcon />
          </Button>
        </Row>
      </div>

      <AlertDialog
        open={confirm !== null}
        onOpenChange={(open) => {
          if (!open && !isPending) setConfirm(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <FormattedMessage
                {...(confirm === "delete" ? messages.deleteTitle : messages.cancelTitle)}
                values={{ count }}
              />
            </AlertDialogTitle>
            <AlertDialogDescription>
              <FormattedMessage
                {...(confirm === "delete"
                  ? messages.deleteDescription
                  : messages.cancelDescription)}
              />
            </AlertDialogDescription>
            {confirm === "cancel" ? (
              <Box display="flex" alignY="center" spacing="1u" paddingTop="1u">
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
            ) : null}
          </AlertDialogHeader>
          {isPending ? (
            <OperationProgress
              label={
                <FormattedMessage
                  {...(confirm === "delete"
                    ? messages.deletingProgress
                    : messages.cancellingProgress)}
                  values={{ count: pendingCount }}
                />
              }
              {...countedProgress}
            />
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isPending}>
              <FormattedMessage {...messages.keepJobs} />
            </AlertDialogCancel>
            <Button
              variant="destructive"
              disabled={isPending}
              onClick={() => {
                if (confirm === "cancel") {
                  void runBulkAction({ action: "cancel", cascade: cancelLaterSteps });
                } else if (confirm) {
                  void runBulkAction({ action: confirm });
                }
              }}
            >
              {confirm === "delete" ? (
                <TrashIcon data-icon="inline-start" />
              ) : (
                <ProhibitIcon data-icon="inline-start" />
              )}
              <FormattedMessage
                {...(confirm === "delete" ? messages.confirmDelete : messages.confirmCancel)}
                values={{ count }}
              />
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
