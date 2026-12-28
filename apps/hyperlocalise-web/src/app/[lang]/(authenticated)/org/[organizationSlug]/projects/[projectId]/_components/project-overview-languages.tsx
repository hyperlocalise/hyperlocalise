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
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import {
  ListTable,
  RowDetailsButton,
  type GroupedTableColumn,
} from "@/components/ui/grouped-table";
import { RowName } from "@/components/ui/row-name";
import { sortRowsBy } from "@/components/ui/table-column-layout";
import { TableColumnsMenu } from "@/components/ui/table-columns-menu";
import { useTableLayout } from "@/components/ui/use-table-layout";
import { StatusBadge, type StatusKind } from "@/components/ui/status-badge";
import { useMemo, useState, type ReactNode } from "react";
import { CaretLeftIcon, CaretRightIcon, FunnelSimpleIcon, XIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import type { ProjectLocaleProgressRow } from "@/api/routes/project/project.schema";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Box } from "@/components/ui/layout/box";
import { LoadError } from "@/components/ui/load-error";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, Title } from "@/components/ui/typography";
import { SearchField } from "@/components/ui/search-field";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import { cn } from "@/lib/primitives/cn";
import { Meter } from "@/components/ui/meter";
import { LanguageFlag } from "@/components/ui/language";
import { percentDone } from "@/lib/primitives/percent-done";

import type { ApiJob } from "../../../jobs/_components/job-row";
import {
  buildLanguageRows,
  countLanguagesByFilter,
  filterLanguageRows,
  LANGUAGE_STATUS_ORDER,
  LANGUAGE_STATUS_FILTERS,
  paginate,
  PROJECT_OVERVIEW_LANGUAGE_SEARCH_THRESHOLD,
  PROJECT_OVERVIEW_LANGUAGES_PAGE_SIZE,
  type LanguageRowModel,
  type LanguageStatus,
  type LanguageStatusFilter,
} from "./project-overview-languages-model";
import { projectOverviewLanguagesMessages as messages } from "./project-overview-languages.messages";

export type LanguageRowAction =
  | { kind: "inspect-job"; job: ApiJob }
  | { kind: "view-run"; job: ApiJob }
  | { kind: "review"; locale: string; job: ApiJob | null }
  | { kind: "open-editor"; locale: string }
  | { kind: "translate"; locale: string }
  | { kind: "view-files"; locale: string };

/** `no-ai` is `edit` where AI is switched off: people translate in the editor instead. */
export type LanguagesMode = "edit" | "no-ai" | "view-only" | "external";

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
      return mode !== "edit"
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

function languageStatusKind(status: LanguageStatus): StatusKind {
  switch (status.kind) {
    case "failed":
      return "failed";
    case "translating":
      return "running";
    case "review-job":
    case "needs-review":
      return "waiting";
    case "approved":
      return "done";
    case "retry-queued":
    case "not-started":
    case "words-left":
      return "queued";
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
    <Meter
      label={label}
      segments={[
        { value: approved, tone: "positive" },
        { value: row.translationProgress - approved, tone: "primary" },
      ]}
    />
  );
}

type SelectionProps = {
  selected: ReadonlySet<string>;
  onSelect: (locales: readonly string[], checked: boolean) => void;
};

