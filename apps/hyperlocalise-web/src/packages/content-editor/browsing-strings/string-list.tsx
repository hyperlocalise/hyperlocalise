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
import { observer } from "mobx-react-lite";
import { contentLang } from "@/lib/i18n/content-language";
import { StatusDot } from "@/components/ui/status-dot";
import { ContentEditorOutsideTaskBadge } from "@/packages/strings/describing-strings/outside-task-badge";
import { ContentEditorSourceReviewBadge } from "@/packages/strings/describing-strings/source-review";
import { ContentEditorPresenceRowAvatars } from "@/packages/content-editor/working-together/presence-avatars";
import { useNearEndPagination } from "./near-end-pagination";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import { useIntl } from "react-intl";

import { createDropdownMenuController } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/primitives/cn";
import {
  ContentEditorRowContextMenu,
  ContentEditorRowMenuArea,
  useContentEditorRowMenuSelection,
} from "@/packages/content-editor/editing-side-by-side/row-context-menu";
import { NearbyStringRows } from "./nearby-string-rows";
import { arrangeNearbyStrings, type NearbyStrings } from "./nearby-strings";
import { queueRowEstimate, type ContentEditorDensity } from "./row-density";

import { MessageText } from "@/packages/strings/showing-messages/message-text";
import { ContentEditorHiddenStringBadge } from "@/packages/strings/describing-strings/hidden-string-badge";
import { ContentEditorLockedStringBadge } from "@/packages/strings/describing-strings/locked-string-badge";
import {
  ContentEditorSegmentCheckbox,
  type ContentEditorSegmentCheckHandler,
} from "@/packages/content-editor/changing-strings/string-checkbox";
import { StringMatchPlace } from "@/packages/strings/describing-strings/match-place";
import { ContentEditorSegmentKeyMeta } from "@/packages/strings/describing-strings/string-key";
import { stringListMessages } from "./string-list.messages";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";
import { ContentEditorOccurrenceBadge } from "@/packages/strings/describing-strings/occurrence-badge";
import { contentEditorRepeatCount } from "@/packages/strings/describing-strings/repeat-count";
import { Box } from "@/components/ui/layout/box";
import { isGroupTranslationDivergent } from "@/packages/strings/describing-strings/repeat-count";

/** Keeps an error in one row from taking the list with it, and reports it. */
export type StringRowBoundary = ComponentType<{
  section: string;
  className?: string;
  resetKeys?: unknown[];
  children: ReactNode;
}>;

function NoBoundary({ children }: { children: ReactNode }) {
  return children;
}

