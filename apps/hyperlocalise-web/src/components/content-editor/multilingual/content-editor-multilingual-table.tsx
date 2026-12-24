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
import { Grid } from "@/components/ui/layout/grid";
import { Column } from "@/components/ui/layout/column";
import { DescriptionItem, DescriptionList } from "@/components/ui/description-list";
import { useNearEndPagination } from "../project-file/content-editor-near-end-pagination";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { isComposing } from "@ui-sdk/core";
import { reaction } from "mobx";
import { observer } from "mobx-react-lite";
import { defaultRangeExtractor, useVirtualizer } from "@tanstack/react-virtual";
import { useIntl } from "react-intl";
import { ListIcon, QuestionIcon, RowsIcon } from "@phosphor-icons/react";

import { Button } from "@/components/ui/button";
import { MultilingualCellRow } from "@/components/content-editor/multilingual/content-editor-multilingual-cell-row";
import { ButtonGroup } from "@/components/ui/button-group";
import { useDirection } from "@/components/ui/direction";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { Row } from "@/components/ui/layout/row";
import { Badge } from "@/components/ui/badge";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuCheckboxItem,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/primitives/cn";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { getLocaleFlagEmoji } from "@/lib/i18n/locales";
import type {
  ContentEditorFormatCheck,
  ContentEditorSegment,
} from "@/components/content-editor/shared/types";
import { useContentEditorLiveLocales } from "@/components/content-editor/project-file/live-sync/content-editor-live-sync-context";
import { useContentEditorSegmentTarget } from "@/components/content-editor/project-file/use-content-editor-segment-target";
import { ContentEditorNewStringsNotice } from "@/components/content-editor/queue/content-editor-new-strings-notice";
import { ContentEditorPresenceField } from "@/components/content-editor/presence/content-editor-presence-field";
import { ContentEditorPresenceMarker } from "@/components/content-editor/presence/content-editor-presence-marker";
import { formatInternalMarkupForDisplay } from "@/components/content-editor/message-format/content-editor-internal-markup";
import {
  ContentEditorSegmentCheckbox,
  type ContentEditorSegmentCheckHandler,
} from "@/components/content-editor/segment/content-editor-segment-checkbox";
import { multilingualMessages as messages } from "./content-editor-multilingual.messages";
import {
  cellStatus,
  cellStatusLabel,
  matchesHighlight,
  pluralFieldTakesTab,
  type CellHighlight,
  type CellStatus,
} from "./content-editor-multilingual-cell-status";
import { ContentEditorMultilingualStatusIcon } from "./content-editor-multilingual-status-icon";
import {
  ContentEditorMultilingualKeyPluralCell,
  withOtherLocalePluralForms,
} from "./content-editor-multilingual-key-plural-cell";
import { ContentEditorKeyPluralSourceForms } from "../editor/content-editor-key-plural-forms";
import {
  groupSideBySidePluralForms,
  sideBySideListItemSegmentIds,
  type SideBySideListItem,
} from "../side-by-side/content-editor-side-by-side-plural-groups";

import { ContentEditorTargetEditor } from "../editor/content-editor-target-editor";
import { useWordCompletionSource } from "../editor/word-completion/use-word-completion-source";
import { wordCompletionTakesKey } from "../editor/word-completion/word-completion-extension";
import { ContentEditorPluralFormsGate } from "../editor/content-editor-plural-forms-gate";
import { MultilingualDrafts } from "./store/content-editor-multilingual-drafts-store";
import { saveMultilingualDraft } from "./store/save-multilingual-draft";
import type {
  ContentEditorEditImage,
  ContentEditorRegenerateImage,
} from "./store/content-editor-image-generation-controller";
import { ContentEditorGroupVariantsCell } from "../groups/content-editor-group-variants";
import { useHasGroupTranslationVariants } from "../groups/use-content-editor-group-variants";
import { ContentEditorOccurrenceBadge } from "../groups/content-editor-occurrence-badge";
import { contentEditorRepeatCount } from "@/components/content-editor/groups/content-editor-repeat-count";
import { Meter } from "@/components/ui/meter";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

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

