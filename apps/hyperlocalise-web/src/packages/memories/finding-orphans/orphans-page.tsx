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
import { DownloadSimpleIcon, TrashIcon } from "@phosphor-icons/react";
import { useMemo, type ReactElement, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { ChangedText } from "@/components/ui/changed-text";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { EmptyScene } from "@/components/ui/empty-scene";
import { GroupedTable, type GroupedTableColumn } from "@/components/ui/grouped-table";
import { Language } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { LoadError } from "@/components/ui/load-error";
import { NoValue } from "@/components/ui/no-value";
import { PageHeader } from "@/components/ui/page-header";
import { PageShell } from "@/components/ui/page-shell";
import { RelativeTime } from "@/components/ui/relative-time";
import { SelectionBar, SelectionBarAction } from "@/components/ui/selection-bar";
import type { SelectionResultState } from "@/components/ui/selection-result";
import { Skeleton } from "@/components/ui/skeleton";
import { TIME_COLUMN_SIZE } from "@/components/ui/table-column-layout";
import { TableColumnsMenu } from "@/components/ui/table-columns-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text, TypographyP } from "@/components/ui/typography";
import { useTableLayout } from "@/components/ui/use-table-layout";
import { ViewToolbarViews } from "@/components/ui/view-toolbar";
import { contentLang } from "@/lib/i18n/content-language";
import { MemoryLanguageFilter } from "@/packages/memories/describing-entries/memory-language-filter";
import { MessageText } from "@/packages/strings/showing-messages/message-text";

import { orphansPageMessages as messages } from "./orphans-page.messages";
import {
  countOrphans,
  ORPHAN_REASONS,
  type Orphan,
  type OrphanCount,
  type OrphanReason,
} from "./orphans";

const HINTS = {
  projectDeleted: messages.projectDeletedHint,
  textRemoved: messages.textRemovedHint,
  textChanged: messages.textChangedHint,
} satisfies Record<OrphanReason, unknown>;

const renderText = (text: string) => <MessageText text={text} />;

/** The new text and the translation get as much room as the text, because people compare the texts. */
const TEXT_COLUMN_SIZE = { width: "text", minRem: 10, maxRem: 60 } as const;

/** Up to three lines of a text, because people read it to decide. On hover all of it shows. */
function EntryText({
  text,
  locale,
  children = renderText(text),
}: {
  text: string;
  locale: string;
  /** The text with its changes marked. */
  children?: ReactNode;
}) {
  return (
    <Tooltip whenTruncated>
      <TooltipTrigger
        render={
          <Text
            tagName="span"
            size="inherit"
            display="block"
            breakBehavior="anywhere"
            lineClamp={3}
            dir="auto"
            lang={contentLang(locale)}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>
        <Text tagName="span" size="inherit" dir="auto" lang={contentLang(locale)}>
          {text}
        </Text>
      </TooltipContent>
    </Tooltip>
  );
}

function useOrphanColumns(reason: OrphanReason): GroupedTableColumn<Orphan>[] {
  const intl = useIntl();
  return useMemo(() => {
    const isChanged = reason === "textChanged";
    const columns: (GroupedTableColumn<Orphan> | null)[] = [
      {
        id: "text",
        label: intl.formatMessage(isChanged ? messages.oldTextColumn : messages.textColumn),
        primary: true,
        overflow: "wrap",
        cell: ({ entry, currentSourceText }) => (
          <EntryText text={entry.sourceText} locale={entry.sourceLocale}>
            {isChanged && currentSourceText !== null ? (
              <ChangedText
                before={entry.sourceText}
                after={currentSourceText}
                locale={entry.sourceLocale}
                show="before"
                renderText={renderText}
              />
            ) : undefined}
          </EntryText>
        ),
      },
      isChanged
        ? {
            id: "newText",
            label: intl.formatMessage(messages.newTextColumn),
            ...TEXT_COLUMN_SIZE,
            overflow: "wrap",
            cell: ({ entry, currentSourceText }) =>
              currentSourceText === null ? null : (
                <EntryText text={currentSourceText} locale={entry.sourceLocale}>
                  <ChangedText
                    before={entry.sourceText}
                    after={currentSourceText}
                    locale={entry.sourceLocale}
                    show="after"
                    renderText={renderText}
                  />
                </EntryText>
              ),
          }
        : null,
      {
        id: "translation",
        label: intl.formatMessage(messages.translationColumn),
        ...TEXT_COLUMN_SIZE,
        overflow: "wrap",
        cell: ({ entry }) => <EntryText text={entry.targetText} locale={entry.targetLocale} />,
      },
      // Nobody knows the name of a deleted project any more.
      reason === "projectDeleted"
        ? null
        : {
            id: "project",
            label: intl.formatMessage(messages.projectColumn),
            width: "compact",
            cell: ({ projectName }) => projectName,
          },
      {
        id: "language",
        label: intl.formatMessage(messages.languageColumn),
        width: "compact",
        cell: ({ entry }) => <Language locale={entry.targetLocale} />,
      },
      {
        id: "suggested",
        kind: "date",
        ...TIME_COLUMN_SIZE,
        label: intl.formatMessage(messages.suggestedColumn),
        cell: ({ lastSuggestedAt }) =>
          lastSuggestedAt ? (
            <RelativeTime value={lastSuggestedAt} />
          ) : (
            <NoValue label={intl.formatMessage(messages.neverSuggested)} />
          ),
      },
    ];
    return columns.filter((column) => column !== null);
  }, [intl, reason]);
}

type OrphansListProps = {
  counts: readonly OrphanCount[];
  reason: OrphanReason;
  onReasonChange: (reason: OrphanReason) => void;
  /** The target language of the entries, or null for all of them. */
  language: string | null;
  onLanguageChange: (locale: string | null) => void;
  /** Null while they load, and when they did not. */
  orphans: readonly Orphan[] | null;
  listError: Error | null;
  onRetryList: () => void;
  /** Gets the next entries. Leave it out when all are here. */
  onShowMore?: () => void;
  isLoadingMore: boolean;
  selectedIds: ReadonlySet<string>;
  onSelect: (ids: readonly string[], selected: boolean) => void;
  /** Every entry of this reason and language, also those that don't show yet. */
  isEverySelected: boolean;
  onSelectEvery: () => void;
  onClearSelection: () => void;
  /** Left out for people who can't export. */
  onExport?: () => void;
  /** Asks before it deletes the selected entries. */
  onDelete: () => void;
  /** Whether something is happening to the selected entries. */
  busy: boolean;
  failure: ReactNode;
  result: SelectionResultState;
};

function OrphansList({
  counts,
  reason,
  onReasonChange,
  language,
  onLanguageChange,
  orphans,
  listError,
  onRetryList,
  onShowMore,
  isLoadingMore,
  selectedIds,
  onSelect,
  isEverySelected,
  onSelectEvery,
  onClearSelection,
  onExport,
  onDelete,
  busy,
  failure,
  result,
}: OrphansListProps) {
  const intl = useIntl();
  const table = useTableLayout("memory-orphans");
  const columns = useOrphanColumns(reason);
  const total = countOrphans(counts, reason, language);
  const languages = counts
    .filter((count) => count.reason === reason)
    .map(({ targetLocale, entries: count }) => ({ targetLocale, count }));
  const title = intl.formatMessage(messages.title);
  return (
    <Rows spacing="2u">
      <Rows spacing="1u">
        <ListToolbar
          views={
            <ViewToolbarViews
              label={intl.formatMessage(messages.views)}
              views={ORPHAN_REASONS.filter((item) => countOrphans(counts, item) > 0).map(
                (item) => ({
                  id: item,
                  kind: "system",
                  label: intl.formatMessage(messages[item], { count: countOrphans(counts, item) }),
                }),
              )}
              selectedViewId={reason}
              onSelectView={(id) => {
                const next = ORPHAN_REASONS.find((item) => item === id);
                if (next) onReasonChange(next);
              }}
            />
          }
          controls={
            <>
              {language || languages.length > 1 ? (
                <MemoryLanguageFilter
                  languages={languages}
                  value={language}
                  onChange={onLanguageChange}
                />
              ) : null}
              <TableColumnsMenu columns={columns} table={table} />
            </>
          }
        />
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...HINTS[reason]} />
        </TypographyP>
      </Rows>
      <GroupedTable
        ariaLabel={title}
        columns={columns}
        table={table}
        things="entries"
        showGroupHeaders={false}
        getRowId={({ entry }) => entry.id}
        selection={{
          selectedIds,
          onSelect,
          label: ({ entry }) =>
            intl.formatMessage(messages.selectEntry, { text: entry.sourceText }),
          allLabel: intl.formatMessage(messages.selectAll),
          disabled: busy,
        }}
        groups={[
          {
            id: reason,
            title,
            count: Math.max(total, orphans?.length ?? 0),
            items: orphans ? [...orphans] : [],
            query: {
              isLoading: orphans === null && listError === null,
              isError: listError !== null,
              isSuccess: orphans !== null,
              error: listError,
              refetch: onRetryList,
            },
            emptyTitle: intl.formatMessage(messages.noneTitle),
            hasMore: onShowMore !== undefined,
            onLoadMore: onShowMore,
            isLoadingMore,
          },
        ]}
      />
      <SelectionBar
        count={isEverySelected ? total : selectedIds.size}
        total={total}
        allSelected={isEverySelected || selectedIds.size >= total}
        onSelectAll={onSelectEvery}
        onClear={onClearSelection}
        busy={busy}
        failure={failure}
        result={result}
      >
        {onExport ? (
          <SelectionBarAction icon={<DownloadSimpleIcon />} onClick={onExport}>
            <FormattedMessage {...messages.export} />
          </SelectionBarAction>
        ) : null}
        <SelectionBarAction icon={<TrashIcon />} destructive onClick={onDelete}>
          <FormattedMessage {...messages.delete} />
        </SelectionBarAction>
      </SelectionBar>
    </Rows>
  );
}

export type OrphansPageProps = Omit<OrphansListProps, "counts" | "reason"> & {
  /** Null while it loads. */
  memory: { name: string; canDelete: boolean } | null;
  /** Null while they load, and when they did not. */
  counts: readonly OrphanCount[] | null;
  /** Null when no entry has lost its text. */
  reason: OrphanReason | null;
  /** Why the memory or the counts did not load. */
  loadError?: string | null;
  isRetrying: boolean;
  onRetry: () => void;
  /** A link without content to the memory. */
  memoryLink: ReactElement;
};

/**
 * The entries of a memory whose source text no project has any more, by why it is gone. Nothing is
 * selected for people, because an old translation can still be the best match for a new text.
 */
export function OrphansPage({
  memory,
  counts,
  reason,
  loadError,
  isRetrying,
  onRetry,
  memoryLink,
  ...list
}: OrphansPageProps) {
  const intl = useIntl();
  let content;
  if (memory && !memory.canDelete) {
    content = (
      <Empty frame="outline">
        <EmptyHeader>
          <EmptyTitle>
            <FormattedMessage {...messages.readOnlyTitle} />
          </EmptyTitle>
          <EmptyDescription>
            <FormattedMessage {...messages.readOnlyDescription} />
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  } else if (loadError != null) {
    content = (
      <LoadError
        titleTagName="h2"
        title={<FormattedMessage {...messages.loadFailed} />}
        description={loadError}
        retrying={isRetrying}
        onRetry={onRetry}
      />
    );
  } else if (!memory || !counts) {
    content = (
      <Box role="status" aria-label={intl.formatMessage(messages.loading)}>
        <Skeleton height={240} width="full" />
      </Box>
    );
  } else if (reason === null) {
    content = (
      <Empty>
        <EmptyMedia>
          <EmptyScene scene="rest" />
        </EmptyMedia>
        <EmptyHeader>
          <EmptyTitle>
            <FormattedMessage {...messages.noneTitle} />
          </EmptyTitle>
          <EmptyDescription>
            <FormattedMessage {...messages.noneDescription} />
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button variant="outline" render={memoryLink}>
            <FormattedMessage {...messages.openMemory} />
          </Button>
        </EmptyContent>
      </Empty>
    );
  } else {
    content = <OrphansList counts={counts} reason={reason} {...list} />;
  }
  return (
    <PageShell layout="column" spacing="3u" data-testid="page-memory-orphans">
      <PageHeader
        titleVisibility="visible"
        title={<FormattedMessage {...messages.title} />}
        description={
          memory ? (
            <FormattedMessage {...messages.description} values={{ memory: memory.name }} />
          ) : undefined
        }
      />
      {content}
    </PageShell>
  );
}
