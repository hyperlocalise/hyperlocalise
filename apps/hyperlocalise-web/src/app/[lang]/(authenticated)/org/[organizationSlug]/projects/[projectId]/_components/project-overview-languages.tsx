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
import { Fragment, useMemo, useState, type ReactNode } from "react";
import {
  CaretDownIcon,
  CaretLeftIcon,
  CaretRightIcon,
  CheckIcon,
  FunnelSimpleIcon,
  InfoIcon,
  LightningIcon,
  MagnifyingGlassIcon,
  XIcon,
} from "@phosphor-icons/react";
import {
  Menu,
  MenuContent,
  MenuGroup,
  MenuGroupLabel,
  MenuRadioGroup,
  MenuRadioItem,
  MenuTrigger,
} from "@ui-sdk/react/menu";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import type { ProjectLocaleProgressRow } from "@/api/routes/project/project.schema";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, Title } from "@/components/ui/typography";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { getLocaleFlagEmoji } from "@/lib/i18n/locales";
import { localeBadgeCode } from "@/lib/projects/locale-progress/project-locale-progress";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import { cn } from "@/lib/primitives/cn";

import type { ApiJob } from "../../../jobs/_components/jobs-page-view";
import {
  buildLanguageRows,
  countLanguagesByFilter,
  filterLanguageRows,
  LANGUAGE_SORTS,
  LANGUAGE_STATUS_FILTERS,
  paginate,
  PROJECT_OVERVIEW_LANGUAGE_SEARCH_THRESHOLD,
  PROJECT_OVERVIEW_LANGUAGES_PAGE_SIZE,
  selectedWordCount,
  type LanguageRowModel,
  type LanguageSort,
  type LanguageStatus,
  type LanguageStatusFilter,
} from "./project-overview-languages-model";
import { projectOverviewLanguagesMessages as messages } from "./project-overview-languages.messages";
import { APPROVED_TONE_CLASS, AWAITING_TONE_CLASS } from "./project-overview-word-progress";

export const MENU_CONTENT_CLASS_NAME = cn(
  "z-popover max-h-(--available-height) min-w-52 overflow-y-auto rounded-2xl bg-popover/95 p-1 text-popover-foreground shadow-floating ring-1 ring-border outline-none backdrop-blur-xl",
  "transition-opacity duration-100 ease-out-quint data-starting-style:opacity-0 data-ending-style:opacity-0",
  // A sheet on small touch screens.
  "data-[presentation=sheet]:inset-x-0 data-[presentation=sheet]:bottom-0 data-[presentation=sheet]:max-h-[85dvh] data-[presentation=sheet]:rounded-b-none data-[presentation=sheet]:p-3",
);

export const MENU_ITEM_CLASS_NAME =
  "relative flex cursor-default items-center gap-2.5 rounded-xl px-3 py-2 text-sm outline-hidden select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 data-[presentation=sheet]:py-3 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0";

export type LanguageRowAction =
  | { kind: "inspect-job"; job: ApiJob }
  | { kind: "view-run"; job: ApiJob }
  | { kind: "review"; locale: string; job: ApiJob | null }
  | { kind: "open-editor"; locale: string }
  | { kind: "translate"; locale: string }
  | { kind: "view-files"; locale: string };

export type LanguagesMode = "edit" | "view-only" | "external";

/** What the trailing link on a row does. External TMS rows only open files. */
export function languageRowAction(status: LanguageStatus, locale: string, mode: LanguagesMode) {
  if (mode === "external") return { kind: "view-files", locale } satisfies LanguageRowAction;
  switch (status.kind) {
    case "failed":
      return { kind: "inspect-job", job: status.job } satisfies LanguageRowAction;
    case "retry-queued":
    case "translating":
      return { kind: "view-run", job: status.job } satisfies LanguageRowAction;
    case "review-job":
      return { kind: "review", locale, job: status.job } satisfies LanguageRowAction;
    case "needs-review":
      return { kind: "review", locale, job: null } satisfies LanguageRowAction;
    case "approved":
      return { kind: "open-editor", locale } satisfies LanguageRowAction;
    case "not-started":
    case "words-left":
      return mode === "view-only"
        ? ({ kind: "open-editor", locale } satisfies LanguageRowAction)
        : ({ kind: "translate", locale } satisfies LanguageRowAction);
    default:
      return assertNever(status);
  }
}