const LEGEND_STATUSES = [
  { status: "approved", message: messages.approved },
  { status: "needs_review", message: messages.statusNeedsReview },
  { status: "draft", message: messages.statusDraft },
  { status: "rejected", message: messages.statusRejected },
  { status: "unsaved", message: messages.statusUnsaved },
] as const satisfies readonly { status: CellStatus; message: unknown }[];

/** The strings an open row edits, with the plural forms only other languages use. */
function activeRowSegmentIds(item: SideBySideListItem) {
  return item.pluralForms
    ? withOtherLocalePluralForms(item.pluralForms).map((form) => form.id)
    : sideBySideListItemSegmentIds(item);
}

/** A row for a plural's forms: a line each, plus the cell's padding. */
function pluralRowHeight(forms: number, density: RowDensity) {
  return forms * PLURAL_LINE_HEIGHT + ROW_HEIGHTS[density].short - PLURAL_LINE_HEIGHT + 8;
}

function rowHeight(sourceText: string, density: RowDensity) {
  const tall = sourceText.length > TALL_SOURCE_LENGTH || sourceText.includes("\n");
  return ROW_HEIGHTS[density][tall ? "tall" : "short"];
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

export interface ContentEditorMultilingualConfig {
  organizationSlug: string;
  projectId: string;
  sourcePath: string;
  sourceLocale: string;
  targetLocales: readonly string[];
  externalResourceId?: string | null;
  resourceType?: "file" | "key";
  identities?: ReadonlyMap<
    string,
    {
      sourcePath?: string | null;
      externalResourceId?: string | null;
      resourceType?: "file" | "key" | null;
    }
  >;
  canEdit?: boolean;
  /** Project-wide progress per target locale (0–100), shown in the column headers. */
  localeProgress?: ReadonlyMap<string, { translated: number; approved: number }>;
  onSaveTranslation?: (
    segment: ContentEditorSegment,
    locale: string,
    text: string,
    formatChecks?: readonly ContentEditorFormatCheck[],
  ) => Promise<void>;
  onOpenTranslation?: (segment: ContentEditorSegment, locale: string) => void;
  /** Generates the localised image for one locale; used by the multilingual image gallery. */
  onRegenerateImage?: ContentEditorRegenerateImage;
  /** Runs a targeted AI edit on one locale's image; used by the multilingual image gallery. */
  onEditImage?: ContentEditorEditImage;
}

function GroupedTranslationCell(props: Parameters<typeof TranslationCell>[0]) {
  const divergent = useHasGroupTranslationVariants(props.segment, props.locale);
  if (!divergent) return <TranslationCell {...props} />;
  const dimmed = !props.active && props.highlight !== "all" && props.highlight !== "variants";
  return (
    <div
      className={cn(
        "row-span-full flex h-full w-full items-center px-2 transition-opacity",
        dimmed && "opacity-35",
      )}
    >
      <ContentEditorGroupVariantsCell
        segment={props.segment}
        locale={props.locale}
        active={props.active}
        onActivate={props.onActivate}
        onClose={() => props.onFinish()}
      />
    </div>
  );
}

const TranslationCell = observer(function TranslationCell({
  config,
  segment,
  locale,
  pending,
  drafts,
  active,
  lines,
  highlight,
  onActivate,
  onFinish,
  onOpenTranslation,
  onOpenCell,
}: {
  config: ContentEditorMultilingualConfig;
  segment: ContentEditorSegment;
  locale: string;
  pending: boolean;
  drafts: MultilingualDrafts;
  active: boolean;
  /** How many lines of text the row has room for. */
  lines: 1 | 2;
  highlight: CellHighlight;
  onActivate: () => void;
  onFinish: (direction?: "down" | "next" | "previous") => void;
  onOpenTranslation?: (segment: ContentEditorSegment, locale: string) => void;
  onOpenCell?: (cell: ContentEditorMultilingualOpenCell) => void;
}) {
  const intl = useIntl();
  const identity = config.identities?.get(segment.id);
  const sourcePath = identity?.sourcePath || segment.sourcePath || config.sourcePath;
  const cellKey = JSON.stringify([config.projectId, sourcePath, segment.id, locale]);
  const query = useContentEditorSegmentTarget({
    organizationSlug: config.organizationSlug,
    projectId: config.projectId,
    sourcePath,
    externalResourceId: identity?.externalResourceId ?? config.externalResourceId,
    resourceType: identity?.resourceType ?? config.resourceType,
    targetLocale: locale,
    externalStringId: segment.id,
    enabled: !pending,
    priority: active,
  });
  const draft = drafts.cells.get(cellKey);
  const completion = useWordCompletionSource({
    organizationSlug: config.organizationSlug,
    projectId: config.projectId,
    segmentId: segment.id,
    targetLocale: locale,
    queueLocale: segment.targetLocale,
  });
  useEffect(() => {
    if (!active && draft && !draft.dirty && !draft.error) drafts.release(cellKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a draft is one object that changes in place
  }, [active, draft?.dirty, draft?.error, drafts]);
  // `isLocked` and `outsideTask` are for the queue's language only; other columns go by the server.
  const editable =
    config.canEdit !== false &&
    Boolean(config.onSaveTranslation) &&
    !segment.sourceReviewPending &&
    !((segment.isLocked || segment.outsideTask) && locale === segment.targetLocale);
  const openTranslation = config.onOpenTranslation ?? onOpenTranslation;
  const label = intl.formatMessage(messages.open, {
    key: segment.key,
    language: formatLocaleDisplayName(intl, locale),
  });
  useEffect(() => {
    if (active && editable && !pending && query.data !== undefined) {
      drafts.get(cellKey, query.data?.text ?? "");
    }
  }, [active, editable, pending, query.data, drafts, cellKey]);
  const loadedText = query.data === undefined ? undefined : (query.data?.text ?? "");
  useEffect(() => {
    // Reports the open cell once its text is known, whether a click or Tab or Enter opened it.
    if (active && editable && loadedText !== undefined) {
      onOpenCell?.({ key: cellKey, text: loadedText });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reports once per opened cell, not when the callback changes
  }, [active, editable, loadedText, cellKey]);
  const save = () => {
    if (draft && editable && config.onSaveTranslation) {
      void saveMultilingualDraft(draft, (text) => config.onSaveTranslation!(segment, locale, text));
    }
  };
  const cancelled = useRef(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!active && cancelled.current) {
      buttonRef.current?.focus();
      cancelled.current = false;
    }
  }, [active]);
  if (pending || query.isPending)
    return (
      <MultilingualCellRow>
        <Skeleton height={4} width="3/4" />
      </MultilingualCellRow>
    );
  if (query.isError && query.data === undefined) {
    return (
      <MultilingualCellRow>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="sm"

                onClick={() => void query.refetch()}
              />
            }
          >
            {intl.formatMessage(messages.retry)}
          </TooltipTrigger>
          <TooltipContent>{intl.formatMessage(messages.failed)}</TooltipContent>
        </Tooltip>
      </MultilingualCellRow>
    );
  }
  const text = draft?.dirty || draft?.error ? draft.text : query.data?.text;
  if (active && draft && editable) {
    return (
      <div
        className="absolute inset-x-1 top-1 z-30 min-h-[calc(100%-0.5rem)] rounded-md bg-background shadow-floating ring-2 ring-ring"
        onBlur={(event) => {
          if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
          if (!cancelled.current) save();
          cancelled.current = false;
        }}
        onKeyDownCapture={(event) => {
          if (isComposing(event) || wordCompletionTakesKey(event)) return;
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            cancelled.current = true;
            draft.cancel();
            onFinish();
          } else if (event.key === "Tab" && pluralFieldTakesTab(event)) {
            // Tab moves between a plural's form fields before it leaves the cell.
            return;
          } else if (event.key === "Tab" || (event.key === "Enter" && !event.shiftKey)) {
            event.preventDefault();
            event.stopPropagation();
            save();
            onFinish(event.key === "Enter" ? "down" : event.shiftKey ? "previous" : "next");
          }
        }}
      >
        <ContentEditorPresenceField segmentIds={[segment.id]} targetLocale={locale}>
          <ContentEditorPluralFormsGate
            layout="condensed"
            sourceText={segment.sourceText}
            messageFormat={segment.messageFormat}
            value={draft.text}
            locale={locale}
            autoFocus
            className="px-3 py-2"
            onChange={(text) => draft.change(text)}
            renderRaw={() => (
              <ContentEditorTargetEditor
                sourceText={segment.sourceText}
                sourcePath={segment.sourcePath}
                value={draft.text}
                maxLength={segment.maxLength}
                messageFormat={segment.messageFormat}
                placeholderPatterns={segment.placeholderPatterns}
                completion={completion}
                onChange={(text) => draft.change(text)}
                compact
                inline
                autoFocus
                ariaLabel={label}
              />
            )}
          />
        </ContentEditorPresenceField>
        {draft.error ? (
          <Box
            tagName="p"
            role="alert"
            paddingX="1.5u"
            paddingY="0.5u"
            textSize="xsmall"
            textTone="critical"
          >
            {draft.error}
          </Box>
        ) : null}
        {draft.saving ? (
          <Box tagName="p" role="status" paddingX="1.5u" textSize="xsmall" textTone="subtle">
            {intl.formatMessage(messages.saving)}
          </Box>
        ) : null}
      </div>
    );
  }
  const status = cellStatus({
    text,
    status: query.data?.status,
    isApproved: query.data?.isApproved,
    dirty: draft?.dirty,
    error: draft?.error,
  });
  const dimmed = !matchesHighlight(highlight, status, false);
  return (
    <button
      ref={buttonRef}
      type="button"
      disabled={!editable && !openTranslation}
      data-status={status}
      className={cn(
        "relative row-span-full grid w-full grid-cols-[1rem_minmax(0,1fr)_auto] grid-rows-subgrid gap-x-2 ps-2 pe-3 text-start text-sm transition-[opacity,background-color] hover:bg-accent-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
        !text && "text-muted-foreground",
        dimmed && "opacity-35",
      )}
      aria-label={label}
      aria-description={cellStatusLabel(intl, status)}
      onClick={() => {
        if (!editable) {
          openTranslation?.(segment, locale);
          return;
        }
        cancelled.current = false;
        drafts.get(cellKey, query.data?.text ?? "");
        onActivate();
      }}
    >
      <ContentEditorMultilingualStatusIcon
        status={status}
        className="col-start-1 row-start-2 mt-0.5"
      />
      {text ? (
        <Tooltip whenTruncated>
          <TooltipTrigger
            render={
              <span
                dir="auto"
                className={cn(
                  "col-start-2 row-start-2 min-w-0 self-start whitespace-pre-wrap break-words",
                  lines === 2 ? "line-clamp-2" : "line-clamp-1",
                )}
              />
            }
          >
            {formatInternalMarkupForDisplay(text)}
          </TooltipTrigger>
          <TooltipContent>{text}</TooltipContent>
        </Tooltip>
      ) : (
        <span className="col-start-2 row-start-2 min-w-0">
          <Box
            tagName="span"
            display="inline-flex"
            alignY="center"
            border="standard"
            borderStyle="dashed"
            borderRadius="standard"
            paddingX="1u"
            paddingY="0.25u"
            textSize="xsmall"
          >
            {intl.formatMessage(messages.missing)}
          </Box>
        </span>
      )}
      {draft?.saving ? (
        <span className="col-start-3 row-start-2" role="status">
          {intl.formatMessage(messages.saving)}
        </span>
      ) : null}
      {draft?.error ? (
        <Tooltip>
          <TooltipTrigger
            render={<span role="alert" className="col-start-3 row-start-2 text-destructive" />}
          >
            {intl.formatMessage(messages.retry)}
          </TooltipTrigger>
          <TooltipContent>{draft.error}</TooltipContent>
        </Tooltip>
      ) : null}
    </button>
  );
});

