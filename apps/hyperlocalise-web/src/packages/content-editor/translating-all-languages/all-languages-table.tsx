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
import { LoadingRows } from "@/components/ui/loading-shapes";
import { contentLang } from "@/lib/i18n/content-language";
import { useNearEndPagination } from "@/packages/content-editor/browsing-strings/near-end-pagination";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { reaction } from "mobx";
import { observer } from "mobx-react-lite";
import { defaultRangeExtractor, useVirtualizer } from "@tanstack/react-virtual";
import { useIntl } from "react-intl";
import { ListIcon, RowsIcon } from "@phosphor-icons/react";

import { Button } from "@/components/ui/button";
import { LocaleColumnHeader } from "./reading-the-table/locale-column-header";
import { MultilingualHelpPopover } from "./reading-the-table/table-help";
import { withOtherLocalePluralForms } from "./plural-forms-of-locale";
import type { ContentEditorMultilingualCellNeeds } from "./translation-cell";
import type { ContentEditorMultilingualPluralCellNeeds } from "./plural-cell";
import type {
  ContentEditorAllLanguagesConfig,
  ContentEditorMultilingualOpenCell,
} from "./all-languages";
import { ButtonGroup } from "@/components/ui/button-group";
import { useDirection } from "@/components/ui/direction";
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuCheckboxItem,
  createDropdownMenuController,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/primitives/cn";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";
import { useContentEditorLiveLocales } from "@/packages/content-editor/working-together/live-editing";
import { ContentEditorPresenceMarker } from "@/packages/content-editor/working-together/presence-marker";
import { HiddenCharacterMarks } from "@/packages/strings/showing-messages/hidden-character-marks";
import { MessageText } from "@/packages/strings/showing-messages/message-text";
import {
  ContentEditorSegmentCheckbox,
  type ContentEditorSegmentCheckHandler,
} from "@/packages/content-editor/changing-strings/string-checkbox";
import {
  ContentEditorRowContextMenu,
  ContentEditorRowMenuArea,
  useContentEditorRowMenuSelection,
} from "@/packages/content-editor/editing-side-by-side/row-context-menu";
import { multilingualMessages as messages } from "./all-languages.messages";
import { type CellHighlight } from "./showing-cells/cell-status";
import { ContentEditorKeyPluralSourceForms } from "@/packages/content-editor/translating-plurals/key-plural-forms";
import {
  groupSideBySidePluralForms,
  sideBySideListItemSegmentIds,
  type SideBySideListItem,
} from "@/packages/content-editor/translating-plurals/plural-rows";

import { MultilingualDrafts } from "@/packages/content-editor/keeping-drafts/drafts-store";
import { ContentEditorOccurrenceBadge } from "@/packages/strings/describing-strings/occurrence-badge";
import { contentEditorRepeatCount } from "@/packages/strings/describing-strings/repeat-count";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Language } from "@/components/ui/language";

const KEY_WIDTH = 224;
const LANGUAGE_WIDTH = 320;
const HEADER_HEIGHT = 44;
const ROW_OVERSCAN = 3;
// A source longer than this likely wraps once translated, so its row gets two lines.
const TALL_SOURCE_LENGTH = 26;
const ROW_HEIGHTS = {
  comfortable: { short: 48, tall: 68 },
  compact: { short: 36, tall: 52 },
} as const;
const TWO_LINE_MIN_HEIGHT = 48;
const PLURAL_LINE_HEIGHT = 22;
/** One line of a source or a translation at 100%. */
const TEXT_LINE_HEIGHT = 20;
const KEY_COLUMN_SHADOW_CLASS_NAME =
  "shadow-[6px_0_8px_-6px_rgb(0_0_0/0.15)] rtl:shadow-[-6px_0_8px_-6px_rgb(0_0_0/0.15)]";
const DENSITY_STORAGE_KEY = "hl:content-editor:multilingual-density";

type RowDensity = keyof typeof ROW_HEIGHTS;
const CELL_HIGHLIGHTS = [
  { value: "all", message: messages.highlightAll },
  { value: "missing", message: messages.highlightMissing },
  { value: "needs_review", message: messages.highlightNeedsReview },
  { value: "variants", message: messages.highlightVariants },
] as const satisfies readonly { value: CellHighlight; message: unknown }[];

