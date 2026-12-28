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
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { Column } from "@/components/ui/layout/column";
import { useState, type ReactNode } from "react";
import { CaretDownIcon, TranslateIcon, TrashIcon, XIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { SelectionBar, SelectionBarAction } from "@/components/ui/selection-bar";
import type { SelectionResultState } from "@/components/ui/selection-result";
import { useRangeSelection } from "@/hooks/use-range-selection";
import type { RemovedRowState } from "@/hooks/use-removed-row";
import type { DoneMarkState } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Box } from "@/components/ui/layout/box";
import { LoadError } from "@/components/ui/load-error";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, TypographyP } from "@/components/ui/typography";
import { Language } from "@/components/ui/language";
import { SearchField } from "@/components/ui/search-field";
import type { DictionaryWord, DictionaryWordSort } from "./dictionary-word";
import { cn } from "@/lib/primitives/cn";
import { identityInitials, identityTintClass } from "@/lib/primitives/identity-visuals";

import { DictionaryWordPopover } from "./inspecting-words/dictionary-word-popover";
import { dictionaryWordsPanelMessages as messages } from "./dictionary-words-panel.messages";
import { RelativeTime } from "@/components/ui/relative-time";

export type { DictionaryWordSort };

/** Locales with more words than this get the table with search, sort and bulk actions. */
export const DICTIONARY_WORD_TABLE_THRESHOLD = 24;

const SORT_LABELS = {
  newest: messages.sortNewest,
  oldest: messages.sortOldest,
  az: messages.sortAz,
  za: messages.sortZa,
} as const;