function LocaleColumnHeader({
  locale,
  isSource,
  progress,
}: {
  locale: string;
  isSource: boolean;
  progress?: { translated: number; approved: number };
}) {
  const intl = useIntl();
  const flag = getLocaleFlagEmoji(locale);
  const language = formatLocaleDisplayName(intl, locale);
  const approved = progress ? Math.min(progress.approved, progress.translated) : 0;
  const progressLabel = progress
    ? intl.formatMessage(messages.localeProgress, {
        translated: intl.formatNumber(progress.translated / 100, { style: "percent" }),
        approved: intl.formatNumber(progress.approved / 100, { style: "percent" }),
      })
    : null;
  return (
    <Tooltip>
      <TooltipTrigger
        render={<Box display="flex" minWidth="0" flexSize="grow" alignY="center" spacing="1u" />}
      >
        {flag ? (
          <Text tagName="span" size="inherit" aria-hidden>
            {flag}
          </Text>
        ) : null}
        <Text
          tagName="span"
          aria-hidden
          lineClamp={1}
          font="mono"
          size="xsmall"
          weight="medium"
          tone="content"
        >
          {locale}
        </Text>
        <VisuallyHidden>
          {isSource ? intl.formatMessage(messages.source, { language }) : language}
        </VisuallyHidden>
        {isSource ? (
          <Badge aria-hidden variant="secondary" size="xs" capitalization="uppercase">
            {intl.formatMessage(messages.sourceTag)}
          </Badge>
        ) : null}
        {progress && progressLabel ? (
          <Tooltip>
            <TooltipTrigger
              render={
                <Box pushToEnd display="flex" flexSize="fixed" alignY="center" spacing="1u" />
              }
            >
              <Column tagName="span" width="3rem" alignY="center">
                <Meter
                  size="small"
                  label={progressLabel}
                  segments={[
                    { value: approved, tone: "positive" },
                    { value: progress.translated - approved, tone: "primary" },
                  ]}
                />
              </Column>
              <Text
                tagName="span"
                aria-hidden
                size="xxsmall"
                weight="regular"
                tone="subtle"
                numeric="tabular"
              >
                {intl.formatNumber(progress.translated / 100, {
                  style: "percent",
                  maximumFractionDigits: 0,
                })}
              </Text>
            </TooltipTrigger>
            <TooltipContent>{progressLabel}</TooltipContent>
          </Tooltip>
        ) : null}
      </TooltipTrigger>
      <TooltipContent>{language}</TooltipContent>
    </Tooltip>
  );
}

