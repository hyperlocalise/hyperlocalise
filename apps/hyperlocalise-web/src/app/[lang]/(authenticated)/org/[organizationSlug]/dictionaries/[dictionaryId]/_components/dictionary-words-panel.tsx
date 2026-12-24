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
import { useState } from "react";
import { CaretDownIcon, XIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { Rows } from "@/components/ui/layout/rows";
import { OperationProgress } from "@/components/ui/operation-progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, TypographyP } from "@/components/ui/typography";
import { Language } from "@/components/ui/language";
import { SearchField } from "@/components/ui/search-field";
import type { DictionaryWord, DictionaryWordSort } from "@/lib/spellcheck-dictionary/client";
import { cn } from "@/lib/primitives/cn";
import { identityInitials, identityTintClass } from "@/lib/primitives/identity-visuals";

import { DictionaryWordPopover, formatAdded } from "./dictionary-word-popover";
import { dictionaryWordsPanelMessages as messages } from "./dictionary-words-panel.messages";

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
  sharedVariants,
  onMatchCaseChange,
  matchCasePending,
  moveLocales,
  onBulkDelete,
  onBulkMove,
  bulkPending,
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
  const allShownSelected = words.length > 0 && selectedIds.length === words.length;

  function toggle(id: string, checked: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  async function runBulk(action: () => Promise<void>) {
    try {
      await action();
    } catch {
      // The toast has said why. The words stay selected to try again.
      return;
    }
    setSelected(new Set());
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

  if (localeTotal === 0 && !searching) {
    return (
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

  const removeButton = (word: DictionaryWord) =>
    canEdit ? (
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
    ) : null;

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
          {words.map((word) => (
            <li
              key={word.id}
              className="flex min-h-11 min-w-0 items-center justify-between gap-1 bg-background px-3 text-sm font-medium text-foreground"
            >
              <Text tagName="span" minWidth="0" breakBehavior="word" size="inherit">
                {entry(word)}
              </Text>
              {removeButton(word)}
            </li>
          ))}
        </ul>
        {footer}
        {errorFooter}
      </Box>
    );
  }

  return (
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

      {canEdit && selectedIds.length > 0 ? (
        <Box
          display="flex"
          flexWrap="wrap"
          alignY="center"
          spacing="1u"
          border="bottom"
          background="primary"
          paddingX="1.5u"
          paddingY="0.5u"
        >
          <Checkbox
            checked={allShownSelected ? true : "indeterminate"}
            disabled={bulkPending !== null}
            aria-label={intl.formatMessage(messages.selectAll)}
            onCheckedChange={(checked) =>
              setSelected(checked === true ? new Set(words.map((word) => word.id)) : new Set())
            }
          />
          <Text tagName="span" flexSize="grow" size="small" weight="semibold" tone="info">
            <FormattedMessage {...messages.selectedCount} values={{ count: selectedIds.length }} />
          </Text>
          {bulkPending ? (
            <OperationProgress
              layout="inline"
              label={
                <FormattedMessage
                  {...(bulkPending.action === "delete"
                    ? messages.deletingWords
                    : messages.movingWords)}
                  values={{ count: bulkPending.count }}
                />
              }
            />
          ) : null}
          {moveLocales.length > 0 ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                disabled={bulkPending !== null}
                render={<Button type="button" size="sm" variant="outline" />}
              >
                <FormattedMessage {...messages.moveToLocale} />
                <CaretDownIcon data-icon="inline-end" />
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
          <Button
            type="button"
            size="sm"
            variant="destructive"
            disabled={bulkPending !== null}
            onClick={() => void runBulk(() => onBulkDelete(selectedIds))}
          >
            <FormattedMessage {...messages.delete} />
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={bulkPending !== null}
            onClick={() => setSelected(new Set())}
          >
            <FormattedMessage {...messages.clear} />
          </Button>
        </Box>
      ) : null}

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
      ) : words.length === 0 ? (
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
                  {selectedIds.length === 0 ? (
                    <Checkbox
                      checked={false}
                      disabled={bulkPending !== null}
                      aria-label={intl.formatMessage(messages.selectAll)}
                      onCheckedChange={(checked) =>
                        checked === true && setSelected(new Set(words.map((word) => word.id)))
                      }
                    />
                  ) : null}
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
            {words.map((word) => {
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
                    isSelected && "bg-primary-muted/60",
                  )}
                >
                  {canEdit ? (
                    <td className="px-3 py-2">
                      <Checkbox
                        checked={isSelected}
                        disabled={bulkPending !== null}
                        aria-label={intl.formatMessage(messages.selectWord, { word: word.word })}
                        onCheckedChange={(checked) => toggle(word.id, checked === true)}
                      />
                    </td>
                  ) : null}
                  <td className="px-3 py-2 font-medium wrap-break-word">{entry(word)}</td>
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
                    {formatAdded(word.createdAt, now, intl)}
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
  );
}
