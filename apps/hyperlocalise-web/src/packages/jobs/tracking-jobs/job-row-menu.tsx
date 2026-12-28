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
  BellSlashIcon,
  CalendarBlankIcon,
  MinusIcon,
  ProhibitIcon,
  TrashIcon,
  UserCircleIcon,
} from "@phosphor-icons/react";
import { isValidElement, useState, type ReactElement } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { ContentEditorIcon, JobsIcon, UrgentIcon } from "@/components/ui/app-icons";
import { DueDate, DueDateIcon } from "@/components/ui/due-date";
import {
  DropdownMenuGroup,
  DropdownMenuHint,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu";
import { LoadingValue } from "@/components/ui/loading-shapes";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { RowMenuLinkItems, type RowMenuContent } from "@/components/ui/row-menu";
import { Text } from "@/components/ui/typography";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import {
  calendarDay,
  DAY_MS,
  displayTimeZone,
  endOfCalendarDay,
} from "@/lib/time-zone/calendar-day";
import {
  fullBarOf,
  sortPeople,
  type PersonChoice,
} from "@/packages/workspace/choosing-people/person-choice";
import { PersonMenuRow } from "@/packages/workspace/choosing-people/person-facts";

import { jobRowMenuMessages as messages } from "./job-row-menu.messages";
import type { JobSelectionAction, JobSelectionConfirm } from "./job-selection-bar";
import type { JobLinkRenderer, TrackedJob } from "./tracked-job";

/** One job that the menu changes. */
export type JobMenuTarget = {
  id: string;
  assignee: { id: string | null; name: string } | "agent" | null;
  locales: readonly string[];
  dueAt: string | null;
  urgent: boolean;
  /** Not finished or cancelled yet. */
  cancellable: boolean;
  deletable: boolean;
  /** Failed, and still asks for attention. */
  dismissable: boolean;
};

/** What people who manage jobs can change from the menu of a job. */
export type JobMenuEditing = {
  /** The job, or every selected job when it is one of them. */
  targets: readonly JobMenuTarget[];
  people: { list: readonly PersonChoice[]; isLoading: boolean; error?: string };
  /** An action is going, so nothing can change. */
  disabled: boolean;
  /** Called when the menu opens, so the people load only when needed. */
  onOpen: () => void;
  onAction: (action: JobSelectionAction) => void;
  /** Opens a calendar. */
  onPickDueDate: () => void;
  /** Asks about the jobs that can be cancelled or deleted. */
  onConfirm: (confirm: JobSelectionConfirm) => void;
};

const NOBODY = "nobody";

/** The one value that all of the jobs have, or undefined when they differ. */
function shared<T, V>(items: readonly T[], valueOf: (item: T) => V): V | undefined {
  const values = new Set(items.map(valueOf));
  return values.size === 1 ? [...values][0] : undefined;
}

function assigneeKey({ assignee }: JobMenuTarget) {
  if (assignee === null) return NOBODY;
  return assignee === "agent" ? "agent" : (assignee.id ?? `name:${assignee.name}`);
}

function AssigneeItem({ editing }: { editing: JobMenuEditing }) {
  const { targets, people, disabled, onAction } = editing;
  const current = shared(targets, assigneeKey);
  const assignee = current === undefined ? undefined : targets[0]?.assignee;
  const locales = [...new Set(targets.flatMap((target) => target.locales))];
  const sorted = sortPeople(people.list, locales);
  // The current person comes first, so a long list doesn't hide the check.
  const list = [
    ...sorted.filter((person) => person.id === current),
    ...sorted.filter((person) => person.id !== current),
  ];
  const full = fullBarOf(sorted);
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger
        disabled={disabled}
        value={
          assignee === undefined ? (
            <FormattedMessage {...messages.mixed} />
          ) : assignee === null ? (
            <FormattedMessage {...messages.nobody} />
          ) : assignee === "agent" ? (
            <>
              <UnicornIcon />
              <FormattedMessage {...messages.agent} />
            </>
          ) : (
            <>
              <PersonAvatar userId={assignee.id ?? undefined} name={assignee.name} size="xs" />
              <Text tagName="span" size="inherit" lineClamp={1} dir="auto" lang="">
                {assignee.name}
              </Text>
            </>
          )
        }
      >
        <UserCircleIcon />
        <FormattedMessage {...messages.assignee} />
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent maxHeight="large" minWidth="xs">
        <DropdownMenuRadioGroup
          value={current ?? ""}
          onValueChange={(id) => {
            if (id === current) return;
            onAction({ action: "update", changes: { assigneeId: id === NOBODY ? null : id } });
          }}
        >
          <DropdownMenuRadioItem value={NOBODY} closeOnSelect>
            <UserCircleIcon />
            <FormattedMessage {...messages.nobody} />
          </DropdownMenuRadioItem>
          {list.map((person) => (
            <DropdownMenuRadioItem
              key={person.id}
              value={person.id}
              label={person.name}
              closeOnSelect
            >
              <PersonMenuRow person={person} locales={locales} full={full} />
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        {people.list.length === 0 ? (
          <DropdownMenuItem disabled>
            {people.isLoading ? (
              <LoadingValue label={<FormattedMessage {...messages.peopleLoading} />} />
            ) : (
              <FormattedMessage
                {...(people.error ? messages.peopleFailed : messages.peopleEmpty)}
              />
            )}
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

function DueDateItem({ editing }: { editing: JobMenuEditing }) {
  const intl = useIntl();
  const { targets, disabled, onAction, onPickDueDate } = editing;
  const dueAt = shared(targets, (job) => job.dueAt);
  // The menu is made again each time it opens.
  const [now] = useState(() => Date.now());
  const timeZone = displayTimeZone(intl);
  const inDays = (days: number) => {
    const today = Date.parse(`${calendarDay(new Date(now), timeZone)}T00:00:00Z`);
    return endOfCalendarDay(
      new Date(today + days * DAY_MS).toISOString().slice(0, "YYYY-MM-DD".length),
      timeZone,
    );
  };
  const setDueAt = (next: string | null) =>
    onAction({ action: "update", changes: { dueAt: next } });
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger
        disabled={disabled}
        value={
          dueAt === undefined ? (
            <FormattedMessage {...messages.mixed} />
          ) : dueAt === null ? (
            <FormattedMessage {...messages.none} />
          ) : (
            <>
              <DueDateIcon value={dueAt} />
              <DueDate value={dueAt} showIcon={false} showTooltip={false} />
            </>
          )
        }
      >
        <CalendarBlankIcon />
        <FormattedMessage {...messages.dueDate} />
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent minWidth="xs">
        {([1, 7] as const).map((days) => {
          const day = inDays(days);
          return (
            <DropdownMenuItem key={days} onClick={() => setDueAt(day)}>
              <CalendarBlankIcon />
              <FormattedMessage {...(days === 1 ? messages.tomorrow : messages.inAWeek)} />
              <DropdownMenuHint>
                {intl.formatDate(day, { weekday: "short", day: "numeric", month: "short" })}
              </DropdownMenuHint>
            </DropdownMenuItem>
          );
        })}
        <DropdownMenuItem onClick={onPickDueDate}>
          <CalendarBlankIcon />
          <FormattedMessage {...messages.pickDate} />
        </DropdownMenuItem>
        {dueAt === null ? null : (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setDueAt(null)}>
              <MinusIcon />
              <FormattedMessage {...messages.noDueDate} />
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

function EditingItems({ editing }: { editing: JobMenuEditing }) {
  const { targets, disabled, onAction, onConfirm } = editing;
  const isUrgent = targets.every((job) => job.urgent);
  const dismissable = targets.filter((job) => job.dismissable).map((job) => job.id);
  const cancellable = targets.filter((job) => job.cancellable).length;
  const deletable = targets.filter((job) => job.deletable).length;
  return (
    <>
      <AssigneeItem editing={editing} />
      <DueDateItem editing={editing} />
      <DropdownMenuItem
        disabled={disabled}
        onClick={() => onAction({ action: "update", changes: { urgent: !isUrgent } })}
      >
        {isUrgent ? <MinusIcon /> : <UrgentIcon className="text-destructive" />}
        <FormattedMessage {...(isUrgent ? messages.markNotUrgent : messages.markUrgent)} />
      </DropdownMenuItem>
      {dismissable.length > 0 ? (
        <DropdownMenuItem
          disabled={disabled}
          onClick={() => onAction({ action: "dismiss_failures", jobIds: dismissable })}
        >
          <BellSlashIcon />
          <FormattedMessage {...messages.dismissFailures} values={{ count: dismissable.length }} />
        </DropdownMenuItem>
      ) : null}
      {cancellable + deletable > 0 ? <DropdownMenuSeparator /> : null}
      {cancellable > 0 ? (
        <DropdownMenuItem disabled={disabled} onClick={() => onConfirm("cancel")}>
          <ProhibitIcon className="text-warning" />
          <FormattedMessage {...messages.cancelJobs} values={{ count: cancellable }} />
        </DropdownMenuItem>
      ) : null}
      {deletable > 0 ? (
        <DropdownMenuItem
          variant="destructive"
          disabled={disabled}
          onClick={() => onConfirm("delete")}
        >
          <TrashIcon />
          <FormattedMessage {...messages.deleteJobs} values={{ count: deletable }} />
        </DropdownMenuItem>
      ) : null}
    </>
  );
}

/**
 * The `RowMenu` of a job, in every list of jobs. On a selected job it changes all selected jobs, and
 * says how many.
 */
export function useJobRowMenu({
  renderJobLink,
  editing: editingOf,
}: {
  renderJobLink: JobLinkRenderer;
  /** For people who manage jobs. */
  editing?: (jobId: string) => JobMenuEditing | null;
}) {
  const intl = useIntl();
  const linkTo = (href: string | null): ReactElement | null => {
    const link = href ? renderJobLink({ href, kind: "menu", children: null }) : null;
    return isValidElement(link) ? link : null;
  };
  return (job: TrackedJob): RowMenuContent => {
    const editing = editingOf?.(job.id) ?? null;
    const count = editing?.targets.length ?? 1;
    const isMany = count > 1;
    const detail = isMany ? null : linkTo(job.detailHref);
    const editor = isMany ? null : linkTo(job.editorHref);
    const hasLinks = detail !== null || editor !== null;
    return {
      label: isMany
        ? intl.formatMessage(messages.actionsForMany, { count })
        : intl.formatMessage(messages.actionsFor, { name: job.name }),
      onOpenChange: (open) => {
        if (open) editing?.onOpen();
      },
      items:
        hasLinks || editing ? (
          <>
            {isMany ? (
              <DropdownMenuGroup>
                <DropdownMenuLabel>
                  <FormattedMessage {...messages.selectedJobs} values={{ count }} />
                </DropdownMenuLabel>
              </DropdownMenuGroup>
            ) : null}
            {detail ? (
              <RowMenuLinkItems link={detail} icon={<JobsIcon />}>
                <FormattedMessage {...messages.openJob} />
              </RowMenuLinkItems>
            ) : null}
            {editor ? (
              <DropdownMenuItem render={editor}>
                <ContentEditorIcon />
                <FormattedMessage {...messages.openEditor} />
              </DropdownMenuItem>
            ) : null}
            {hasLinks && editing ? <DropdownMenuSeparator /> : null}
            {editing ? <EditingItems editing={editing} /> : null}
          </>
        ) : null,
    };
  };
}