/** An observer, because it reads which strings have changes. */
export const ContentEditorQueueVirtualList = observer(function ContentEditorQueueVirtualList({
  segments,
  nearbyStrings,
  selectedSegmentId,
  dirtySegmentIds,
  checkedSegmentIds,
  showSelection = false,
  onToggleSegmentChecked,
  onSelectSegment,
  hasMore = false,
  isLoadingMore = false,
  onNearEnd,
  density = "comfortable",
  textSize = 100,
  RowBoundary = NoBoundary,
  className,
}: {
  segments: ContentEditorSegment[];
  /** The strings of the file around those that the filters keep. */
  nearbyStrings?: NearbyStrings;
  selectedSegmentId: string;
  dirtySegmentIds?: ReadonlySet<string>;
  checkedSegmentIds?: ReadonlySet<string>;
  showSelection?: boolean;
  onToggleSegmentChecked?: ContentEditorSegmentCheckHandler;
  onSelectSegment: (segmentId: string) => void;
  hasMore?: boolean;
  isLoadingMore?: boolean;
  onNearEnd?: () => boolean | void;
  density?: ContentEditorDensity;
  /** Size of the source text, in percent (the workspace root applies it). */
  textSize?: number;
  RowBoundary?: StringRowBoundary;
  className?: string;
}) {
  const intl = useIntl();
  const menuSelection = useContentEditorRowMenuSelection();
  const [rowMenu] = useState(() => createDropdownMenuController<string>());
  const parentRef = useRef<HTMLDivElement>(null);
  const nearbyOfRows = useMemo(
    () =>
      arrangeNearbyStrings(
        segments.map((segment) => [segment.id]),
        nearbyStrings,
      ),
    [nearbyStrings, segments],
  );
  const checkForNearEnd = useNearEndPagination({
    hasMore,
    isLoadingMore,
    itemCount: segments.length,
    prefetchDistance: Math.min(10, Math.ceil(segments.length / 3)),
    onNearEnd,
  });
  const previousSelectedId = useRef<string | null>(null);
  const getItemKey = useCallback((index: number) => segments[index]?.id ?? index, [segments]);
  const virtualizer = useVirtualizer({
    count: segments.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => queueRowEstimate(density, textSize),
    overscan: 8,
    getItemKey,
    onChange: (instance) => {
      checkForNearEnd(instance.getVirtualItems());
    },
  });

  useEffect(() => {
    if (previousSelectedId.current === selectedSegmentId) return;
    const index = segments.findIndex((segment) => segment.id === selectedSegmentId);
    if (index < 0) return;
    previousSelectedId.current = selectedSegmentId;
    virtualizer.scrollToIndex(index, { align: "auto" });
  }, [selectedSegmentId, segments, virtualizer]);

  useEffect(() => {
    checkForNearEnd(virtualizer.getVirtualItems());
  }, [checkForNearEnd, virtualizer]);

  // Items change height with density and text size: drop the old measurements and estimates.
  const measuredItemSize = useRef(`${density}:${textSize}`);
  useEffect(() => {
    const itemSize = `${density}:${textSize}`;
    if (measuredItemSize.current === itemSize) return;
    measuredItemSize.current = itemSize;
    virtualizer.measure();
  }, [density, textSize, virtualizer]);

  return (
    <div
      ref={parentRef}
      className={cn(
        "min-h-0 flex-1 overflow-auto [overflow-anchor:none] px-(--editor-panel-px) pb-(--editor-panel-py)",
        className,
      )}
    >
      <ul className="relative w-full" style={{ height: `${virtualizer.getTotalSize()}px` }}>
        {virtualizer.getVirtualItems().map((virtualRow) => {
          const segment = segments[virtualRow.index];
          if (!segment) {
            return null;
          }

          const selected = segment.id === selectedSegmentId;
          const isDirty = dirtySegmentIds?.has(segment.id) ?? false;
          const nearby = nearbyOfRows[virtualRow.index];
          const nearbyProps = {
            segment,
            linkTo: nearbyStrings?.linkTo,
            inTabOrder: selected,
            density,
          };

          const row = (
            <div
              className={cn(
                "flex min-h-(--editor-item-min-h) w-full items-start gap-2 rounded-lg px-2 py-(--editor-item-py) transition-colors",
                selected
                  ? "bg-success-muted ring-1 ring-inset ring-success/25"
                  : "hover:bg-accent-muted",
              )}
            >
              {showSelection && onToggleSegmentChecked ? (
                <ContentEditorSegmentCheckbox
                  segmentId={segment.id}
                  segmentKey={segment.key}
                  checkedSegmentIds={checkedSegmentIds}
                  onCheckedChange={(checked, extendRange) =>
                    onToggleSegmentChecked(segment.id, checked, extendRange)
                  }
                />
              ) : null}

              <button
                type="button"
                onClick={() => onSelectSegment(segment.id)}
                className="flex min-w-0 flex-1 items-start gap-3 text-start"
              >
                <span className="mt-0.5 w-5 shrink-0 font-mono text-xs text-muted-foreground">
                  {String(segment.index).padStart(2, "0")}
                </span>
                <Box
                  minWidth="0"
                  flexSize="grow"
                  display="flex"
                  flexDirection="column"
                  spacing="0.5u"
                >
                  <p
                    lang={contentLang(segment.sourceLocale)}
                    className="line-clamp-2 text-(length:--editor-font-size) leading-(--editor-line-height) text-foreground"
                  >
                    <MessageText
                      text={segment.sourceText}
                      placeholderPatterns={segment.placeholderPatterns}
                    />
                  </p>
                  <ContentEditorSegmentKeyMeta
                    segmentKey={segment.key}
                    sourcePath={segment.sourcePath}
                    keyClassName="text-xs"
                    trailing={
                      segment.isHidden ||
                      segment.isLocked ||
                      segment.outsideTask ||
                      segment.sourceReviewPending ||
                      contentEditorRepeatCount(segment) > 0 ? (
                        <Box
                          tagName="span"
                          display="flex"
                          flexSize="fixed"
                          alignY="center"
                          spacing="0.5u"
                        >
                          {contentEditorRepeatCount(segment) > 0 ? (
                            <ContentEditorOccurrenceBadge
                              count={contentEditorRepeatCount(segment)}
                              divergent={isGroupTranslationDivergent(segment, segment.targetLocale)}
                            />
                          ) : null}
                          {segment.isHidden ? <ContentEditorHiddenStringBadge size="sm" /> : null}
                          {segment.isLocked ? (
                            <ContentEditorLockedStringBadge size="sm" />
                          ) : segment.outsideTask ? (
                            <ContentEditorOutsideTaskBadge size="sm" />
                          ) : null}
                          {segment.sourceReviewPending ? (
                            <ContentEditorSourceReviewBadge size="sm" />
                          ) : null}
                        </Box>
                      ) : null
                    }
                  />
                  <StringMatchPlace
                    shown={[segment.sourceText, segment.key]}
                    hidden={{ translation: segment.targetText, context: segment.contextLabel }}
                  />
                </Box>
                <Box
                  display="flex"
                  flexSize="fixed"
                  flexDirection="column"
                  alignY="center"
                  spacing="0.5u"
                  paddingTop="0.5u"
                >
                  <ContentEditorPresenceRowAvatars
                    segmentId={segment.id}
                    targetLocale={segment.targetLocale}
                  />
                  {isDirty ? (
                    <StatusDot
                      tone="category-3"
                      label={intl.formatMessage(stringListMessages.unsavedChangesAria)}
                    />
                  ) : null}
                </Box>
              </button>
            </div>
          );

          return (
            <li
              key={virtualRow.key}
              ref={virtualizer.measureElement}
              data-index={virtualRow.index}
              className="absolute top-0 start-0 w-full"
              style={{ transform: `translateY(${virtualRow.start}px)` }}
            >
              <RowBoundary
                section="queue.row"
                className="my-1"
                resetKeys={[segment.id, segment.targetText]}
              >
                {nearby ? (
                  <NearbyStringRows side="before" strings={nearby.before} {...nearbyProps} />
                ) : null}
                {menuSelection ? (
                  <ContentEditorRowMenuArea
                    controller={rowMenu}
                    segmentId={segment.id}
                    onOpen={menuSelection.checkForRowMenu}
                  >
                    {row}
                  </ContentEditorRowMenuArea>
                ) : (
                  row
                )}
                {nearby ? (
                  <NearbyStringRows side="after" strings={nearby.after} {...nearbyProps} />
                ) : null}
              </RowBoundary>
            </li>
          );
        })}
      </ul>
      {menuSelection ? (
        <ContentEditorRowContextMenu
          controller={rowMenu}
          selection={menuSelection}
          row={{
            findSegment: (segmentId) => segments.find(({ id }) => id === segmentId),
            focus: onSelectSegment,
            isOpen: (segmentId) => segmentId === selectedSegmentId,
          }}
        />
      ) : null}
    </div>
  );
});