const SHORTCUTS = [
  { message: messages.shortcutEdit, keys: null },
  { message: messages.shortcutDown, keys: ["Enter"] },
  { message: messages.shortcutAcross, keys: ["Tab"] },
  { message: messages.shortcutNewLine, keys: ["Shift", "Enter"] },
  { message: messages.shortcutCancel, keys: ["Esc"] },
] as const;

function MultilingualHelpPopover() {
  const intl = useIntl();
  const label = intl.formatMessage(messages.shortcuts);
  return (
    <Popover>
      <Tooltip>
        <TooltipTrigger
          render={
            <PopoverTrigger render={<Button variant="ghost" size="icon-sm" aria-label={label} />} />
          }
        >
          <QuestionIcon className="size-4" aria-hidden />
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
      <PopoverContent align="end" spacing="1.5u">
        <Text size="xsmall" weight="medium" tone="subtle">
          {intl.formatMessage(messages.shortcutsTitle)}
        </Text>
        <DescriptionList layout="spread" labelTone="content">
          {SHORTCUTS.map((shortcut) => (
            <DescriptionItem key={shortcut.message.id} label={intl.formatMessage(shortcut.message)}>
              <KbdGroup>
                {shortcut.keys ? (
                  shortcut.keys.map((key) => <Kbd key={key}>{key}</Kbd>)
                ) : (
                  <Kbd>{intl.formatMessage(messages.shortcutEditKey)}</Kbd>
                )}
              </KbdGroup>
            </DescriptionItem>
          ))}
        </DescriptionList>
        <Text size="xsmall" weight="medium" tone="subtle">
          {intl.formatMessage(messages.legendTitle)}
        </Text>
        <Grid tagName="ul" columns={2} spacingX="2u" spacingY="0.5u" textSize="small">
          {LEGEND_STATUSES.map((item) => (
            <Row tagName="li" key={item.status} spacing="1u" alignY="center" width="auto">
              <ContentEditorMultilingualStatusIcon status={item.status} />
              {intl.formatMessage(item.message)}
            </Row>
          ))}
        </Grid>
      </PopoverContent>
    </Popover>
  );
}