function actionLabel(action: LanguageRowAction, mode: LanguagesMode, intl: IntlShape) {
  switch (action.kind) {
    case "inspect-job":
      return intl.formatMessage(mode === "view-only" ? messages.viewJob : messages.inspectJob);
    case "view-run":
      return intl.formatMessage(messages.viewRun);
    case "review":
      return intl.formatMessage(mode === "view-only" ? messages.viewStrings : messages.review);
    case "open-editor":
      return intl.formatMessage(mode === "view-only" ? messages.viewStrings : messages.openEditor);
    case "translate":
      return intl.formatMessage(messages.translate);
    case "view-files":
      return intl.formatMessage(messages.viewFiles);
    default:
      return assertNever(action);
  }
}

function statusTone(status: LanguageStatus) {
  switch (status.kind) {
    case "failed":
      return { dot: "bg-destructive-solid", text: "text-destructive" };
    case "retry-queued":
    case "translating":
    case "review-job":
    case "needs-review":
      return { dot: "bg-primary-solid", text: "text-primary" };
    case "approved":
      return { dot: "bg-success-solid", text: "text-success" };
    case "not-started":
    case "words-left":
      return { dot: "bg-muted-foreground", text: "text-muted-foreground" };
    default:
      return assertNever(status);
  }
}

export function languageStatusLabel(status: LanguageStatus, mode: LanguagesMode, intl: IntlShape) {
  switch (status.kind) {
    case "failed":
      return intl.formatMessage(messages.statusFailed);
    case "retry-queued":
      return intl.formatMessage(messages.statusRetryQueued);
    case "translating":
      return intl.formatMessage(messages.statusTranslating);
    case "review-job":
    case "needs-review":
      return intl.formatMessage(messages.statusNeedsReview);
    case "approved":
      return intl.formatMessage(messages.statusApproved);
    case "not-started":
      return intl.formatMessage(
        mode === "external" ? messages.statusInProgress : messages.statusNotStarted,
      );
    case "words-left":
      if (mode === "external") return intl.formatMessage(messages.statusInProgress);
      return status.words > 0
        ? intl.formatMessage(messages.statusWordsLeft, { count: status.words })
        : intl.formatMessage(messages.statusStringsLeft, { count: status.strings });
    default:
      return assertNever(status);
  }
}

function filterLabel(filter: LanguageStatusFilter, intl: IntlShape) {
  switch (filter) {
    case "all":
      return intl.formatMessage(messages.filterAll);
    case "needs-review":
      return intl.formatMessage(messages.statusNeedsReview);
    case "translating":
      return intl.formatMessage(messages.statusTranslating);
    case "failed":
      return intl.formatMessage(messages.statusFailed);
    case "not-started":
      return intl.formatMessage(messages.statusNotStarted);
    case "approved":
      return intl.formatMessage(messages.statusApproved);
    default:
      return assertNever(filter);
  }
}

export function LocaleFlag({ locale }: { locale: string }) {
  const flag = getLocaleFlagEmoji(locale);
  if (flag) {
    return (
      <span aria-hidden className="inline-flex w-5 shrink-0 justify-center text-base leading-none">
        {flag}
      </span>
    );
  }
  return (
    <span
      aria-hidden
      className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded bg-muted px-1 font-mono text-2xs font-medium text-muted-foreground uppercase"
    >
      {localeBadgeCode(locale)}
    </span>
  );
}