export function DictionaryWordsPanel({
  locale,
  words,
  total,
  localeTotal,
  loading,
  loadError,
  canEdit,
  query,
  sort,
  onQueryChange,
  onSortChange,
  onRemove,
  removing,
  removed,
  onRestore,
  restoring,
  done,
  sharedVariants,
  onMatchCaseChange,
  matchCasePending,
  moveLocales,
  onBulkDelete,
  onBulkMove,
  bulkPending,
  bulkFailure,
  bulkResult,
  hasMore,
  loadingMore,
  pageSize,
  onLoadMore,
}: {
  locale: string;
  words: readonly DictionaryWord[];
  /** Words matching the current search. */
  total: number;
  /** All words in the locale, ignoring the search. */
  localeTotal: number;
  loading: boolean;
  /** The last request for words failed. Words that did load stay on show. */
  loadError: {
    /** Only a later page failed. */
    more: boolean;
    retrying: boolean;
    onRetry: () => void;
  } | null;
  canEdit: boolean;
  query: string;
  sort: DictionaryWordSort;
  onQueryChange: (query: string) => void;
  onSortChange: (sort: DictionaryWordSort) => void;
  onRemove: (word: DictionaryWord) => void;
  removing: boolean;
  /** Keeps the removed word in its place, with Undo, until the list shows something else. */
  removed: RemovedRowState<DictionaryWord>;
  onRestore: (word: DictionaryWord) => void;
  restoring: boolean;
  /** Marks words that were just added or put back, by their text. */
  done: DoneMarkState;
  /** Variants that use this locale's words; null when it shares none. */
  sharedVariants: readonly string[] | null;
  onMatchCaseChange: (word: DictionaryWord, matchCase: boolean) => void;
  matchCasePending: boolean;
  /** Locales the selected words can move to. */
  moveLocales: readonly string[];
  onBulkDelete: (wordIds: string[]) => Promise<void>;
  onBulkMove: (wordIds: string[], locale: string) => Promise<void>;
  /** The bulk action that is running, with how many words it covers. */
  bulkPending: { action: "delete" | "move"; count: number } | null;
  /** The `notice` of `useFailureNotice`, shown in the bar for selected words. */
  bulkFailure?: ReactNode;
  /** What the last bulk action did, shown in the same bar. */
  bulkResult?: SelectionResultState;
  hasMore: boolean;
  loadingMore: boolean;
  pageSize: number;
  onLoadMore: () => void;
}) {
  const intl = useIntl();
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [now] = useState(() => Date.now());
  const searching = query.trim().length > 0;
  const showTable = localeTotal > DICTIONARY_WORD_TABLE_THRESHOLD || searching;
  const selectedIds = words.filter((word) => selected.has(word.id)).map((word) => word.id);
  // With the word that was just removed, which can't be selected.
  const rows = removed.rows;
  const allShownSelected = words.length > 0 && selectedIds.length === words.length;

  const select = useRangeSelection({
    ids: words.map((word) => word.id),
    selectedCount: selectedIds.length,
    onSelect: (ids, checked) =>
      setSelected((current) => {
        const next = new Set(current);
        for (const id of ids) {
          if (checked) next.add(id);
          else next.delete(id);
        }
        return next;
      }),
  });
  const selectAll = () => setSelected(new Set(words.map((word) => word.id)));
  const clearSelection = () => setSelected(new Set());

  async function runBulk(action: () => Promise<void>) {
    try {
      await action();
    } catch {
      // The bar says why. The words stay selected to try again.
      return;
    }
    clearSelection();
  }

  const errorRow = (frame: "none" | "outline") =>
    loadError ? (
      <LoadError
        size="compact"
        frame={frame}
        title={
          <FormattedMessage
            {...(loadError.more ? messages.loadMoreFailed : messages.loadFailed)}
            values={{ locale: <Language locale={locale} show="code" /> }}
          />
        }
        retrying={loadError.retrying}
        onRetry={loadError.onRetry}
      />
    ) : null;

  // A long list keeps its search and sort while it loads, so typing is not interrupted.
  if (loading && !showTable) {
    return (
      <Box overflow="hidden" borderRadius="panel" border="standard">
        <Box border="bottom" background="muted" paddingX="1.5u" paddingY="1u">
          <Skeleton height={4} width={28} />
        </Box>
        <div className="grid grid-cols-2 gap-px bg-border md:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 12 }, (_, index) => (
            <div key={index} className="flex min-h-11 items-center bg-background px-3">
              <Skeleton height={3.5} width={24} />
            </div>
          ))}
        </div>
      </Box>
    );
  }

  if (loadError && words.length === 0 && !showTable) {
    return errorRow("outline");
  }

  const bar = canEdit ? (
    <SelectionBar
      count={selectedIds.length}
      total={words.length}
      scope={hasMore ? "loaded" : "list"}
      onSelectAll={selectAll}
      onClear={clearSelection}
      failure={bulkFailure}
      result={bulkResult}
      progress={
        bulkPending
          ? {
              label: (
                <FormattedMessage
                  {...(bulkPending.action === "delete"
                    ? messages.deletingWords
                    : messages.movingWords)}
                  values={{ count: bulkPending.count }}
                />
              ),
            }
          : null
      }
    >
      {moveLocales.length > 0 ? (
        <DropdownMenu>
          <DropdownMenuTrigger render={<SelectionBarAction icon={<TranslateIcon />} opensMenu />}>
            <FormattedMessage {...messages.moveToLocale} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {moveLocales.map((target) => (
              <DropdownMenuItem
                key={target}
                onClick={() => void runBulk(() => onBulkMove(selectedIds, target))}
              >
                <Language locale={target} />
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
      <SelectionBarAction
        icon={<TrashIcon />}
        destructive
        onClick={() => void runBulk(() => onBulkDelete(selectedIds))}
      >
        <FormattedMessage {...messages.delete} />
      </SelectionBarAction>
    </SelectionBar>
  ) : null;

  if (localeTotal === 0 && !searching && rows.length === 0) {
    return (
      <Rows spacing="1.5u">
        <Box
          display="grid"
          spacing="0.5u"
          borderRadius="panel"
          border="standard"
          background="muted"
          paddingX="2u"
          paddingY="3u"
          textAlign="center"
        >
          <Text size="small" weight="semibold">
            <FormattedMessage
              {...messages.emptyWords}
              values={{ locale: <Language locale={locale} show="code" /> }}
            />
          </Text>
          {canEdit ? (
            <TypographyP size="small" tone="subtle">
              <FormattedMessage {...messages.emptyWordsHelp} />
            </TypographyP>
          ) : null}
        </Box>
        {bar}
      </Rows>
    );
  }

  const entry = (word: DictionaryWord) => (
    <DictionaryWordPopover
      word={word}
      now={now}
      canEdit={canEdit}
      pending={matchCasePending}
      sharedVariants={sharedVariants}
      onMatchCaseChange={onMatchCaseChange}
    />
  );

  const isRemoved = (word: DictionaryWord) => removed.markAt(word.id) !== null;
  const markAt = (word: DictionaryWord) => removed.markAt(word.id) ?? done.markAt(word.word);

  const removeButton = (word: DictionaryWord) =>
    !canEdit ? null : isRemoved(word) ? (
      <Button
        type="button"
        variant="link"
        size="sm"
        height="content"
        pending={restoring}
        aria-label={intl.formatMessage(messages.restoreWord, { word: word.word })}
        onClick={() => onRestore(word)}
      >
        <FormattedMessage {...doneMarkMessages.undo} />
      </Button>
    ) : (
      <Button
        type="button"
        variant="quiet"
        size="icon-compact"
        aria-label={intl.formatMessage(messages.removeWord, { word: word.word })}
        disabled={removing}
        onClick={() => onRemove(word)}
      >
        <XIcon className="size-3" weight="bold" />
      </Button>
    );

  const footer =
    words.length > 0 && words.length < total ? (
      <Box
        display="flex"
        flexWrap="wrap"
        alignY="center"
        alignX="center"
        spacing="1.5u"
        border="top"
        paddingX="1.5u"
        paddingY="1u"
        textSize="xsmall"
        textTone="subtle"
      >
        {hasMore && !loadError?.more ? (
          <Button
            type="button"
            variant="link"
            size="sm"
            disabled={loadingMore}
            onClick={onLoadMore}
          >
            <FormattedMessage
              {...messages.showMore}
              values={{ count: intl.formatNumber(Math.min(pageSize, total - words.length)) }}
            />
          </Button>
        ) : null}
        <FormattedMessage
          {...messages.showing}
          values={{ shown: intl.formatNumber(words.length), total: intl.formatNumber(total) }}
        />
      </Box>
    ) : null;

  const errorFooter =
    loadError && words.length > 0 ? (
      <Box border="top" paddingX="1.5u">
        {errorRow("none")}
      </Box>
    ) : null;

  if (!showTable) {
    return (
      <Rows spacing="1.5u">
        <Box overflow="hidden" borderRadius="panel" border="standard">
          <Box
            tagName="p"
            border="bottom"
            background="muted"
            paddingX="1.5u"
            paddingY="1u"
            textSize="small"
            textWeight="semibold"
          >
            <FormattedMessage
              {...messages.localeWordCount}
              values={{ count: localeTotal, locale: <Language locale={locale} show="code" /> }}
            />
          </Box>
          <ul className="grid grid-cols-2 gap-px bg-border md:grid-cols-3 xl:grid-cols-4">
            {rows.map((word) => (
              <li
                key={word.id}
                className="flex min-h-11 min-w-0 items-center justify-between gap-1 bg-background px-3 py-1 text-sm font-medium text-foreground"
              >
                {/* The mark goes under a long word, so the word stays whole on a phone. */}
                <Row
                  spacing="1u"
                  alignY="center"
                  wrap="wrap"
                  constrainChildren={false}
                  width="auto"
                >
                  <Text tagName="span" minWidth="0" breakBehavior="word" size="inherit">
                    {entry(word)}
                  </Text>
                  {markAt(word)}
                </Row>
                {removeButton(word)}
              </li>
            ))}
          </ul>
          {footer}
          {errorFooter}
        </Box>
        {bar}
      </Rows>
    );
  }

  return (
    <Rows spacing="1.5u">
      <Box overflow="hidden" borderRadius="panel" border="standard">
        <Box
          display="flex"
          flexWrap="wrap"
          alignY="center"
          spacing="1u"
          border="bottom"
          paddingX="1.5u"
          paddingY="1u"
        >
          <Column minWidth="12rem" alignY="center">
            <SearchField
              pageSearch
              value={query}
              onValueChange={onQueryChange}
              label={intl.formatMessage(messages.searchLabel)}
              placeholder={intl.formatMessage(messages.search, { count: localeTotal })}
            />
          </Column>
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button type="button" variant="outline" />}>
              <Text tagName="span" tone="subtle" size="inherit">
                <FormattedMessage {...messages.sortLabel} />
              </Text>
              <Text tagName="span" weight="semibold" size="inherit">
                {intl.formatMessage(SORT_LABELS[sort])}
              </Text>
              <CaretDownIcon data-icon="inline-end" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuRadioGroup
                value={sort}
                onValueChange={(value) => onSortChange(value as DictionaryWordSort)}
              >
                {(Object.keys(SORT_LABELS) as DictionaryWordSort[]).map((option) => (
                  <DropdownMenuRadioItem key={option} value={option}>
                    {intl.formatMessage(SORT_LABELS[option])}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          <Text tagName="span" size="xsmall" tone="subtle">
            {searching
              ? loading || (loadError && words.length === 0)
                ? null
                : intl.formatMessage(messages.matchCount, { count: total })
              : intl.formatMessage(messages.localeWordCount, { count: localeTotal, locale })}
          </Text>
        </Box>

        {loading ? (
          <Rows spacing="0" dividers>
            {Array.from({ length: 6 }, (_, index) => (
              <Box key={index} paddingX="1.5u" paddingY="1.5u">
                <Skeleton height={3.5} width={32} />
              </Box>
            ))}
          </Rows>
        ) : loadError && words.length === 0 ? (
          <Box paddingX="1.5u" paddingY="1u">
            {errorRow("none")}
          </Box>
        ) : rows.length === 0 ? (
          <Box
            tagName="p"
            paddingX="2u"
            paddingY="3u"
            textAlign="center"
            textSize="small"
            textTone="subtle"
          >
            <FormattedMessage {...messages.noMatches} values={{ query: query.trim() }} />
          </Box>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-muted text-start text-xs font-semibold text-muted-foreground">
              <tr className="border-b border-border">
                {canEdit ? (
                  <th scope="col" className="w-10 px-3 py-2">
                    <Checkbox
                      checked={allShownSelected || (selectedIds.length > 0 && "indeterminate")}
                      disabled={bulkPending !== null}
                      aria-label={intl.formatMessage(messages.selectAll)}
                      onCheckedChange={allShownSelected ? clearSelection : selectAll}
                    />
                  </th>
                ) : null}
                <th scope="col" className="px-3 py-2 text-start font-semibold">
                  <FormattedMessage {...messages.wordColumn} />
                </th>
                <th scope="col" className="hidden px-3 py-2 text-start font-semibold md:table-cell">
                  <FormattedMessage {...messages.addedByColumn} />
                </th>
                <th scope="col" className="hidden px-3 py-2 text-start font-semibold sm:table-cell">
                  <FormattedMessage {...messages.addedColumn} />
                </th>
                {canEdit ? (
                  <th scope="col" className="w-10">
                    <VisuallyHidden>
                      <FormattedMessage {...messages.actionsColumn} />
                    </VisuallyHidden>
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {rows.map((word) => {
                const isSelected = selected.has(word.id);
                const imported = word.source === "import";
                const by = imported
                  ? intl.formatMessage(messages.importedFile)
                  : (word.createdBy?.name ?? intl.formatMessage(messages.unknownMember));
                return (
                  <tr
                    key={word.id}
                    className={cn(
                      "border-b border-border last:border-b-0",
                      isSelected && "bg-primary-muted/40",
                    )}
                  >
                    {canEdit ? (
                      <td className="px-3 py-2">
                        <Checkbox
                          checked={isSelected}
                          disabled={bulkPending !== null || isRemoved(word)}
                          aria-label={intl.formatMessage(messages.selectWord, { word: word.word })}
                          onCheckedChange={(checked, { shiftKey }) =>
                            select(word.id, checked === true, shiftKey)
                          }
                        />
                      </td>
                    ) : null}
                    <td className="px-3 py-2 font-medium wrap-break-word">
                      <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
                        {entry(word)}
                        {markAt(word)}
                      </Row>
                    </td>
                    <td className="hidden px-3 py-2 md:table-cell">
                      <Box
                        tagName="span"
                        display="inline-flex"
                        alignY="center"
                        spacing="1u"
                        textTone="subtle"
                      >
                        <span
                          aria-hidden
                          className={cn(
                            "inline-flex size-5 shrink-0 items-center justify-center rounded-full text-2xs font-semibold",
                            imported ? "bg-secondary text-foreground" : identityTintClass(by),
                          )}
                        >
                          {identityInitials(imported ? "IM" : by)}
                        </span>
                        {by}
                      </Box>
                    </td>
                    <td className="hidden px-3 py-2 text-muted-foreground sm:table-cell">
                      <RelativeTime value={word.createdAt} now={now} />
                    </td>
                    {canEdit ? <td className="px-2 py-1 text-end">{removeButton(word)}</td> : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}

        {footer}
        {errorFooter}
      </Box>
      {bar}
    </Rows>
  );
}