/** The cell a translator opened: its key in the drafts and its saved text. */
export type ContentEditorMultilingualOpenCell = { key: string; text: string };

export const ContentEditorMultilingualTable = observer(function ContentEditorMultilingualTable({
  config,
  segments,
  selectedSegmentId,
  isLoading = false,
  hasMore = false,
  isLoadingMore = false,
  onLoadMore,
  drafts: providedDrafts,
  onOpenTranslation,
  checkedSegmentIds,
  showSelection = false,
  onToggleSegmentChecked,
  onSelectCell,
}: {
  config: ContentEditorMultilingualConfig;
  segments: ContentEditorSegment[];
  selectedSegmentId: string;
  isLoading?: boolean;
  hasMore?: boolean;
  isLoadingMore?: boolean;
  onLoadMore?: () => void;
  drafts?: MultilingualDrafts;
  onOpenTranslation?: (segment: ContentEditorSegment, locale: string) => void;
  /** Ticks whole strings (every language) for the toolbar's bulk actions in Select mode. */
  checkedSegmentIds?: ReadonlySet<string>;
  showSelection?: boolean;
  onToggleSegmentChecked?: ContentEditorSegmentCheckHandler;
  /** A translation cell opened for editing: its string, its column's language and the cell. */
  onSelectCell?: (
    segment: ContentEditorSegment,
    locale: string,
    cell: ContentEditorMultilingualOpenCell,
  ) => void;
}) {
  const intl = useIntl();
  const keyIdPrefix = useId();
  const direction = useDirection();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [localDrafts] = useState(() => new MultilingualDrafts());
  const drafts = providedDrafts ?? localDrafts;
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
        ? pluralRowHeight(withOtherLocalePluralForms(item.pluralForms).length, density)
        : rowHeight(item.segment.sourceText, density);
    },
    [items, density],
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
                  <Icon className="size-4" aria-hidden />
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
                    {formatLocaleDisplayName(intl, locale)}{" "}
                    <Text tagName="span" tone="subtle" size="inherit">
                      {locale}
                    </Text>
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </Row>
      </Box>
      <ContentEditorNewStringsNotice />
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
                "sticky start-0 z-30 flex h-full items-center border-e bg-background px-3 text-xs font-medium text-muted-foreground transition-shadow",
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
                  column.index === 0 && "border-e",
                  hoveredColumn === column.key && "bg-muted/40",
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
            const lines = row.size >= TWO_LINE_MIN_HEIGHT ? 2 : 1;
            return (
              <div
                role="row"
                aria-rowindex={row.index + 2}
                key={row.key}
                className={cn(
                  "group/row absolute start-0 grid grid-cols-1 grid-rows-[1fr_auto_1fr] border-b border-border-faint transition-colors",
                  isSelected ? "bg-accent" : "hover:bg-accent-muted",
                )}
                style={{ top: row.start, height: row.size, width }}
              >
                <div
                  role="rowheader"
                  aria-colindex={1}
                  // In Select mode, named by the key alone, not the tick box's "Select …" label.
                  aria-labelledby={showSelection ? `${keyIdPrefix}-${row.index}` : undefined}
                  className={cn(
                    "sticky start-0 z-10 col-start-1 row-span-full isolate flex h-full items-center gap-1.5 border-e bg-background px-3 font-mono text-xs transition-shadow",
                    isScrolledX && KEY_COLUMN_SHADOW_CLASS_NAME,
                  )}
                  style={{ width: KEY_WIDTH }}
                >
                  {/* Repeats the row tint, which the sticky cell's opaque background hides. */}
                  <span
                    aria-hidden
                    className={cn(
                      "pointer-events-none absolute inset-0 -z-10 transition-opacity",
                      isSelected
                        ? "bg-accent"
                        : "bg-accent-muted opacity-0 group-hover/row:opacity-100",
                    )}
                  />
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
                    className={cn(
                      "relative col-start-1 row-span-full grid grid-cols-1 grid-rows-subgrid transition-colors",
                      column.index === 0 && "border-e",
                      hoveredColumn === column.key && "bg-muted/30",
                    )}
                    style={{ insetInlineStart: column.start, width: column.size }}
                    onMouseEnter={() => setHoveredColumn(String(column.key))}
                  >
                    {column.index === 0 && pluralForms ? (
                      <ContentEditorKeyPluralSourceForms
                        forms={pluralForms}
                        className="row-span-full space-y-0.5 self-center px-4 py-2"
                      />
                    ) : column.index === 0 ? (
                      <Tooltip whenTruncated>
                        <TooltipTrigger
                          render={
                            <span
                              dir="auto"
                              className={cn(
                                "row-start-2 min-w-0 self-start whitespace-pre-wrap break-words px-4",
                                lines === 2 ? "line-clamp-2" : "line-clamp-1",
                              )}
                            />
                          }
                        >
                          {formatInternalMarkupForDisplay(segment.sourceText)}
                        </TooltipTrigger>
                        <TooltipContent>{segment.sourceText}</TooltipContent>
                      </Tooltip>
                    ) : pluralForms ? (
                      <ContentEditorMultilingualKeyPluralCell
                        config={config}
                        forms={pluralForms}
                        locale={columns[column.index]}
                        pending={isLoading}
                        drafts={drafts}
                        active={
                          activeCell?.id === segment.id &&
                          activeCell.locale === columns[column.index]
                        }
                        highlight={highlight}
                        onActivate={() =>
                          setActiveCell({ id: segment.id, locale: columns[column.index] })
                        }
                        onOpenCell={
                          onSelectCell
                            ? (form, cell) => onSelectCell(form, columns[column.index], cell)
                            : undefined
                        }
                        onFinish={(direction) =>
                          finishEditing(row.index, columns[column.index], direction)
                        }
                        onOpenTranslation={onOpenTranslation}
                      />
                    ) : (
                      <GroupedTranslationCell
                        config={config}
                        segment={segment}
                        locale={columns[column.index]}
                        pending={isLoading}
                        drafts={drafts}
                        active={
                          activeCell?.id === segment.id &&
                          activeCell.locale === columns[column.index]
                        }
                        lines={lines}
                        highlight={highlight}
                        onActivate={() =>
                          setActiveCell({ id: segment.id, locale: columns[column.index] })
                        }
                        onOpenCell={
                          onSelectCell
                            ? (cell) => onSelectCell(segment, columns[column.index], cell)
                            : undefined
                        }
                        onFinish={(direction) =>
                          finishEditing(row.index, columns[column.index], direction)
                        }
                        onOpenTranslation={onOpenTranslation}
                      />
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
          })}
        </div>
        {items.length === 0 ? (
          <Box tagName="p" role="status" padding="3u" textSize="small" textTone="subtle">
            {intl.formatMessage(isLoading ? messages.loading : messages.empty)}
          </Box>
        ) : null}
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