/** Approved in green, translated-but-unapproved in blue, on one track. */
export function LanguageProgressBar({
  row,
  label,
}: {
  row: ProjectLocaleProgressRow;
  label: string;
}) {
  const approved = Math.min(row.approvalProgress, row.translationProgress);
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={row.translationProgress}
      className="flex h-1.5 w-full overflow-hidden rounded-full bg-muted"
    >
      <span
        className={cn("transition-[width] duration-500 ease-out-quint", APPROVED_TONE_CLASS)}
        style={{ width: `${approved}%` }}
      />
      <span
        className={cn("transition-[width] duration-500 ease-out-quint", AWAITING_TONE_CLASS)}
        style={{ width: `${Math.max(0, row.translationProgress - approved)}%` }}
      />
    </div>
  );
}

const GRID_CLASS =
  "grid items-center gap-x-4 px-4 [grid-template-columns:minmax(10rem,1.3fr)_minmax(6rem,1.6fr)_4.5rem_4.5rem_minmax(7.5rem,1fr)_minmax(7rem,auto)]";
const GRID_SELECT_CLASS =
  "grid items-center gap-x-4 px-4 [grid-template-columns:1rem_minmax(10rem,1.3fr)_minmax(6rem,1.6fr)_4.5rem_4.5rem_minmax(7.5rem,1fr)_minmax(7rem,auto)]";

function HeaderRow({
  selecting,
  allChecked,
}: {
  selecting: SelectionProps | null;
  allChecked: boolean | "indeterminate";
}) {
  const intl = useIntl();
  return (
    <div
      role="row"
      className={cn(
        selecting ? GRID_SELECT_CLASS : GRID_CLASS,
        "h-10 border-b border-border/60 bg-muted/40 text-xs text-muted-foreground",
      )}
    >
      {selecting ? (
        <span role="columnheader" className="flex">
          <Checkbox
            checked={allChecked}
            onCheckedChange={(checked) => selecting.onToggleAll(checked === true)}
            aria-label={intl.formatMessage(messages.selectAll)}
          />
        </span>
      ) : null}
      <span role="columnheader">
        <FormattedMessage {...messages.columnLanguage} />
      </span>
      <span role="columnheader">
        <FormattedMessage {...messages.columnProgress} />
      </span>
      <span role="columnheader" className="text-end">
        <FormattedMessage {...messages.columnTranslated} />
      </span>
      <span role="columnheader" className="text-end">
        <FormattedMessage {...messages.columnApproved} />
      </span>
      <span role="columnheader">
        <FormattedMessage {...messages.columnStatus} />
      </span>
      <span role="columnheader" className="sr-only">
        <FormattedMessage {...messages.columnAction} />
      </span>
    </div>
  );
}

function SkeletonRows({ count, selecting }: { count: number; selecting: boolean }) {
  return (
    <>
      {Array.from({ length: count }, (_, index) => (
        <div
          key={index}
          className={cn(
            selecting ? GRID_SELECT_CLASS : GRID_CLASS,
            "h-12 border-b border-border/50 last:border-b-0",
          )}
        >
          {selecting ? <span /> : null}
          <Skeleton height={2.5} width={28} />
          <Skeleton height={2.5} width="full" />
          <Skeleton height={2.5} width={10} className="ms-auto" />
          <Skeleton height={2.5} width={10} className="ms-auto" />
          <Skeleton height={2.5} width={24} />
          <Skeleton height={2.5} width={16} className="ms-auto" />
        </div>
      ))}
    </>
  );
}

type SelectionProps = {
  selected: ReadonlySet<string>;
  onToggle: (locale: string, checked: boolean) => void;
  onToggleAll: (checked: boolean) => void;
};

