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
import { PassedDueDayAlert } from "@/components/ui/due-date";
import { DateInput } from "@/components/ui/date-input";
import { useState, type ReactNode } from "react";
import {
  BellSlashIcon,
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
import { OperationProgress, type OperationProgressProps } from "@/components/ui/operation-progress";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { SelectionBar, SelectionBarAction } from "@/components/ui/selection-bar";
import type { SelectionResultState } from "@/components/ui/selection-result";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { displayTimeZone, endOfCalendarDay } from "@/lib/time-zone/calendar-day";

import type { AvailabilityPeriod } from "@/packages/workspace/sharing-availability/availability";
import { AvailabilityBadge } from "@/packages/workspace/sharing-availability/availability-badge";

import { jobSelectionBarMessages as messages } from "./job-selection-bar.messages";

/** What the bar asks the app to do to the selected jobs. */
export type JobSelectionAction =
  | {
      action: "update";
      changes: { assigneeId?: string | null; dueAt?: string | null; urgent?: boolean };
    }
  /** `cascade` also cancels every unfinished task that comes after each selected job. */
  | { action: "cancel"; cascade: boolean }
  /** Only the jobs the dialog named. */
  | { action: "delete"; jobIds: string[] }
  /** Only the jobs that can be dismissed. */
  | { action: "dismiss_failures"; jobIds: string[] };

export type JobSelectionConfirm = "cancel" | "delete";

export type SelectedJob = {
  id: string;
  name: string;
  locales: readonly string[];
  /** False for a job that is running or comes from a TMS. */
  deletable: boolean;
  /** True for a failed job that still asks for attention. */
  dismissable?: boolean;
};

/** Someone a job can be given to. */
export type JobSelectionPerson = {
  id: string;
  name: string;
  email: string;
  /** When they are away or have time, now or soon. */
  availability?: readonly AvailabilityPeriod[];
};

/**
 * The bar shown under the jobs list while jobs are selected: assign them, set their due date or
 * urgency, cancel or delete them. Cancelling and deleting ask first.
 */
export function JobSelectionBar({
  count,
  total,
  jobs,
  people,
  confirm,
  onConfirmChange,
  run,
  failure,
  result,
  moreActions,
  onAction,
  onSelectAll,
  onClear,
}: {
  /** How many jobs are selected. */
  count: number;
  /** How many jobs the list shows. */
  total: number;
  /** The selected jobs the list shows. */
  jobs: readonly SelectedJob[];
  people: {
    list: readonly JobSelectionPerson[];
    isLoading: boolean;
    error?: string;
    /** Called when the list of people opens or closes, so they load only when needed. */
    onOpenChange?: (open: boolean) => void;
  };
  /** The question that is open. It stays open until the app closes it, so people can try again. */
  confirm: JobSelectionConfirm | null;
  onConfirmChange: (confirm: JobSelectionConfirm | null) => void;
  /** The action that is going. Jobs can be deselected meanwhile, so it has its own count. */
  run: {
    count: number;
    /** Left out when the action has no count that moves. */
    progress?: Pick<
      OperationProgressProps,
      "completed" | "total" | "failed" | "onStop" | "isStopping"
    >;
  } | null;
  /** Why the last action failed. */
  failure: ReactNode;
  result: SelectionResultState;
  /** Other buttons, before Cancel and Delete. */
  moreActions?: ReactNode;
  onAction: (action: JobSelectionAction) => void;
  onSelectAll: () => void;
  onClear: () => void;
}) {
  const intl = useIntl();
  const [assignOpen, setAssignOpen] = useState(false);
  const [dueOpen, setDueOpen] = useState(false);
  const [dueDraft, setDueDraft] = useState("");
  const [dueMissing, setDueMissing] = useState(false);
  // Cancel also cancels every unfinished task that comes after each selected job.
  const [cancelLaterSteps, setCancelLaterSteps] = useState(false);
  const going = jobs.filter((job) => job.deletable);
  const dismissable = jobs.filter((job) => job.dismissable).map((job) => job.id);
  const staying = jobs.length - going.length;
  const isPending = run !== null;
  const pendingCount = run?.count ?? count;

  const openAssign = (open: boolean) => {
    setAssignOpen(open);
    people.onOpenChange?.(open);
  };

  const assign = (assigneeId: string | null) => {
    openAssign(false);
    onAction({ action: "update", changes: { assigneeId } });
  };

  const setDueAt = (dueAt: string | null) => {
    setDueOpen(false);
    setDueDraft("");
    setDueMissing(false);
    onAction({ action: "update", changes: { dueAt } });
  };

  const setUrgent = (urgent: boolean) => onAction({ action: "update", changes: { urgent } });

  return (
    <>
      <SelectionBar
        count={count}
        total={total}
        onSelectAll={onSelectAll}
        onClear={onClear}
        busy={isPending}
        failure={confirm === null ? failure : null}
        result={result}
        progress={
          isPending && confirm === null
            ? {
                label: (
                  <FormattedMessage
                    {...messages.updatingProgress}
                    values={{ count: pendingCount }}
                  />
                ),
                ...run.progress,
              }
            : null
        }
      >
        <Popover open={assignOpen} onOpenChange={openAssign}>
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
                {people.list.length > 0 ? <CommandSeparator /> : null}
                <CommandGroup heading={intl.formatMessage(messages.membersGroup)}>
                  <CommandItems
                    items={people.list}
                    search={(member) => ({
                      label: member.name,
                      keywords: [member.email],
                    })}
                  >
                    {(member) => (
                      <CommandItem
                        key={member.id}
                        value={member.id}
                        onSelect={() => assign(member.id)}
                      >
                        <PersonAvatar userId={member.id} name={member.name} size="xs" />
                        <Text
                          tagName="span"
                          minWidth="0"
                          flexSize="grow"
                          lineClamp={1}
                          size="inherit"
                        >
                          <Text tagName="span" display="block" lineClamp={1} size="inherit">
                            {member.name}
                          </Text>
                          {member.name !== member.email ? (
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
                          <AvailabilityBadge periods={member.availability} />
                        </Text>
                      </CommandItem>
                    )}
                  </CommandItems>
                </CommandGroup>
              </CommandList>
              <CommandEmpty>
                {people.isLoading ? (
                  <FormattedMessage {...messages.membersLoading} />
                ) : people.error ? (
                  people.error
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
            <PassedDueDayAlert day={dueDraft} />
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

        {moreActions}
        {dismissable.length > 0 ? (
          <SelectionBarAction
            icon={<BellSlashIcon />}
            onClick={() => onAction({ action: "dismiss_failures", jobIds: dismissable })}
          >
            <FormattedMessage {...messages.dismissFailures} />
          </SelectionBarAction>
        ) : null}
        <SelectionBarAction
          icon={<ProhibitIcon />}
          tone="warning"
          onClick={() => onConfirmChange("cancel")}
        >
          <FormattedMessage {...messages.cancelJobs} />
        </SelectionBarAction>
        <SelectionBarAction
          icon={<TrashIcon />}
          destructive
          onClick={() => onConfirmChange("delete")}
        >
          <FormattedMessage {...messages.deleteJobs} />
        </SelectionBarAction>
      </SelectionBar>

      <DeleteDialog
        open={confirm === "delete"}
        onOpenChange={() => onConfirmChange(null)}
        title={
          <FormattedMessage {...messages.deleteTitle} values={{ count: going.length || count }} />
        }
        description={<FormattedMessage {...messages.deleteDescription} />}
        confirmLabel={
          <FormattedMessage {...messages.confirmDelete} values={{ count: going.length || count }} />
        }
        pending={isPending}
        failure={failure}
        confirmDisabled={going.length === 0}
        // Only the jobs it names, because one that was running may have finished since.
        onConfirm={() => onAction({ action: "delete", jobIds: going.map((job) => job.id) })}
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
        onOpenChange={() => onConfirmChange(null)}
        title={<FormattedMessage {...messages.cancelTitle} values={{ count }} />}
        description={<FormattedMessage {...messages.cancelDescription} />}
        cancelLabel={<FormattedMessage {...messages.keepJobs} />}
        confirmLabel={<FormattedMessage {...messages.confirmCancel} values={{ count }} />}
        icon={ProhibitIcon}
        destructive
        pending={isPending}
        failure={failure}
        onConfirm={() => onAction({ action: "cancel", cascade: cancelLaterSteps })}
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
            {...run?.progress}
          />
        ) : null}
      </ConfirmDialog>
    </>
  );
}

/** Jobs for one file often share a name, so the languages tell them apart. */
function JobToDelete({ job }: { job: SelectedJob }) {
  return (
    <>
      <bdi>{job.name}</bdi>
      {job.locales.length > 0 ? (
        <Text tagName="span" size="xsmall" tone="subtle" display="block">
          <LanguageList locales={job.locales} show="name" limit={4} />
        </Text>
      ) : null}
    </>
  );
}