/** The strings an open row edits, with the plural forms only other languages use. */
function activeRowSegmentIds(item: SideBySideListItem) {
  return item.pluralForms
    ? withOtherLocalePluralForms(item.pluralForms).map((form) => form.id)
    : sideBySideListItemSegmentIds(item);
}

/** What larger text (`textSize` in percent) adds to this many lines. */
function extraTextHeight(lines: number, textSize: number) {
  return (TEXT_LINE_HEIGHT * lines * (textSize - 100)) / 100;
}

/** A row for a plural's forms: a line each, plus the cell's padding. */
function pluralRowHeight(forms: number, density: RowDensity, textSize: number) {
  return (
    forms * PLURAL_LINE_HEIGHT +
    ROW_HEIGHTS[density].short -
    PLURAL_LINE_HEIGHT +
    8 +
    extraTextHeight(forms, textSize)
  );
}

function rowHeight(sourceText: string, density: RowDensity, textSize: number) {
  const tall = sourceText.length > TALL_SOURCE_LENGTH || sourceText.includes("\n");
  const height = ROW_HEIGHTS[density][tall ? "tall" : "short"];
  return height + extraTextHeight(height >= TWO_LINE_MIN_HEIGHT ? 2 : 1, textSize);
}

function readStoredDensity(): RowDensity | null {
  try {
    const value = window.localStorage.getItem(DENSITY_STORAGE_KEY);
    return value === "compact" || value === "comfortable" ? value : null;
  } catch {
    return null;
  }
}

function storeDensity(density: RowDensity) {
  try {
    window.localStorage.setItem(DENSITY_STORAGE_KEY, density);
  } catch {
    // Density is a per-viewer convenience; losing it is fine.
  }
}