function LanguageRow({
  model,
  mode,
  expanded,
  onToggleExpanded,
  onAction,
  details,
  selecting,
}: {
  model: LanguageRowModel;
  mode: LanguagesMode;
  expanded: boolean;
  onToggleExpanded: () => void;
  onAction: (action: LanguageRowAction) => void;
  details: ReactNode;
  selecting: SelectionProps | null;
}) {
  const intl = useIntl();
  const { row, status } = model;
  const tone = statusTone(status);
  const action = languageRowAction(status, row.locale, mode);
  const checked = selecting?.selected.has(row.locale) ?? false;
  const canExpand = Boolean(details) && !selecting;

  return (
    <div
      role="rowgroup"
      className={cn(
        "border-b border-border/50 last:border-b-0",
        checked && "bg-primary-muted/60",
        expanded && "bg-muted/25",
      )}
    >
      <div
        role="row"
        aria-expanded={canExpand ? expanded : undefined}
        className={cn(
          selecting ? GRID_SELECT_CLASS : GRID_CLASS,
          "min-h-12 py-2 text-sm",
          canExpand && "cursor-pointer hover:bg-muted/40",
        )}
        onClick={(event) => {
          if (!canExpand) return;
          // The trailing action and its link handle their own clicks.
          if ((event.target as HTMLElement).closest("a,button,[role=checkbox]")) return;
          onToggleExpanded();
        }}
      >
        {selecting ? (
          <span role="cell" className="flex">
            <Checkbox
              checked={checked}
              onCheckedChange={(next) => selecting.onToggle(row.locale, next === true)}
              aria-label={intl.formatMessage(messages.selectLanguage, { language: model.label })}
            />
          </span>
        ) : null}
        <span role="cell" className="flex min-w-0 items-center gap-2.5">
          <LocaleFlag locale={row.locale} />
          {canExpand ? (
            <button
              type="button"
              onClick={onToggleExpanded}
              aria-expanded={expanded}
              className="min-w-0 truncate rounded-sm text-start font-medium text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {model.label}
            </button>
          ) : (
            <span className="min-w-0 truncate font-medium text-foreground">{model.label}</span>
          )}
        </span>
        <span role="cell">
          <LanguageProgressBar
            row={row}
            label={intl.formatMessage(messages.progressLabel, { language: model.label })}
          />
        </span>
        <span role="cell" className="text-end font-mono text-sm tabular-nums">
          <FormattedMessage {...messages.percent} values={{ percent: row.translationProgress }} />
        </span>
        <span role="cell" className="text-end font-mono text-sm tabular-nums">
          <FormattedMessage {...messages.percent} values={{ percent: row.approvalProgress }} />
        </span>
        <span role="cell" className={cn("flex min-w-0 items-center gap-2 text-sm", tone.text)}>
          <span className={cn("size-1.5 shrink-0 rounded-full", tone.dot)} aria-hidden />
          <span className="truncate">{languageStatusLabel(status, mode, intl)}</span>
        </span>
        <span role="cell" className="flex justify-end">
          <button
            type="button"
            onClick={() => onAction(action)}
            className="group inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 text-sm font-medium whitespace-nowrap text-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
          >
            {actionLabel(action, mode, intl)}
            <CaretRightIcon className="size-3.5 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
          </button>
        </span>
      </div>
      {canExpand && expanded ? (
        <div className="collapsible-panel-motion border-t border-border/40 px-4 py-4">
          {details}
        </div>
      ) : null}
    </div>
  );
}

function MobileLanguageRow({
  model,
  mode,
  onOpen,
  selecting,
}: {
  model: LanguageRowModel;
  mode: LanguagesMode;
  onOpen: (row: ProjectLocaleProgressRow) => void;
  selecting: SelectionProps | null;
}) {
  const intl = useIntl();
  const tone = statusTone(model.status);
  const checked = selecting?.selected.has(model.row.locale) ?? false;
  const body = (
    <>
      <LocaleFlag locale={model.row.locale} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-baseline justify-between gap-2">
          <Text tagName="span" weight="medium" lineClamp={1}>
            {model.label}
          </Text>
          <Text tagName="span" size="xsmall" weight="medium" className={cn("shrink-0", tone.text)}>
            {languageStatusLabel(model.status, mode, intl)}
          </Text>
        </span>
        <Text tagName="span" size="xsmall" tone="subtle" numeric="tabular">
          <FormattedMessage
            {...messages.mobileProgress}
            values={{
              translated: model.row.translationProgress,
              approved: model.row.approvalProgress,
            }}
          />
        </Text>
      </span>
    </>
  );

  if (selecting) {
    // While choosing languages, the whole row toggles the language instead of opening it.
    return (
      <div
        className={cn(
          "flex w-full cursor-pointer items-center gap-3 border-b border-border/50 py-3 last:border-b-0",
          checked && "bg-primary-muted/60",
        )}
        onClick={(event) => {
          if ((event.target as HTMLElement).closest("[role=checkbox]")) return;
          selecting.onToggle(model.row.locale, !checked);
        }}
      >
        <Checkbox
          checked={checked}
          onCheckedChange={(next) => selecting.onToggle(model.row.locale, next === true)}
          aria-label={intl.formatMessage(messages.selectLanguage, { language: model.label })}
        />
        {body}
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onOpen(model.row)}
      className="flex w-full items-center gap-3 border-b border-border/50 py-3 text-start outline-none last:border-b-0 focus-visible:bg-muted/50"
    >
      {body}
      <CaretRightIcon className="size-4 shrink-0 text-muted-foreground" />
    </button>
  );
}