function useLanguageColumns({
  mode,
  openLocale,
  onToggleOpen,
  onAction,
}: {
  mode: LanguagesMode;
  openLocale: string | null;
  /** Null while the rows don't open. */
  onToggleOpen: ((locale: string) => void) | null;
  onAction: (action: LanguageRowAction) => void;
}): GroupedTableColumn<LanguageRowModel>[] {
  const intl = useIntl();
  return [
    {
      id: "language",
      label: intl.formatMessage(messages.columnLanguage),
      primary: true,
      sortValue: ({ label }) => label,
      cell: ({ row, label }) => (
        <RowName
          leading={
            <>
              {onToggleOpen ? (
                <RowDetailsButton
                  open={openLocale === row.locale}
                  label={intl.formatMessage(messages.languageDetails, { language: label })}
                  onToggle={() => onToggleOpen(row.locale)}
                />
              ) : null}
              <LanguageFlag locale={row.locale} />
            </>
          }
          name={label}
          fullName={label}
          detail={row.locale}
        />
      ),
    },
    {
      id: "status",
      label: intl.formatMessage(messages.columnStatus),
      kind: "status",
      width: "medium",
      minRem: 9.5,
      sortValue: ({ status }) => LANGUAGE_STATUS_ORDER.indexOf(status.kind),
      cell: ({ status }) => (
        <StatusBadge status={languageStatusKind(status)}>
          {languageStatusLabel(status, mode, intl)}
        </StatusBadge>
      ),
    },
    {
      id: "progress",
      label: intl.formatMessage(messages.columnProgress),
      width: "wide",
      minRem: 6,
      cell: ({ row, label }) => (
        <LanguageProgressBar
          row={row}
          label={intl.formatMessage(messages.progressLabel, { language: label })}
        />
      ),
    },
    {
      id: "translated",
      label: intl.formatMessage(messages.columnTranslated),
      numeric: true,
      width: "narrow",
      sortValue: ({ translatedPercent }) => translatedPercent,
      cell: ({ row }) => (
        <FormattedMessage
          {...messages.percent}
          values={{ percent: percentDone(row.translationProgress) }}
        />
      ),
    },
    {
      id: "approved",
      label: intl.formatMessage(messages.columnApproved),
      numeric: true,
      width: "narrow",
      sortValue: ({ approvedPercent }) => approvedPercent,
      cell: ({ row }) => (
        <FormattedMessage
          {...messages.percent}
          values={{ percent: percentDone(row.approvalProgress) }}
        />
      ),
    },
    {
      id: "actions",
      label: intl.formatMessage(messages.columnAction),
      hideLabel: true,
      actions: true,
      align: "end",
      width: "compact",
      cell: ({ row, status }) => {
        const action = languageRowAction(status, row.locale, mode);
        return (
          <Button type="button" variant="ghost" size="xs" onClick={() => onAction(action)}>
            {actionLabel(action, mode, intl)}
            <CaretRightIcon data-icon="inline-end" className="rtl:rotate-180" />
          </Button>
        );
      },
    },
  ];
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
  const checked = selecting?.selected.has(model.row.locale) ?? false;
  const body = (
    <>
      <LanguageFlag locale={model.row.locale} />
      <Box
        tagName="span"
        display="flex"
        minWidth="0"
        flexSize="grow"
        flexDirection="column"
        spacing="0.25u"
      >
        <Row tagName="span" spacing="1u" alignX="spaceBetween" alignY="baseline">
          <Text tagName="span" weight="medium" lineClamp={1}>
            {model.label}
          </Text>
          <StatusBadge status={languageStatusKind(model.status)} size="xs">
            {languageStatusLabel(model.status, mode, intl)}
          </StatusBadge>
        </Row>
        <Text tagName="span" size="xsmall" tone="subtle" numeric="tabular">
          <FormattedMessage
            {...messages.mobileProgress}
            values={{
              translated: percentDone(model.row.translationProgress),
              approved: percentDone(model.row.approvalProgress),
            }}
          />
        </Text>
      </Box>
    </>
  );

  if (selecting) {
    // While choosing languages, the whole row toggles the language instead of opening it.
    return (
      // oxlint-disable-next-line jsx-a11y/click-events-have-key-events -- The checkbox in the row does the same.
      <div
        className={cn(
          "flex w-full cursor-pointer items-center gap-3 border-b border-border-faint py-3 last:border-b-0",
          checked && "bg-primary-muted/60",
        )}
        onClick={(event) => {
          if ((event.target as HTMLElement).closest("[role=checkbox]")) return;
          selecting.onSelect([model.row.locale], !checked);
        }}
      >
        <Checkbox
          checked={checked}
          onCheckedChange={(next) => selecting.onSelect([model.row.locale], next === true)}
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
      className="flex w-full items-center gap-3 border-b border-border-faint py-3 text-start outline-none last:border-b-0 focus-visible:bg-accent-muted"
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
    <DropdownMenu presentation="auto">
      <DropdownMenuTrigger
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
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={6}>
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            <FormattedMessage {...messages.filterHeading} />
          </DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={filter}
            onValueChange={(value) => onChange(value as LanguageStatusFilter)}
          >
            {LANGUAGE_STATUS_FILTERS.map((option) => (
              <DropdownMenuRadioItem
                key={option}
                value={option}
                closeOnSelect
                label={filterLabel(option, intl)}
                indicator="start"
              >
                <Box tagName="span" flexSize="grow">
                  {filterLabel(option, intl)}
                </Box>
                <Text tagName="span" size="xsmall" tone="subtle" numeric="tabular">
                  {intl.formatNumber(counts[option])}
                </Text>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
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
  /** Flashes the rows whose translation just started. */
  isJustStarted?: (locale: string) => boolean;
  /** When set, rows show checkboxes and the header turns into a selection bar. */
  selection?: {
    selected: ReadonlySet<string>;
    /** Words that translating the selected languages covers. */
    words: number;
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
  isJustStarted,
}: ProjectOverviewLanguagesProps) {
  const intl = useIntl();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<LanguageStatusFilter>("all");
  const table = useTableLayout("project-languages");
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
  const visible = useMemo(() => filterLanguageRows(rows, { query, filter }), [filter, query, rows]);
  const canExpand = Boolean(renderDetails) && !selection;
  const toggleOpen = (locale: string) =>
    setExpandedLocale((current) => (current === locale ? null : locale));
  const columns = useLanguageColumns({
    mode,
    openLocale: expandedLocale,
    onToggleOpen: canExpand ? toggleOpen : null,
    onAction,
  });
  const sortValue = columns.find(({ id }) => id === table.sort?.columnId)?.sortValue;
  const sorted =
    table.sort && sortValue
      ? sortRowsBy(visible, sortValue, table.sort.descending, intl.locale)
      : visible;
  // While people choose languages, all of them are on one page, so "Select all" means all.
  const paged = paginate(
    sorted,
    page,
    selection ? Math.max(sorted.length, 1) : PROJECT_OVERVIEW_LANGUAGES_PAGE_SIZE,
  );
  const isFiltered = filter !== "all" || query.trim() !== "";
  const showSearch = rows.length > PROJECT_OVERVIEW_LANGUAGE_SEARCH_THRESHOLD || query !== "";
  const showTools = !isLoading && !isError && rows.length > 0;
  const busy = isLoading || isRetrying;

  const selecting: SelectionProps | null = selection
    ? {
        selected: selection.selected,
        onSelect: (changed, checked) => {
          const next = new Set(selection.selected);
          for (const locale of changed) {
            if (checked) next.add(locale);
            else next.delete(locale);
          }
          selection.onSelectedChange(next);
        },
      }
    : null;
  const selectedCount = selection?.selected.size ?? 0;
  const resetPage = () => setPage(1);

  return (
    <Rows spacing="1.5u" tagName="section" aria-labelledby="project-overview-languages">
      <Row spacing="1.5u" spacingY="1u" alignY="center" wrap="wrap" constrainChildren={false}>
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
                  count: selection.words,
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

        <Row
          spacing="1u"
          pushToEnd
          alignY="center"
          wrap="wrap"
          constrainChildren={false}
          width="auto"
        >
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
                {/* oxlint-disable-next-line hyperlocalise/ai-button-cost -- It opens the dialog that shows the cost. */}
                <UnicornIcon data-icon="inline-start" />
                <FormattedMessage {...messages.translateSelected} />
              </Button>
            </>
          ) : showTools ? (
            <>
              {showSearch ? (
                <Box hideBelow="small">
                  <SearchField
                    size="sm"
                    width="small"
                    value={query}
                    onValueChange={(value) => {
                      setQuery(value);
                      resetPage();
                    }}
                    placeholder={intl.formatMessage(messages.searchPlaceholder)}
                    label={intl.formatMessage(messages.searchPlaceholder)}
                  />
                </Box>
              ) : null}
              <Row spacing="0" alignY="center" width="auto">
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
              </Row>
              <Box hideBelow="small">
                <TableColumnsMenu columns={columns} table={table} />
              </Box>
            </>
          ) : null}
        </Row>
      </Row>

      {isError && !isRetrying ? (
        <LoadError
          title={<FormattedMessage {...messages.loadErrorTitle} />}
          description={<FormattedMessage {...messages.loadErrorDescription} />}
          onRetry={onRetry}
        />
      ) : !busy && rows.length === 0 ? (
        <Text size="small" tone="subtle">
          <FormattedMessage {...messages.noLanguages} />
        </Text>
      ) : !busy && visible.length === 0 ? (
        <Empty role="status" size="compact" frame="outline">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <FunnelSimpleIcon />
            </EmptyMedia>
            <EmptyTitle>
              {query.trim() && filter !== "all" ? (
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
              )}
            </EmptyTitle>
            <EmptyDescription>
              {filter !== "all" && counts[filter] > 0 ? (
                <FormattedMessage
                  {...messages.noMatchesHint}
                  values={{ count: counts[filter], filter: filterLabel(filter, intl) }}
                />
              ) : (
                <FormattedMessage {...messages.noMatchesGeneric} />
              )}
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Row spacing="1u" wrap="wrap" align="center">
              {query.trim() ? (
                <Button type="button" size="sm" onClick={() => setQuery("")}>
                  <FormattedMessage {...messages.clearSearch} />
                </Button>
              ) : null}
              {filter !== "all" ? (
                <Button type="button" variant="outline" size="sm" onClick={() => setFilter("all")}>
                  <FormattedMessage {...messages.removeStatusFilter} />
                </Button>
              ) : null}
            </Row>
          </EmptyContent>
        </Empty>
      ) : (
        <>
          {/* Desktop table */}
          <Box hideBelow="small">
            <ListTable
              ariaLabel={intl.formatMessage(messages.title)}
              columns={columns}
              table={table}
              rows={paged.items}
              isLoading={busy}
              loadingRows={Math.min(
                Math.max(expectedLocaleCount, 1),
                PROJECT_OVERVIEW_LANGUAGES_PAGE_SIZE,
              )}
              getRowId={({ row }) => row.locale}
              isNewRow={({ row }) => isJustStarted?.(row.locale) ?? false}
              selection={
                selecting
                  ? {
                      selectedIds: selecting.selected,
                      onSelect: selecting.onSelect,
                      label: ({ label }) =>
                        intl.formatMessage(messages.selectLanguage, { language: label }),
                      allLabel: intl.formatMessage(messages.selectAll),
                    }
                  : undefined
              }
              details={
                canExpand
                  ? {
                      isOpen: ({ row }) => row.locale === expandedLocale,
                      render: (model) => renderDetails?.(model, () => setExpandedLocale(null)),
                    }
                  : undefined
              }
              onRowClick={canExpand ? ({ row }) => toggleOpen(row.locale) : undefined}
            />
          </Box>

          {/* Mobile list */}
          <Box hideAbove="small">
            {busy ? (
              <Rows spacing="1.5u">
                {Array.from({ length: Math.min(Math.max(expectedLocaleCount, 1), 4) }, (_, i) => (
                  <Skeleton key={i} height={10} width="full" />
                ))}
              </Rows>
            ) : (
              <Box>
                {paged.items.map((model) => (
                  <MobileLanguageRow
                    key={model.row.locale}
                    model={model}
                    mode={mode}
                    onOpen={onOpenLanguage}
                    selecting={selecting}
                  />
                ))}
              </Box>
            )}
          </Box>

          {!busy && paged.pageCount > 1 ? (
            <Box
              tagName="nav"
              display="flex"
              flexWrap="wrap"
              alignY="center"
              alignX="spaceBetween"
              spacing="1.5u"
              paddingTop="0.5u"
              textSize="small"
              aria-label={intl.formatMessage(messages.pagination)}
            >
              <Text tagName="span" tone="subtle" numeric="tabular" size="inherit">
                <FormattedMessage
                  {...messages.showingRange}
                  values={{ first: paged.first, last: paged.last, total: visible.length }}
                />
              </Text>
              <Row tagName="span" spacing="1u" alignY="center" width="auto">
                <Text tagName="span" weight="medium" numeric="tabular" size="inherit">
                  <FormattedMessage
                    {...messages.pageOf}
                    values={{ page: paged.page, count: paged.pageCount }}
                  />
                </Text>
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
              </Row>
            </Box>
          ) : null}
        </>
      )}
    </Rows>
  );
}
