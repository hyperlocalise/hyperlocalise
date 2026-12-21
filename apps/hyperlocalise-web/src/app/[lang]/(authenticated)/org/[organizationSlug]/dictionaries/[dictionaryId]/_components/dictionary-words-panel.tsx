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
import { CaretDownIcon, MagnifyingGlassIcon, XIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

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
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { TypographyP } from "@/components/ui/typography";
import type { DictionaryWord, DictionaryWordSort } from "@/lib/spellcheck-dictionary/client";
import { isSpellcheckPhrase } from "@/lib/spellcheck-dictionary/normalize-word";
import { cn } from "@/lib/primitives/cn";
import { identityInitials, identityTintClass } from "@/lib/primitives/identity-visuals";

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

function formatAdded(createdAt: string, now: number, intl: IntlShape): string {
  const date = new Date(createdAt);
  const elapsed = now - date.getTime();
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  if (date.getTime() >= today.getTime()) {
    const minutes = Math.round(elapsed / 60_000);
    if (minutes < 60) {
      return intl.formatRelativeTime(-Math.max(minutes, 0), "minute", { numeric: "auto" });
    }
    return intl.formatRelativeTime(-Math.round(minutes / 60), "hour", { numeric: "auto" });
  }
  if (date.getTime() >= today.getTime() - 86_400_000) {
    return intl.formatMessage(messages.yesterday);
  }
  return intl.formatDate(date, {
    month: "short",
    day: "numeric",
    ...(date.getFullYear() === today.getFullYear() ? {} : { year: "numeric" }),
  });
}

function DictionaryEntry({ word }: { word: string }) {
  if (!isSpellcheckPhrase(word)) return word;
  return (
    <>
      {word}
      <span className="font-normal text-muted-foreground">
        {" · "}
        <FormattedMessage {...messages.phrase} />
      </span>
    </>
  );
}

export function DictionaryWordsPanel({
  locale,
  words,
  total,
  localeTotal,
  loading,
  canEdit,
  query,
  sort,
  onQueryChange,
  onSortChange,
  onRemove,
  removing,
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
  canEdit: boolean;
  query: string;
  sort: DictionaryWordSort;
  onQueryChange: (query: string) => void;
  onSortChange: (sort: DictionaryWordSort) => void;
  onRemove: (word: DictionaryWord) => void;
  removing: boolean;
  /** Locales the selected words can move to. */
  moveLocales: readonly string[];
  onBulkDelete: (wordIds: string[]) => Promise<void>;
  onBulkMove: (wordIds: string[], locale: string) => Promise<void>;
  bulkPending: boolean;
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
    await action();
    setSelected(new Set());
  }

  if (loading) {
    return (
      <div className="overflow-hidden rounded-xl border border-border">
        <div className="border-b border-border bg-muted px-3.5 py-2.5">
          <Skeleton className="h-4 w-28" />
        </div>
        <div className="grid grid-cols-2 gap-px bg-border md:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 12 }, (_, index) => (
            <div key={index} className="flex min-h-11 items-center bg-background px-3">
              <Skeleton className="h-3.5 w-24" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (localeTotal === 0 && !searching) {
    return (
      <div className="grid gap-1 rounded-xl border border-border bg-muted px-4 py-7 text-center">
        <p className="text-sm font-semibold">
          <FormattedMessage {...messages.emptyWords} values={{ locale }} />
        </p>
        {canEdit ? (
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.emptyWordsHelp} />
          </TypographyP>
        ) : null}
      </div>
    );
  }

  const removeButton = (word: DictionaryWord) =>
    canEdit ? (
      <Button
        type="button"
        variant="quiet"
        size="icon-xs"
        aria-label={intl.formatMessage(messages.removeWord, { word: word.word })}
        disabled={removing}
        onClick={() => onRemove(word)}
        className="size-7 shrink-0"
      >
        <XIcon className="size-3" weight="bold" />
      </Button>
    ) : null;

  const footer =
    words.length > 0 && words.length < total ? (
      <div className="flex flex-wrap items-center justify-center gap-3 border-t border-border px-3 py-2.5 text-xs text-muted-foreground">
        {hasMore ? (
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
      </div>
    ) : null;

  if (!showTable) {
    return (
      <div className="overflow-hidden rounded-xl border border-border">
        <p className="border-b border-border bg-muted px-3.5 py-2 text-sm font-semibold">
          <FormattedMessage {...messages.localeWordCount} values={{ count: localeTotal, locale }} />
        </p>
        <ul className="grid grid-cols-2 gap-px bg-border md:grid-cols-3 xl:grid-cols-4">
          {words.map((word) => (
            <li
              key={word.id}
              className="flex min-h-11 min-w-0 items-center justify-between gap-1 bg-background px-3 text-sm font-medium text-foreground"
            >
              <span className="min-w-0 wrap-break-word">
                <DictionaryEntry word={word.word} />
              </span>
              {removeButton(word)}
            </li>
          ))}
        </ul>
        {footer}
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border">
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2.5">
        <div className="relative min-w-48 flex-1">
          <MagnifyingGlassIcon
            aria-hidden
            className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            value={query}
            aria-label={intl.formatMessage(messages.searchLabel)}
            placeholder={intl.formatMessage(messages.search, { count: localeTotal })}
            onChange={(event) => onQueryChange(event.target.value)}
            className="ps-8"
          />
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button type="button" variant="outline" />}>
            <span className="text-muted-foreground">
              <FormattedMessage {...messages.sortLabel} />
            </span>
            <span className="font-semibold">{intl.formatMessage(SORT_LABELS[sort])}</span>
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
        <span className="text-xs text-muted-foreground">
          {searching
            ? intl.formatMessage(messages.matchCount, { count: total })
            : intl.formatMessage(messages.localeWordCount, { count: localeTotal, locale })}
        </span>
      </div>

      {canEdit && selectedIds.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 border-b border-border bg-primary-muted px-3 py-1.5">
          <Checkbox
            checked={allShownSelected ? true : "indeterminate"}
            aria-label={intl.formatMessage(messages.selectAll)}
            onCheckedChange={(checked) =>
              setSelected(checked === true ? new Set(words.map((word) => word.id)) : new Set())
            }
          />
          <span className="flex-1 text-sm font-semibold text-primary">
            <FormattedMessage {...messages.selectedCount} values={{ count: selectedIds.length }} />
          </span>
          {moveLocales.length > 0 ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                disabled={bulkPending}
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
                    {target}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
          <Button
            type="button"
            size="sm"
            variant="destructive"
            disabled={bulkPending}
            onClick={() => void runBulk(() => onBulkDelete(selectedIds))}
          >
            <FormattedMessage {...messages.delete} />
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
            <FormattedMessage {...messages.clear} />
          </Button>
        </div>
      ) : null}

      {words.length === 0 ? (
        <p className="px-4 py-7 text-center text-sm text-muted-foreground">
          <FormattedMessage {...messages.noMatches} values={{ query: query.trim() }} />
        </p>
      ) : (
        <table className="w-full text-sm">
          <thead className="bg-muted text-start text-xs font-semibold text-muted-foreground">
            <tr className="border-b border-border">
              {canEdit ? (
                <th scope="col" className="w-10 px-3 py-2">
                  {selectedIds.length === 0 ? (
                    <Checkbox
                      checked={false}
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
              {canEdit ? <th scope="col" className="w-10" /> : null}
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
                        aria-label={intl.formatMessage(messages.selectWord, { word: word.word })}
                        onCheckedChange={(checked) => toggle(word.id, checked === true)}
                      />
                    </td>
                  ) : null}
                  <td className="px-3 py-2 font-medium wrap-break-word">
                    <DictionaryEntry word={word.word} />
                  </td>
                  <td className="hidden px-3 py-2 md:table-cell">
                    <span className="inline-flex items-center gap-2 text-muted-foreground">
                      <span
                        aria-hidden
                        className={cn(
                          "inline-flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold",
                          imported ? "bg-secondary text-foreground" : identityTintClass(by),
                        )}
                      >
                        {identityInitials(imported ? "IM" : by)}
                      </span>
                      {by}
                    </span>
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
    </div>
  );
}