function StatusFilterMenu({
  filter,
  counts,
  onChange,
}: {
  filter: LanguageStatusFilter;
  counts: Record<LanguageStatusFilter, number>;
  onChange: (filter: LanguageStatusFilter) => void;
}) {
  const intl = useIntl();
  return (
    <Menu presentation="auto">
      <MenuTrigger
        render={
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-active={filter !== "all" ? "" : undefined}
          />
        }
      >
        <FunnelSimpleIcon />
        {filter === "all" ? <FormattedMessage {...messages.filter} /> : filterLabel(filter, intl)}
      </MenuTrigger>
      <MenuContent align="end" sideOffset={6} className={MENU_CONTENT_CLASS_NAME}>
        <MenuGroup>
          <MenuGroupLabel className="px-3 pt-2 pb-1 text-xs font-medium text-muted-foreground data-[presentation=sheet]:text-base data-[presentation=sheet]:text-foreground">
            <FormattedMessage {...messages.filterHeading} />
          </MenuGroupLabel>
          <MenuRadioGroup
            value={filter}
            onValueChange={(value) => onChange(value as LanguageStatusFilter)}
          >
            {LANGUAGE_STATUS_FILTERS.map((option) => (
              <MenuRadioItem
                key={option}
                value={option}
                closeOnSelect
                label={filterLabel(option, intl)}
                className={cn(MENU_ITEM_CLASS_NAME, "group/radio")}
              >
                <CheckIcon className="invisible text-primary group-data-checked/radio:visible" />
                <span className="flex-1">{filterLabel(option, intl)}</span>
                <Text tagName="span" size="xsmall" tone="subtle" numeric="tabular">
                  {intl.formatNumber(counts[option])}
                </Text>
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        </MenuGroup>
      </MenuContent>
    </Menu>
  );
}

const SORT_MESSAGES = {
  az: messages.sortAz,
  za: messages.sortZa,
  "least-translated": messages.sortLeastTranslated,
  "most-translated": messages.sortMostTranslated,
} as const satisfies Record<LanguageSort, unknown>;

function SortMenu({
  sort,
  onChange,
}: {
  sort: LanguageSort;
  onChange: (sort: LanguageSort) => void;
}) {
  const intl = useIntl();
  const label = (value: LanguageSort) => intl.formatMessage(SORT_MESSAGES[value]);
  return (
    <Menu presentation="auto">
      <MenuTrigger render={<Button type="button" variant="outline" size="sm" />}>
        {label(sort)}
        <CaretDownIcon data-icon="inline-end" />
      </MenuTrigger>
      <MenuContent align="end" sideOffset={6} className={cn(MENU_CONTENT_CLASS_NAME, "min-w-36")}>
        <MenuRadioGroup value={sort} onValueChange={(value) => onChange(value as LanguageSort)}>
          {LANGUAGE_SORTS.map((option) => (
            <MenuRadioItem
              key={option}
              value={option}
              closeOnSelect
              className={cn(MENU_ITEM_CLASS_NAME, "group/radio")}
            >
              <CheckIcon className="invisible text-primary group-data-checked/radio:visible" />
              {label(option)}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuContent>
    </Menu>
  );
}

function CenteredState({
  icon,
  title,
  description,
  actions,
}: {
  icon: ReactNode;
  title: ReactNode;
  description: ReactNode;
  actions: ReactNode;
}) {
  return (
    <div className="px-6 py-12" role="status">
      <Rows spacing="1u" align="center">
        <span className="text-muted-foreground [&_svg]:size-5">{icon}</span>
        <Text weight="bold" alignment="center">
          {title}
        </Text>
        <Text size="small" tone="subtle" alignment="center" wrapStyle="pretty">
          {description}
        </Text>
        <Row spacing="1u" wrap="wrap" align="center">
          {actions}
        </Row>
      </Rows>
    </div>
  );
}

export type ProjectOverviewLanguagesProps = {
  locales: readonly ProjectLocaleProgressRow[];
  jobs: readonly ApiJob[];
  mode: LanguagesMode;
  expectedLocaleCount: number;
  isLoading: boolean;
  isError: boolean;
  isRetrying: boolean;
  onRetry: () => void;
  onAction: (action: LanguageRowAction) => void;
  /** Mobile rows open a sheet with this language's details. */
  onOpenLanguage: (row: ProjectLocaleProgressRow) => void;
  /** Detail shown when a desktop row is expanded; null keeps rows closed. */
  renderDetails?: (model: LanguageRowModel, collapse: () => void) => ReactNode;
  /** When set, rows show checkboxes and the header turns into a selection bar. */
  selection?: {
    selected: ReadonlySet<string>;
    onSelectedChange: (selected: ReadonlySet<string>) => void;
    onCancel: () => void;
    onConfirm: () => void;
  } | null;
};

export function ProjectOverviewLanguages({
  locales,
  jobs,
  mode,
  expectedLocaleCount,
  isLoading,
  isError,
  isRetrying,
  onRetry,
  onAction,
  onOpenLanguage,
  renderDetails,
  selection,
}: ProjectOverviewLanguagesProps) {
  const intl = useIntl();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<LanguageStatusFilter>("all");
  const [sort, setSort] = useState<LanguageSort>("az");
  const [page, setPage] = useState(1);
  const [expandedLocale, setExpandedLocale] = useState<string | null>(null);

  const rows = useMemo(
    () =>
      buildLanguageRows({
        locales,
        jobs,
        getLabel: (locale) => formatLocaleDisplayName(intl, locale),
      }),
    [intl, jobs, locales],
  );
  const counts = useMemo(() => countLanguagesByFilter(rows), [rows]);
  const visible = useMemo(
    () => filterLanguageRows(rows, { query, filter, sort }),
    [filter, query, rows, sort],
  );
  const paged = paginate(visible, page, PROJECT_OVERVIEW_LANGUAGES_PAGE_SIZE);
  const isFiltered = filter !== "all" || query.trim() !== "";
  const showSearch = rows.length > PROJECT_OVERVIEW_LANGUAGE_SEARCH_THRESHOLD || query !== "";
  const showTools = !isLoading && !isError && rows.length > 0;
  const busy = isLoading || isRetrying;

  const selecting: SelectionProps | null = selection
    ? {
        selected: selection.selected,
        onToggle: (locale, checked) => {
          const next = new Set(selection.selected);
          if (checked) next.add(locale);
          else next.delete(locale);
          selection.onSelectedChange(next);
        },
        onToggleAll: (checked) =>
          selection.onSelectedChange(
            checked ? new Set(visible.map((row) => row.row.locale)) : new Set(),
          ),
      }
    : null;
  const selectedCount = selection?.selected.size ?? 0;
  const allChecked: boolean | "indeterminate" =
    selectedCount === 0 ? false : selectedCount >= visible.length ? true : "indeterminate";

  const resetPage = () => setPage(1);

  return (
    <Rows spacing="1.5u" tagName="section" aria-labelledby="project-overview-languages">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Title tagName="h2" typographyRole="section-title" id="project-overview-languages">
          <FormattedMessage {...messages.title} />
        </Title>
        {selection ? (
          <Text
            tagName="span"
            size="small"
            weight="medium"
            tone="info"
            numeric="tabular"
            aria-live="polite"
          >
            <FormattedMessage
              {...messages.selectedSummary}
              values={{
                count: selectedCount,
                words: intl.formatMessage(messages.wordsCount, {
                  count: selectedWordCount(rows, selection.selected),
                }),
              }}
            />
          </Text>
        ) : showTools && rows.length > PROJECT_OVERVIEW_LANGUAGE_SEARCH_THRESHOLD ? (
          <Text tagName="span" size="small" tone="subtle" numeric="tabular">
            {isFiltered ? (
              <FormattedMessage
                {...messages.filteredCount}
                values={{ shown: visible.length, total: rows.length }}
              />
            ) : (
              intl.formatNumber(rows.length)
            )}
          </Text>
        ) : null}

        <div className="ms-auto flex flex-wrap items-center gap-2">
          {selection ? (
            <>
              <Button type="button" variant="ghost" size="sm" onClick={selection.onCancel}>
                <FormattedMessage {...messages.cancel} />
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={selectedCount === 0}
                onClick={selection.onConfirm}
              >
                <LightningIcon data-icon="inline-start" />
                <FormattedMessage {...messages.translateSelected} />
              </Button>
            </>
          ) : showTools ? (
            <>
              {showSearch ? (
                <div className="relative hidden sm:block">
                  <MagnifyingGlassIcon className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={query}
                    onChange={(event) => {
                      setQuery(event.currentTarget.value);
                      resetPage();
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Escape") setQuery("");
                    }}
                    placeholder={intl.formatMessage(messages.searchPlaceholder)}
                    aria-label={intl.formatMessage(messages.searchPlaceholder)}
                    size="sm"
                    className="w-48 ps-8 pe-8"
                  />
                  {query ? (
                    <button
                      type="button"
                      onClick={() => setQuery("")}
                      aria-label={intl.formatMessage(messages.clearSearch)}
                      className="absolute end-1.5 top-1/2 inline-flex size-5 -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:text-foreground"
                    >
                      <XIcon className="size-3.5" />
                    </button>
                  ) : null}
                </div>
              ) : null}
              <div className="flex items-center">
                <StatusFilterMenu
                  filter={filter}
                  counts={counts}
                  onChange={(next) => {
                    setFilter(next);
                    resetPage();
                  }}
                />
                {filter !== "all" ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => {
                      setFilter("all");
                      resetPage();
                    }}
                    aria-label={intl.formatMessage(messages.removeStatusFilter)}
                  >
                    <XIcon />
                  </Button>
                ) : null}
              </div>
              <div className="hidden sm:block">
                <SortMenu
                  sort={sort}
                  onChange={(next) => {
                    setSort(next);
                    resetPage();
                  }}
                />
              </div>
            </>
          ) : null}
        </div>
      </div>

      {isError && !isRetrying ? (
        <div className="rounded-xl border border-border bg-card">
          <CenteredState
            icon={<InfoIcon className="text-warning" />}
            title={<FormattedMessage {...messages.loadErrorTitle} />}
            description={<FormattedMessage {...messages.loadErrorDescription} />}
            actions={
              <Button type="button" variant="outline" size="sm" onClick={onRetry}>
                <FormattedMessage {...messages.retryLoad} />
              </Button>
            }
          />
        </div>
      ) : !busy && rows.length === 0 ? (
        <Text size="small" tone="subtle">
          <FormattedMessage {...messages.noLanguages} />
        </Text>
      ) : !busy && visible.length === 0 ? (
        <div className="rounded-xl border border-border bg-card">
          <CenteredState
            icon={<FunnelSimpleIcon />}
            title={
              query.trim() && filter !== "all" ? (
                <FormattedMessage
                  {...messages.noMatchesInFilter}
                  values={{ query: query.trim(), filter: filterLabel(filter, intl) }}
                />
              ) : query.trim() ? (
                <FormattedMessage {...messages.noMatches} values={{ query: query.trim() }} />
              ) : (
                <FormattedMessage
                  {...messages.noMatchesFilterOnly}
                  values={{ filter: filterLabel(filter, intl) }}
                />
              )
            }
            description={
              filter !== "all" && counts[filter] > 0 ? (
                <FormattedMessage
                  {...messages.noMatchesHint}
                  values={{ count: counts[filter], filter: filterLabel(filter, intl) }}
                />
              ) : (
                <FormattedMessage {...messages.noMatchesGeneric} />
              )
            }
            actions={
              <>
                {query.trim() ? (
                  <Button type="button" size="sm" onClick={() => setQuery("")}>
                    <FormattedMessage {...messages.clearSearch} />
                  </Button>
                ) : null}
                {filter !== "all" ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setFilter("all")}
                  >
                    <FormattedMessage {...messages.removeStatusFilter} />
                  </Button>
                ) : null}
              </>
            }
          />
        </div>
      ) : (
        <>
          {/* Desktop table */}
          <div
            role="table"
            aria-label={intl.formatMessage(messages.title)}
            aria-busy={busy || undefined}
            className="hidden overflow-x-auto rounded-xl border border-border bg-card sm:block"
          >
            <div className="min-w-[44rem]">
              <HeaderRow selecting={selecting} allChecked={allChecked} />
              {busy ? (
                <SkeletonRows
                  count={Math.min(
                    Math.max(expectedLocaleCount, 1),
                    PROJECT_OVERVIEW_LANGUAGES_PAGE_SIZE,
                  )}
                  selecting={Boolean(selecting)}
                />
              ) : (
                <div className="fade-in-on-mount">
                  {paged.items.map((model) => (
                    <Fragment key={model.row.locale}>
                      <LanguageRow
                        model={model}
                        mode={mode}
                        expanded={expandedLocale === model.row.locale}
                        onToggleExpanded={() =>
                          setExpandedLocale((current) =>
                            current === model.row.locale ? null : model.row.locale,
                          )
                        }
                        onAction={onAction}
                        details={renderDetails?.(model, () => setExpandedLocale(null)) ?? null}
                        selecting={selecting}
                      />
                    </Fragment>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Mobile list */}
          <div className="sm:hidden">
            {busy ? (
              <Rows spacing="1.5u">
                {Array.from({ length: Math.min(Math.max(expectedLocaleCount, 1), 4) }, (_, i) => (
                  <Skeleton key={i} height={10} width="full" />
                ))}
              </Rows>
            ) : (
              <div>
                {paged.items.map((model) => (
                  <MobileLanguageRow
                    key={model.row.locale}
                    model={model}
                    mode={mode}
                    onOpen={onOpenLanguage}
                    selecting={selecting}
                  />
                ))}
              </div>
            )}
          </div>

          {!busy && paged.pageCount > 1 ? (
            <nav
              className="flex flex-wrap items-center justify-between gap-3 pt-1 text-sm"
              aria-label={intl.formatMessage(messages.pagination)}
            >
              <span className="text-muted-foreground tabular-nums">
                <FormattedMessage
                  {...messages.showingRange}
                  values={{ first: paged.first, last: paged.last, total: visible.length }}
                />
              </span>
              <span className="flex items-center gap-2">
                <span className="font-medium tabular-nums">
                  <FormattedMessage
                    {...messages.pageOf}
                    values={{ page: paged.page, count: paged.pageCount }}
                  />
                </span>
                {paged.page > 1 ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setPage(paged.page - 1)}
                  >
                    <CaretLeftIcon data-icon="inline-start" />
                    <FormattedMessage {...messages.previousPage} />
                  </Button>
                ) : null}
                {paged.page < paged.pageCount ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setPage(paged.page + 1)}
                  >
                    <CaretRightIcon data-icon="inline-start" />
                    <FormattedMessage {...messages.nextPage} />
                  </Button>
                ) : null}
              </span>
            </nav>
          ) : null}
        </>
      )}
    </Rows>
  );
}
