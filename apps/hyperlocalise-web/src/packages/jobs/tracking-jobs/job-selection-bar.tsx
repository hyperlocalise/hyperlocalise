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
import {
  BellSlashIcon,
  CalendarBlankIcon,
  MinusIcon,
  ProhibitIcon,
  TrashIcon,
  UserCircleDashedIcon,
  UserCircleIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { JobsIcon, UrgentIcon } from "@/components/ui/app-icons";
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
import { OperationProgress, type OperationProgressProps } from "@/components/ui/operation-progress";
import { PropertyMenu } from "@/components/ui/property-menu";
import { SelectionBar, SelectionBarAction } from "@/components/ui/selection-bar";
import { Text } from "@/components/ui/typography";
import type { SelectionResultState } from "@/components/ui/selection-result";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

import { choosingPeopleMessages } from "@/packages/workspace/choosing-people/choosing-people.messages";
import { peopleGroups } from "@/packages/workspace/choosing-people/people-options";
import type { PersonChoice } from "@/packages/workspace/choosing-people/person-choice";

import { JobDueDateForm } from "./job-due-date-form";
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
  question,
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
    list: readonly PersonChoice[];
    isLoading: boolean;
    error?: string;
    /** Called when the list of people opens or closes, so they load only when needed. */
    onOpenChange?: (open: boolean) => void;
  };
  /** The question that is open. It stays open until the app closes it, so people can try again. */
  confirm: JobSelectionConfirm | null;
  onConfirmChange: (confirm: JobSelectionConfirm | null) => void;
  /** The jobs the question is about, when they are not the selected ones: a row's menu asked. */
  question?: { count: number; jobs: readonly SelectedJob[] };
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
  // What the questions are about: the selected jobs, or the one whose menu asked.
  const asked = question ?? { count, jobs };
  const [dueOpen, setDueOpen] = useState(false);
  // Cancel also cancels every unfinished task that comes after each selected job.
  const [cancelLaterSteps, setCancelLaterSteps] = useState(false);
  const going = asked.jobs.filter((job) => job.deletable);
  const dismissable = jobs.filter((job) => job.dismissable).map((job) => job.id);
  const staying = asked.jobs.length - going.length;
  const isPending = run !== null;
  const pendingCount = run?.count ?? count;

  const assign = (assigneeId: string | null) =>
    onAction({ action: "update", changes: { assigneeId } });

  const setDueAt = (dueAt: string | null) => {
    setDueOpen(false);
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
        <PropertyMenu
          name={intl.formatMessage(messages.assign)}
          value={null}
          empty
          trigger={
            <SelectionBarAction icon={<UserCircleIcon />} opensMenu>
              <FormattedMessage {...messages.assign} />
            </SelectionBarAction>
          }
          align="end"
          width="xl"
          searchPlaceholder={intl.formatMessage(choosingPeopleMessages.search)}
          firstNumber={0}
          loading={people.isLoading}
          error={people.error}
          onOpenChange={people.onOpenChange}
          groups={[
            {
              id: "nobody",
              options: [
                {
                  value: "__unassign__",
                  label: intl.formatMessage(messages.unassign),
                  icon: <UserCircleDashedIcon className="size-5 text-subtle-foreground" />,
                  onSelect: () => assign(null),
                },
              ],
            },
            ...peopleGroups(intl, {
              people: people.list,
              locales: [...new Set(jobs.flatMap(({ locales }) => locales))],
              onSelect: assign,
            }),
          ]}
        />

        <Popover open={dueOpen} onOpenChange={setDueOpen}>
          <PopoverTrigger render={<SelectionBarAction icon={<CalendarBlankIcon />} opensMenu />}>
            <FormattedMessage {...messages.dueDate} />
          </PopoverTrigger>
          <PopoverContent align="end" width="auto" padding="1.5u" spacing="1.5u" sideOffset={4}>
            <JobDueDateForm onSubmit={setDueAt} />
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
          <FormattedMessage
            {...messages.deleteTitle}
            values={{ count: going.length || asked.count }}
          />
        }
        description={<FormattedMessage {...messages.deleteDescription} />}
        confirmLabel={
          <FormattedMessage
            {...messages.confirmDelete}
            values={{ count: going.length || asked.count }}
          />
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
        title={<FormattedMessage {...messages.cancelTitle} values={{ count: asked.count }} />}
        description={<FormattedMessage {...messages.cancelDescription} />}
        cancelLabel={<FormattedMessage {...messages.keepJobs} />}
        confirmLabel={
          <FormattedMessage {...messages.confirmCancel} values={{ count: asked.count }} />
        }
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
