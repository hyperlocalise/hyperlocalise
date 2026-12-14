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
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { jobsBulkActionBarMessages as messages } from "./jobs-bulk-action-bar.messages";

type BulkAction =
  | { action: "update"; changes: { ownerWorkosUserId?: string | null; dueAt?: string | null } }
  | { action: "cancel"; cascade?: boolean }
  | { action: "delete" };

type ConfirmKind = "cancel" | "delete";

/** A picked day means "due by the end of that day" in the viewer's time zone. */
function endOfDayIso(value: string) {
  return new Date(`${value}T23:59:59`).toISOString();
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

  const runBulkAction = useMutation({
    mutationFn: async (input: BulkAction) => {
      try {
        const body = await goSvcClient.job.bulk(organizationSlug, {
          ...input,
          jobIds: [...selectedJobIds],
        });
        return { action: input.action, jobs: body.jobs };
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.actionFailed)), {
          cause: error,
        });
      }
    },
    onSuccess: async ({ action, jobs }) => {
      const changed = jobs.filter((job) => job.outcome !== "failed").map((job) => job.id);
      const failedCount = jobs.length - changed.length;
      if (changed.length > 0) {
        const successMessage =
          action === "delete"
            ? messages.deletedToast
            : action === "cancel"
              ? messages.cancelledToast
              : messages.updatedToast;
        toast.success(intl.formatMessage(successMessage, { count: changed.length }));
      }
      if (failedCount > 0) {
        const failedMessage =
          action === "delete"
            ? messages.deleteSkippedToast
            : action === "cancel"
              ? messages.cancelSkippedToast
              : messages.updateSkippedToast;
        toast.warning(intl.formatMessage(failedMessage, { count: failedCount }));
      }
      onJobsSettled(changed);
      setConfirm(null);
      await queryClient.invalidateQueries({ queryKey: ["jobs", organizationSlug] });
    },
    onError: (error) => {
      toast.error(
        error instanceof Error ? error.message : intl.formatMessage(messages.actionFailed),
      );
    },
  });
  const isPending = runBulkAction.isPending;

  const assign = (ownerWorkosUserId: string | null) => {
    setAssignOpen(false);
    runBulkAction.mutate({ action: "update", changes: { ownerWorkosUserId } });
  };

  const setDueAt = (dueAt: string | null) => {
    setDueOpen(false);
    setDueDraft("");
    runBulkAction.mutate({ action: "update", changes: { dueAt } });
  };

  if (count === 0) {
    return null;
  }

  return (
    <>
      <div
        role="toolbar"
        aria-label={intl.formatMessage(messages.toolbarAria)}
        className="sticky top-2 z-10 flex flex-wrap items-center gap-2 rounded-xl border bg-card px-3 py-2 shadow-resting"
      >
        <span className="text-sm font-medium tabular-nums" aria-live="polite">
          <FormattedMessage {...messages.selectedCount} values={{ count }} />
        </span>
        <div className="ms-auto flex flex-wrap items-center gap-2">
          <Popover open={assignOpen} onOpenChange={setAssignOpen}>
            <PopoverTrigger
              render={<Button type="button" variant="outline" size="sm" disabled={isPending} />}
            >
              <UserCircleIcon />
              <FormattedMessage {...messages.assign} />
            </PopoverTrigger>
            <PopoverContent align="end" className="w-72 p-0" sideOffset={4}>
              <Command>
                <CommandInput placeholder={intl.formatMessage(messages.searchMembers)} />
                <CommandList>
                  <CommandEmpty>
                    {membersQuery.isLoading ? (
                      <FormattedMessage {...messages.membersLoading} />
                    ) : membersQuery.error ? (
                      membersQuery.error.message
                    ) : (
                      <FormattedMessage {...messages.membersEmpty} />
                    )}
                  </CommandEmpty>
                  <CommandGroup>
                    <CommandItem value="__unassign__" onSelect={() => assign(null)}>
                      <FormattedMessage {...messages.unassign} />
                    </CommandItem>
                  </CommandGroup>
                  {members.length > 0 ? <CommandSeparator /> : null}
                  <CommandGroup heading={intl.formatMessage(messages.membersGroup)}>
                    {members.map((member) => (
                      <CommandItem
                        key={member.workosUserId}
                        value={`${member.displayName} ${member.email} ${member.workosUserId}`}
                        onSelect={() => assign(member.workosUserId)}
                      >
                        <span className="min-w-0 flex-1 truncate">
                          <span className="block truncate">{memberLabel(member)}</span>
                          {memberLabel(member) !== member.email ? (
                            <span className="block truncate text-xs text-muted-foreground">
                              {member.email}
                            </span>
                          ) : null}
                        </span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </CommandList>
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
            <PopoverContent align="end" className="w-64 space-y-3 p-3" sideOffset={4}>
              <Input
                type="date"
                aria-label={intl.formatMessage(messages.dueDateInputAria)}
                value={dueDraft}
                onChange={(event) => setDueDraft(event.target.value)}
              />
              <div className="flex items-center justify-between gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={() => setDueAt(null)}>
                  <FormattedMessage {...messages.clearDueDate} />
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={!dueDraft}
                  onClick={() => setDueAt(endOfDayIso(dueDraft))}
                >
                  <FormattedMessage {...messages.applyDueDate} />
                </Button>
              </div>
            </PopoverContent>
          </Popover>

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
        </div>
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
              <div className="flex items-center gap-2 pt-2">
                <Checkbox
                  id="jobs-bulk-cancel-later-steps"
                  checked={cancelLaterSteps}
                  disabled={isPending}
                  onCheckedChange={(value) => setCancelLaterSteps(value === true)}
                />
                <Label htmlFor="jobs-bulk-cancel-later-steps">
                  <FormattedMessage {...messages.cancelLaterSteps} />
                </Label>
              </div>
            ) : null}
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isPending}>
              <FormattedMessage {...messages.keepJobs} />
            </AlertDialogCancel>
            <Button
              variant="destructive"
              disabled={isPending}
              onClick={() => {
                if (confirm === "cancel") {
                  runBulkAction.mutate({ action: "cancel", cascade: cancelLaterSteps });
                } else if (confirm) {
                  runBulkAction.mutate({ action: confirm });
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