export const ContentEditorMultilingualTable = observer(function ContentEditorMultilingualTable({
  config,
  segments,
  selectedSegmentId,
  isLoading = false,
  empty,
  hasMore = false,
  isLoadingMore = false,
  onLoadMore,
  drafts: providedDrafts,
  onOpenTranslation,
  checkedSegmentIds,
  showSelection = false,
  textSize = 100,
  onToggleSegmentChecked,
  onSelectCell,
  onAddToIssueSheet,
  onOpenInLanguage,
  notice,
  renderCell,
  renderPluralCell,
}: {
  config: ContentEditorAllLanguagesConfig;
  segments: ContentEditorSegment[];
  selectedSegmentId: string;
  isLoading?: boolean;
  /** Stands in for the strings when there are none, or when a search or filters hide them. */
  empty?: ReactNode;
  hasMore?: boolean;
  isLoadingMore?: boolean;
  onLoadMore?: () => void;
  drafts?: MultilingualDrafts;
  onOpenTranslation?: (segment: ContentEditorSegment, locale: string) => void;
  /** Ticks whole strings (every language) for the toolbar's bulk actions in Select mode. */
  checkedSegmentIds?: ReadonlySet<string>;
  showSelection?: boolean;
  /** Size of sources and translations, in percent (the workspace root applies it). */
  textSize?: number;
  onToggleSegmentChecked?: ContentEditorSegmentCheckHandler;
  /** A translation cell opened for editing: its string, its column's language and the cell. */
  onSelectCell?: (
    segment: ContentEditorSegment,
    locale: string,
    cell: ContentEditorMultilingualOpenCell,
  ) => void;
  /** Asks about a string, from the menu of its row. */
  onAddToIssueSheet?: (segmentId: string) => void;
  /** Leaves this table for the string in one language, from the menu of its row. */
  onOpenInLanguage?: (segment: ContentEditorSegment, locale: string) => void;
  /** Shown above the table, such as that new strings came in. */
  notice?: ReactNode;
  /** One string in one language, which the app loads. See `ContentEditorMultilingualCell`. */
  renderCell: (cell: ContentEditorMultilingualCellNeeds) => ReactNode;
  /** A plural in one language. See `ContentEditorMultilingualKeyPluralCell`. */
  renderPluralCell: (cell: ContentEditorMultilingualPluralCellNeeds) => ReactNode;
}) {
  const intl = useIntl();
  const keyIdPrefix = useId();
  const direction = useDirection();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [localDrafts] = useState(() => new MultilingualDrafts());
  const drafts = providedDrafts ?? localDrafts;
  const menuSelection = useContentEditorRowMenuSelection();
  const [rowMenu] = useState(() => createDropdownMenuController<string>());
  /** The language under the pointer when the menu opened. Null on the key and the source. */
  const [menuLocale, setMenuLocale] = useState<string | null>(null);
  const [activeCell, setActiveCell] = useState<{ id: string; locale: string } | null>(null);
  // Forms of an Android <plurals> (a key per form) share one row, as in Side by side (HL-1410).
  const items = useMemo(() => groupSideBySidePluralForms(segments), [segments]);
  const activeRow = items.findIndex((item) => item.segment.id === activeCell?.id);
  useEffect(
    () =>
      reaction(
        () => [...drafts.cells.values()].map((cell) => [cell.dirty, cell.error]),
        () =>
          drafts.releaseInactive(
            activeRow >= 0 ? activeRowSegmentIds(items[activeRow]!) : undefined,
            activeCell?.locale,
          ),
        { fireImmediately: true },
      ),
    [drafts, activeCell?.locale, activeRow, items],
  );
  const [hiddenLocales, setHiddenLocales] = useState<ReadonlySet<string>>(() => new Set());
  const locales = useMemo(() => [...new Set(config.targetLocales)], [config.targetLocales]);
  const visibleLocales = useMemo(
    () => locales.filter((locale) => !hiddenLocales.has(locale)),
    [locales, hiddenLocales],
  );
  // Column zero is always the source; target columns are independently virtualized.
  const columns = useMemo(
    () => [config.sourceLocale, ...visibleLocales],
    [config.sourceLocale, visibleLocales],
  );
  // The virtualizer invalidates measurements when these callbacks change.
  const getRowKey = useCallback((index: number) => items[index]!.segment.id, [items]);
  const [density, setDensity] = useState<RowDensity>("comfortable");
  useEffect(() => {
    const stored = readStoredDensity();
    if (stored) setDensity(stored);
  }, []);
  const changeDensity = (next: RowDensity) => {
    setDensity(next);
    storeDensity(next);
  };
  const [highlight, setHighlight] = useState<CellHighlight>("all");
  const [hoveredColumn, setHoveredColumn] = useState<string | null>(null);
  const [isScrolledX, setIsScrolledX] = useState(false);
  const estimateRowSize = useCallback(
    (index: number) => {
      const item = items[index]!;
      return item.pluralForms
        ? pluralRowHeight(withOtherLocalePluralForms(item.pluralForms).length, density, textSize)
        : rowHeight(item.segment.sourceText, density, textSize);
    },
    [items, density, textSize],
  );
  const getColumnKey = useCallback(
    (index: number) => (index === 0 ? "source" : columns[index]),
    [columns],
  );
  const rowVirtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: estimateRowSize,
    getItemKey: getRowKey,
    overscan: ROW_OVERSCAN,
    rangeExtractor: (range) =>
      [...new Set([...defaultRangeExtractor(range), ...(activeRow >= 0 ? [activeRow] : [])])].sort(
        (a, b) => a - b,
      ),
    paddingStart: HEADER_HEIGHT,
  });
  useEffect(() => {
    rowVirtualizer.measure();
  }, [rowVirtualizer, estimateRowSize]);
  const columnVirtualizer = useVirtualizer({
    horizontal: true,
    isRtl: direction === "rtl",
    count: columns.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => LANGUAGE_WIDTH,
    getItemKey: getColumnKey,
    paddingStart: KEY_WIDTH,
    overscan: 1,
    rangeExtractor: (range) => {
      const activeColumn = activeCell ? columns.indexOf(activeCell.locale, 1) : -1;
      return [
        ...new Set([...defaultRangeExtractor(range), ...(activeColumn >= 0 ? [activeColumn] : [])]),
      ].sort((a, b) => a - b);
    },
  });
  const finishEditing = (row: number, locale: string, direction?: "down" | "next" | "previous") => {
    if (!direction) {
      setActiveCell(null);
      return;
    }
    let nextRow = row;
    let nextColumn = visibleLocales.indexOf(locale);
    if (direction === "down") nextRow++;
    else nextColumn += direction === "next" ? 1 : -1;
    if (nextColumn >= visibleLocales.length) {
      nextColumn = 0;
      nextRow++;
    }
    if (nextColumn < 0) {
      nextColumn = visibleLocales.length - 1;
      nextRow--;
    }
    const next = items[nextRow];
    if (!next) {
      setActiveCell(null);
      return;
    }
    rowVirtualizer.scrollToIndex(nextRow, { align: "auto" });
    columnVirtualizer.scrollToIndex(nextColumn + 1, { align: "auto" });
    setActiveCell({ id: next.segment.id, locale: visibleLocales[nextColumn] });
  };
  const rows = rowVirtualizer.getVirtualItems();
  const virtualColumns = columnVirtualizer.getVirtualItems();
  useContentEditorLiveLocales(
    virtualColumns.flatMap(({ index }) => (index > 0 ? [columns[index]!] : [])),
  );
  const lastRow = rows.at(-1)?.index ?? -1;
  const checkForNearEnd = useNearEndPagination({
    hasMore,
    isLoadingMore: isLoading || isLoadingMore,
    itemCount: items.length,
    prefetchDistance: 12,
    onNearEnd: onLoadMore,
  });
  useEffect(() => {
    checkForNearEnd(lastRow < 0 ? [] : [{ index: lastRow }]);
  }, [checkForNearEnd, lastRow]);
  const width = columnVirtualizer.getTotalSize();
  return (
    <Box
      tagName="section"
      flexSize="fill"
      display="flex"
      height="full"
      flexDirection="column"
      overflow="hidden"
      background="canvas"
    >
      <Box
        display="flex"
        flexSize="fixed"
        flexWrap="wrap"
        alignY="center"
        spacing="1u"
        border="bottom"
        paddingX="1.5u"
        paddingY="1u"
      >
        <ButtonGroup aria-label={intl.formatMessage(messages.highlight)}>
          {CELL_HIGHLIGHTS.map((option) => (
            <Button
              key={option.value}
              variant={highlight === option.value ? "secondary" : "outline"}
              size="sm"
              aria-pressed={highlight === option.value}
              onClick={() => setHighlight(option.value)}
            >
              {intl.formatMessage(option.message)}
            </Button>
          ))}
        </ButtonGroup>
        <Row spacing="1u" pushToEnd alignY="center" width="auto">
          <ButtonGroup aria-label={intl.formatMessage(messages.density)}>
            {(
              [
                { value: "comfortable", Icon: RowsIcon, message: messages.densityComfortable },
                { value: "compact", Icon: ListIcon, message: messages.densityCompact },
              ] as const
            ).map(({ value, Icon, message }) => (
              <Tooltip key={value}>
                <TooltipTrigger
                  render={
                    <Button
                      variant={density === value ? "secondary" : "outline"}
                      size="icon-sm"
                      aria-pressed={density === value}
                      aria-label={intl.formatMessage(message)}
                      onClick={() => changeDensity(value)}
                    />
                  }
                >
                  <Icon aria-hidden />
                </TooltipTrigger>
                <TooltipContent>{intl.formatMessage(message)}</TooltipContent>
              </Tooltip>
            ))}
          </ButtonGroup>
          <MultilingualHelpPopover />
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
              {intl.formatMessage(messages.languages)}{" "}
              <Text tagName="span" numeric="tabular" size="inherit">
                {visibleLocales.length}
              </Text>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuGroup>
                {locales.map((locale) => (
                  <DropdownMenuCheckboxItem
                    key={locale}
                    checked={!hiddenLocales.has(locale)}
                    onCheckedChange={(checked) => {
                      setHiddenLocales((previous) => {
                        const next = new Set(previous);
                        if (checked) next.delete(locale);
                        else next.add(locale);
                        return next;
                      });
                    }}
                  >
                    <Language locale={locale} />
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </Row>
      </Box>
      {notice}
      <div
        ref={scrollRef}
        className="min-h-0 flex-1 overflow-auto [overflow-anchor:none]"
        onScroll={(event) => {
          const scrolled = event.currentTarget.scrollLeft !== 0;
          if (scrolled !== isScrolledX) setIsScrolledX(scrolled);
        }}
        onMouseLeave={() => setHoveredColumn(null)}
        tabIndex={0}
        role="region"
        aria-label={intl.formatMessage(messages.title)}
      >
        <div
          role="table"
          aria-label={intl.formatMessage(messages.title)}
          aria-rowcount={hasMore ? -1 : items.length + 1}
          aria-colcount={columns.length + 1}
          aria-busy={isLoading}
          className="relative min-w-full text-sm"
          style={{ width, height: Math.max(HEADER_HEIGHT, rowVirtualizer.getTotalSize()) }}
        >
          <div
            role="row"
            aria-rowindex={1}
            className="sticky top-0 z-20 border-b bg-background"
            style={{ height: HEADER_HEIGHT, width }}
          >
            <div
              role="columnheader"
              aria-colindex={1}
              className={cn(
                "sticky start-0 z-30 flex h-full items-center border-e bg-muted-opaque px-3 text-xs font-medium text-muted-foreground transition-shadow",
                isScrolledX && KEY_COLUMN_SHADOW_CLASS_NAME,
              )}
              style={{ width: KEY_WIDTH }}
            >
              {intl.formatMessage(messages.key)}
            </div>
            {virtualColumns.map((column) => (
              <div
                role="columnheader"
                aria-colindex={column.index + 2}
                key={column.key}
                className={cn(
                  "absolute top-0 flex h-full items-center px-4 transition-colors",
                  column.index === 0
                    ? cn(
                        "border-e",
                        hoveredColumn === column.key ? "bg-secondary-hover" : "bg-muted-opaque",
                      )
                    : hoveredColumn === column.key && "bg-muted-faint",
                )}
                style={{ insetInlineStart: column.start, width: column.size }}
                onMouseEnter={() => setHoveredColumn(String(column.key))}
              >
                <LocaleColumnHeader
                  locale={columns[column.index]}
                  isSource={column.index === 0}
                  progress={
                    column.index === 0
                      ? undefined
                      : config.localeProgress?.get(columns[column.index])
                  }
                />
              </div>
            ))}
          </div>
          {rows.map((row) => {
            const item = items[row.index]!;
            const segment = item.segment;
            // Forms only other languages use are shown too, but stay out of the row's strings.
            const pluralForms = item.pluralForms
              ? withOtherLocalePluralForms(item.pluralForms)
              : undefined;
            const rowKey = pluralForms ? (segment.pluralBase ?? segment.key) : segment.key;
            const isSelected = pluralForms
              ? pluralForms.some((form) => form.id === selectedSegmentId)
              : segment.id === selectedSegmentId;
            // The middle track takes the tallest visible text. The two equal tracks centre
            // it, so single-line rows stay centred and wrapped translations start together.
            const lines = row.size >= TWO_LINE_MIN_HEIGHT + extraTextHeight(2, textSize) ? 2 : 1;
            const tableRow = (
              <div
                role="row"
                aria-rowindex={row.index + 2}
                key={row.key}
                onContextMenuCapture={(event) => {
                  const cell = (event.target as Element).closest<HTMLElement>("[data-locale]");
                  setMenuLocale(cell?.dataset.locale ?? null);
                }}
                className={cn(
                  // Over the cells, whose own backgrounds would hide an outline of the row.
                  "after:pointer-events-none after:absolute after:inset-0 after:z-20 after:-outline-offset-2 after:outline-primary/50 [[data-open]>&]:after:outline-2",
                  // The key and the source, which people only read, show this. Translations are on white.
                  "group/row absolute start-0 grid grid-cols-1 grid-rows-[1fr_auto_1fr] border-b border-border-faint transition-colors",
                  isSelected
                    ? "bg-primary-muted-hover"
                    : "bg-muted-opaque hover:bg-secondary-hover",
                )}
                style={{ top: row.start, height: row.size, width }}
              >
                <div
                  role="rowheader"
                  aria-colindex={1}
                  // In Select mode, named by the key alone, not the tick box's "Select …" label.
                  aria-labelledby={showSelection ? `${keyIdPrefix}-${row.index}` : undefined}
                  className={cn(
                    "sticky start-0 z-10 col-start-1 row-span-full flex h-full items-center gap-1.5 border-e px-3 font-mono text-xs transition-[background-color,box-shadow]",
                    // Opaque, as the row's other cells scroll under it.
                    isSelected
                      ? "bg-primary-muted-hover"
                      : "bg-muted-opaque group-hover/row:bg-secondary-hover",
                    isScrolledX && KEY_COLUMN_SHADOW_CLASS_NAME,
                  )}
                  style={{ width: KEY_WIDTH }}
                >
                  {showSelection && onToggleSegmentChecked ? (
                    <ContentEditorSegmentCheckbox
                      segmentId={segment.id}
                      segmentKey={rowKey}
                      checkedSegmentIds={checkedSegmentIds}
                      onCheckedChange={(checked, extendRange) => {
                        for (const id of sideBySideListItemSegmentIds(item)) {
                          onToggleSegmentChecked(id, checked, extendRange);
                        }
                      }}
                    />
                  ) : null}
                  <Tooltip whenTruncated>
                    <TooltipTrigger
                      render={
                        <Text
                          tagName="span"
                          id={`${keyIdPrefix}-${row.index}`}
                          lineClamp={1}
                          size="inherit"
                        />
                      }
                    >
                      {rowKey}
                    </TooltipTrigger>
                    <TooltipContent>{rowKey}</TooltipContent>
                  </Tooltip>
                  {contentEditorRepeatCount(segment) > 0 ? (
                    <ContentEditorOccurrenceBadge
                      count={contentEditorRepeatCount(segment)}
                      divergent={Boolean(segment.divergentLocales?.length)}
                    />
                  ) : null}
                </div>
                {virtualColumns.map((column) => (
                  <div
                    role="cell"
                    aria-colindex={column.index + 2}
                    key={column.key}
                    data-locale={column.index === 0 ? undefined : columns[column.index]}
                    className={cn(
                      "relative col-start-1 row-span-full grid grid-cols-1 grid-rows-subgrid transition-colors",
                      column.index === 0
                        ? cn("border-e", hoveredColumn === column.key && "bg-muted-faint")
                        : "bg-background",
                    )}
                    style={{ insetInlineStart: column.start, width: column.size }}
                    onMouseEnter={() => setHoveredColumn(String(column.key))}
                  >
                    {column.index === 0 ? null : (
                      // The pointer's row and column, over the white of the translation.
                      <span
                        aria-hidden
                        className={cn(
                          "pointer-events-none absolute inset-0 transition-colors group-hover/row:bg-muted-faint",
                          hoveredColumn === column.key && "bg-muted-faint",
                        )}
                      />
                    )}
                    {column.index === 0 && pluralForms ? (
                      <ContentEditorKeyPluralSourceForms
                        forms={pluralForms}
                        // As large as the translations beside it.
                        className="row-span-full space-y-0.5 self-center px-4 py-2 text-[length:calc(0.875rem*var(--editor-text-scale,1))]"
                      />
                    ) : column.index === 0 ? (
                      <Tooltip whenTruncated>
                        <TooltipTrigger
                          render={
                            <span
                              dir="auto"
                              lang={contentLang(segment.sourceLocale)}
                              className={cn(
                                "row-start-2 min-w-0 self-start text-sm whitespace-pre-wrap break-words px-4",
                                lines === 2 ? "line-clamp-2" : "line-clamp-1",
                              )}
                            />
                          }
                        >
                          <MessageText
                            text={segment.sourceText}
                            placeholderPatterns={segment.placeholderPatterns}
                            renderText={(text, _key, matches) => (
                              <HiddenCharacterMarks
                                text={text}
                                locale={segment.sourceLocale}
                                matches={matches}
                              />
                            )}
                          />
                        </TooltipTrigger>
                        <TooltipContent>{segment.sourceText}</TooltipContent>
                      </Tooltip>
                    ) : pluralForms ? (
                      renderPluralCell({
                        forms: pluralForms,
                        locale: columns[column.index],
                        pending: isLoading,
                        drafts: drafts,
                        active:
                          activeCell?.id === segment.id &&
                          activeCell.locale === columns[column.index],
                        highlight: highlight,
                        onActivate: () =>
                          setActiveCell({ id: segment.id, locale: columns[column.index] }),
                        onOpenCell: onSelectCell
                          ? (form, cell) => onSelectCell(form, columns[column.index], cell)
                          : undefined,
                        onFinish: (direction) =>
                          finishEditing(row.index, columns[column.index], direction),
                        onOpenTranslation: onOpenTranslation,
                      })
                    ) : (
                      renderCell({
                        segment: segment,
                        locale: columns[column.index],
                        pending: isLoading,
                        drafts: drafts,
                        active:
                          activeCell?.id === segment.id &&
                          activeCell.locale === columns[column.index],
                        lines: lines,
                        highlight: highlight,
                        onActivate: () =>
                          setActiveCell({ id: segment.id, locale: columns[column.index] }),
                        onOpenCell: onSelectCell
                          ? (cell) => onSelectCell(segment, columns[column.index], cell)
                          : undefined,
                        onFinish: (direction) =>
                          finishEditing(row.index, columns[column.index], direction),
                        onOpenTranslation: onOpenTranslation,
                      })
                    )}
                    {column.index === 0 ||
                    (activeCell?.id === segment.id &&
                      activeCell.locale === columns[column.index]) ? null : (
                      <ContentEditorPresenceMarker
                        segmentIds={pluralForms?.map((form) => form.id) ?? [segment.id]}
                        targetLocale={columns[column.index]}
                        tag="corner"
                      />
                    )}
                  </div>
                ))}
              </div>
            );
            return menuSelection ? (
              <ContentEditorRowMenuArea
                key={row.key}
                controller={rowMenu}
                segmentId={segment.id}
                onOpen={menuSelection.checkForRowMenu}
                outline={false}
              >
                {tableRow}
              </ContentEditorRowMenuArea>
            ) : (
              tableRow
            );
          })}
        </div>
        {menuSelection ? (
          <ContentEditorRowContextMenu
            controller={rowMenu}
            selection={menuSelection}
            row={{
              findSegment: (segmentId) => segments.find(({ id }) => id === segmentId),
              pluralFormsOf: (segmentId) =>
                items.find(({ segment }) => segment.id === segmentId)?.pluralForms,
              focus: (segmentId) => {
                const locale = menuLocale ?? visibleLocales[0];
                if (locale) setActiveCell({ id: segmentId, locale });
              },
              isOpen: (segmentId) => segmentId === activeCell?.id,
              addToIssueSheet: onAddToIssueSheet,
              cell: {
                locale: menuLocale,
                openIn: onOpenInLanguage,
              },
            }}
          />
        ) : null}
        {items.length > 0 ? null : isLoading ? (
          <LoadingRows label={intl.formatMessage(messages.loading)} rows={6} density="two-lines" />
        ) : (
          empty
        )}
      </div>
      <Box
        display="flex"
        flexSize="fixed"
        minHeight="bar"
        alignX="spaceBetween"
        alignY="center"
        spacing="1.5u"
        border="top"
        paddingX="1.5u"
        paddingY="0.5u"
        textSize="xsmall"
        textTone="subtle"
      >
        <Text tagName="span" numeric="tabular" size="inherit">
          {intl.formatMessage(messages.count, { count: segments.length })}
        </Text>
        {hasMore ? (
          <Button
            size="sm"
            variant="ghost"
            pending={isLoadingMore}
            pendingLabel={intl.formatMessage(messages.loading)}
            disabled={isLoading}
            onClick={onLoadMore}
          >
            {intl.formatMessage(messages.more)}
          </Button>
        ) : null}
      </Box>
    </Box>
  );
});
