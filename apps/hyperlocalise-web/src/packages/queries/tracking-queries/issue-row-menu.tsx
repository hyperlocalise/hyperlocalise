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
import { CircleDashedIcon, FlagIcon, TagIcon, UserCircleIcon } from "@phosphor-icons/react";
import type { ReactElement, ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { ContentEditorIcon, QueriesIcon } from "@/components/ui/app-icons";
import {
  DropdownMenuGroup,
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
import { RowMenuLinkItems, type RowMenuContent } from "@/components/ui/row-menu";
import { Text } from "@/components/ui/typography";
import { fullBarOf, sortPeople } from "@/packages/workspace/choosing-people/person-choice";
import { PersonMenuRow } from "@/packages/workspace/choosing-people/person-facts";

import {
  AssigneeAvatar,
  memberPrimaryLabel,
  personFromMember,
  type AssignableIssueMember,
} from "./issue-assignee-options";
import type { IssueGroupedListItem } from "./issue-grouped-list";
import {
  issuePriorityLabel,
  issuePriorityValues,
  issueStatusLabel,
  issueStatusValues,
  issueTypeLabel,
  issueTypeValues,
  type IssuePriorityValue,
  type IssueStatusValue,
  type IssueTypeValue,
} from "./issue-labels";
import { IssuePriorityIcon } from "./issue-priority-icon";
import { issueRowMenuMessages as messages } from "./issue-row-menu.messages";
import { IssueStatusIcon } from "./issue-status-icon";
import { IssueTypeDot } from "./issue-type-picker";

/** What people who edit queries can change from the menu of a query. */
export type IssueMenuEditing = {
  /** The query, or every selected query when it is one of them. */
  targets: readonly IssueGroupedListItem[];
  /** Null when the queries are of several projects, because each project has its own people. */
  people: {
    list: readonly AssignableIssueMember[];
    isLoading: boolean;
    isError?: boolean;
  } | null;
  /** An action is going, so nothing can change. */
  disabled: boolean;
  /** Called when the menu opens, so the people load only when needed. */
  onOpen: () => void;
  onAssign: (assigneeUserId: string | null) => void;
  onSetStatus: (status: IssueStatusValue) => void;
  onSetPriority: (priority: IssuePriorityValue) => void;
  onSetIssueType: (issueType: IssueTypeValue) => void;
};

/** A link without children, or null when there is no such page. */
export type IssueMenuLinkRenderer = (link: {
  issue: IssueGroupedListItem;
  to: "query" | "editor";
}) => ReactElement | null;

const NOBODY = "nobody";

/** The one value that all of the queries have, or undefined when they differ. */
function shared<T>(
  issues: readonly IssueGroupedListItem[],
  valueOf: (issue: IssueGroupedListItem) => T,
): T | undefined {
  const values = new Set(issues.map(valueOf));
  return values.size === 1 ? [...values][0] : undefined;
}

/** A field with a short list of values. */
function FieldItem<T extends string>({
  icon,
  label,
  /** Undefined when the queries differ. */
  current,
  values,
  labelOf,
  iconOf,
  disabled,
  onChange,
}: {
  icon: ReactNode;
  label: ReactNode;
  current: string | null | undefined;
  values: readonly T[];
  labelOf: (value: string) => string;
  iconOf: (value: string) => ReactNode;
  disabled: boolean;
  onChange: (value: T) => void;
}) {
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger
        disabled={disabled}
        value={
          current === undefined ? (
            <FormattedMessage {...messages.mixed} />
          ) : current === null ? (
            <FormattedMessage {...messages.none} />
          ) : (
            <>
              {iconOf(current)}
              <Text tagName="span" size="inherit" lineClamp={1}>
                {labelOf(current)}
              </Text>
            </>
          )
        }
      >
        {icon}
        {label}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        <DropdownMenuRadioGroup
          value={current ?? ""}
          onValueChange={(next) => {
            const value = values.find((known) => known === next);
            if (value && value !== current) onChange(value);
          }}
        >
          {values.map((value) => (
            <DropdownMenuRadioItem key={value} value={value} label={labelOf(value)} closeOnSelect>
              {iconOf(value)}
              {labelOf(value)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

function AssigneeItem({
  editing,
  people,
}: {
  editing: IssueMenuEditing;
  people: NonNullable<IssueMenuEditing["people"]>;
}) {
  const { targets, disabled, onAssign } = editing;
  // Someone from outside has a name and no account.
  const current = shared(
    targets,
    (issue) => issue.assigneeUserId ?? (issue.assignee ? `name:${issue.assignee}` : NOBODY),
  );
  const member = people.list.find(({ userId }) => userId === current);
  const name = member ? memberPrimaryLabel(member) : targets[0]?.assignee;
  const locales = [...new Set(targets.flatMap(({ targetLocale }) => targetLocale ?? []))];
  const persons = sortPeople(people.list.map(personFromMember), locales);
  // The current person comes first, so a long list doesn't hide the check.
  const list = [
    ...persons.filter(({ id }) => id === current),
    ...persons.filter(({ id }) => id !== current),
  ];
  const full = fullBarOf(persons);
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger
        disabled={disabled}
        value={
          current === undefined ? (
            <FormattedMessage {...messages.mixed} />
          ) : current === NOBODY || !name ? (
            <FormattedMessage {...messages.nobody} />
          ) : (
            <>
              <AssigneeAvatar label={name} avatarUrl={member?.avatarUrl} seed={current} />
              <Text tagName="span" size="inherit" lineClamp={1} dir="auto" lang="">
                {name}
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
            if (id !== current) onAssign(id === NOBODY ? null : id);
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
                {...(people.isError ? messages.peopleFailed : messages.peopleEmpty)}
              />
            )}
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

function EditingItems({ editing }: { editing: IssueMenuEditing }) {
  const intl = useIntl();
  const { targets, people, disabled, onSetStatus, onSetPriority, onSetIssueType } = editing;
  return (
    <>
      <FieldItem
        icon={<CircleDashedIcon />}
        label={<FormattedMessage {...messages.status} />}
        current={shared(targets, ({ status }) => status)}
        values={issueStatusValues}
        labelOf={(status) => issueStatusLabel(intl, status)}
        iconOf={(status) => <IssueStatusIcon status={status} className="size-3.5" />}
        disabled={disabled}
        onChange={onSetStatus}
      />
      {people ? <AssigneeItem editing={editing} people={people} /> : null}
      <FieldItem
        icon={<FlagIcon />}
        label={<FormattedMessage {...messages.priority} />}
        current={shared(targets, ({ priority }) => priority || null)}
        values={issuePriorityValues}
        labelOf={(priority) => issuePriorityLabel(intl, priority)}
        iconOf={(priority) => <IssuePriorityIcon priority={priority} size="sm" />}
        disabled={disabled}
        onChange={onSetPriority}
      />
      <FieldItem
        icon={<TagIcon />}
        label={<FormattedMessage {...messages.type} />}
        current={shared(targets, ({ issueType }) => issueType || null)}
        values={issueTypeValues}
        labelOf={(type) => issueTypeLabel(intl, type)}
        iconOf={(type) => <IssueTypeDot type={type} />}
        disabled={disabled}
        onChange={onSetIssueType}
      />
    </>
  );
}

/**
 * The `RowMenu` of a query. On a selected query it changes all selected queries, and says how many.
 */
export function useIssueRowMenu({
  renderMenuLink,
  editing: editingOf,
}: {
  renderMenuLink?: IssueMenuLinkRenderer;
  /** For people who edit queries. */
  editing?: (issue: IssueGroupedListItem) => IssueMenuEditing | null;
}) {
  const intl = useIntl();
  return (issue: IssueGroupedListItem): RowMenuContent => {
    const editing = editingOf?.(issue) ?? null;
    const count = editing?.targets.length ?? 1;
    const isMany = count > 1;
    const page = isMany ? null : (renderMenuLink?.({ issue, to: "query" }) ?? null);
    const editor = isMany ? null : (renderMenuLink?.({ issue, to: "editor" }) ?? null);
    const hasLinks = page !== null || editor !== null;
    return {
      label: isMany
        ? intl.formatMessage(messages.actionsForMany, { count })
        : intl.formatMessage(messages.actionsFor, { name: issue.title }),
      onOpenChange: (open) => {
        if (open) editing?.onOpen();
      },
      items:
        hasLinks || editing ? (
          <>
            {isMany ? (
              <DropdownMenuGroup>
                <DropdownMenuLabel>
                  <FormattedMessage {...messages.selectedQueries} values={{ count }} />
                </DropdownMenuLabel>
              </DropdownMenuGroup>
            ) : null}
            {page ? (
              <RowMenuLinkItems link={page} icon={<QueriesIcon />}>
                <FormattedMessage {...messages.openQuery} />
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
