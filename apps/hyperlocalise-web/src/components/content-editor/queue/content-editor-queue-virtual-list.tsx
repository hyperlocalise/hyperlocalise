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
import { StatusDot } from "@/components/ui/status-dot";
import { ContentEditorOutsideTaskBadge } from "@/components/content-editor/segment/content-editor-outside-task-badge";
import { ContentEditorSourceReviewBadge } from "@/components/content-editor/segment/content-editor-source-review";
import { ContentEditorPresenceRowAvatars } from "@/components/content-editor/presence/content-editor-presence-avatars";
import { useNearEndPagination } from "../project-file/content-editor-near-end-pagination";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useCallback, useEffect, useRef } from "react";
import { useIntl } from "react-intl";

import { cn } from "@/lib/primitives/cn";
import {
  QUEUE_ROW_HEIGHT,
  type ContentEditorDensity,
} from "@/components/content-editor/workspace/content-editor-density";

import { MessageText } from "@/components/content-editor/message-format/message-text";
import { ContentEditorHiddenStringBadge } from "@/components/content-editor/segment/content-editor-hidden-string-badge";
import { ContentEditorLockedStringBadge } from "@/components/content-editor/segment/content-editor-locked-string-badge";
import {
  ContentEditorSegmentCheckbox,
  type ContentEditorSegmentCheckHandler,
} from "@/components/content-editor/segment/content-editor-segment-checkbox";
import { ContentEditorSegmentKeyMeta } from "@/components/content-editor/segment/content-editor-segment-key-meta";
import { contentEditorQueuePanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import type { ContentEditorSegment } from "@/components/content-editor/shared/types";
import { ContentEditorSectionErrorBoundary } from "@/components/content-editor/workspace/content-editor-section-error-boundary";
import { ContentEditorOccurrenceBadge } from "../groups/content-editor-occurrence-badge";
import { contentEditorRepeatCount } from "@/components/content-editor/groups/content-editor-repeat-count";
import { Box } from "@/components/ui/layout/box";
import { isGroupTranslationDivergent } from "../groups/use-content-editor-group-variants";

export function ContentEditorQueueVirtualList({
  segments,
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
  className,
}: {
  segments: ContentEditorSegment[];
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
  className?: string;
}) {
  const intl = useIntl();
  const parentRef = useRef<HTMLDivElement>(null);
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
    estimateSize: () => QUEUE_ROW_HEIGHT[density],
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

  // Items change height with density: drop the old measurements and estimates.
  const measuredDensity = useRef(density);
  useEffect(() => {
    if (measuredDensity.current === density) return;
    measuredDensity.current = density;
    virtualizer.measure();
  }, [density, virtualizer]);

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

          return (
            <li
              key={virtualRow.key}
              ref={virtualizer.measureElement}
              data-index={virtualRow.index}
              className="absolute top-0 start-0 w-full"
              style={{ transform: `translateY(${virtualRow.start}px)` }}
            >
              <ContentEditorSectionErrorBoundary
                section="queue.row"
                className="my-1"
                resetKeys={[segment.id, segment.targetText]}
              >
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
                      <p className="line-clamp-2 text-(length:--editor-font-size) leading-(--editor-line-height) text-foreground">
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
                                  divergent={isGroupTranslationDivergent(
                                    segment,
                                    segment.targetLocale,
                                  )}
                                />
                              ) : null}
                              {segment.isHidden ? (
                                <ContentEditorHiddenStringBadge size="sm" />
                              ) : null}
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
                          label={intl.formatMessage(
                            contentEditorQueuePanelMessages.unsavedChangesAria,
                          )}
                        />
                      ) : null}
                    </Box>
                  </button>
                </div>
              </ContentEditorSectionErrorBoundary>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
