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
import type { ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { BackIcon, ForwardIcon, ScreenshotsIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import { FileKindIcon } from "@/components/ui/file-kind-icon";
import { Language } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { MiddleCutText } from "@/components/ui/middle-cut-text";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { cn } from "@/lib/primitives/cn";

import { ListSize } from "@/packages/content-editor/filtering-strings/list-size";
import {
  SIDE_BY_SIDE_CHECK_AREA_CLASS_NAME,
  SIDE_BY_SIDE_INDEX_AREA_CLASS_NAME,
  SIDE_BY_SIDE_SCREENSHOT_AREA_CLASS_NAME,
  SIDE_BY_SIDE_SOURCE_AREA_CLASS_NAME,
  SIDE_BY_SIDE_STATUS_AREA_CLASS_NAME,
  SIDE_BY_SIDE_TARGET_AREA_CLASS_NAME,
  sideBySideGrid,
  sideBySideMatchAreaClassName,
} from "./columns";
import { sideBySideMessages } from "./side-by-side.messages";
import { TargetSurface } from "./target-surface";

function LocaleTag({ locale }: { locale?: string }) {
  if (!locale) {
    return null;
  }

  return (
    <span className="inline-flex items-center gap-1 rounded-sm bg-muted px-1 py-px font-mono text-2xs font-normal tracking-normal normal-case">
      <Language locale={locale} show="code" />
    </span>
  );
}

/** The names of the columns, above the rows. */
export function ContentEditorSideBySideColumnHeader({
  sourceLocale,
  targetLocale,
  showSelection = false,
  compact = false,
  showSegmentNumbers = false,
  showTmMatch = false,
  showScreenshots = false,
}: {
  sourceLocale?: string;
  targetLocale?: string;
  showSelection?: boolean;
  compact?: boolean;
  showSegmentNumbers?: boolean;
  showTmMatch?: boolean;
  showScreenshots?: boolean;
}) {
  const intl = useIntl();
  const grid = sideBySideGrid({
    compact,
    selection: showSelection,
    index: showSegmentNumbers,
    match: showTmMatch,
    screenshot: showScreenshots,
  });
  return (
    <div
      className={cn(
        grid.className,
        "shrink-0 border-b border-border px-(--editor-cell-px) py-(--editor-header-py) text-xs font-medium tracking-wide text-muted-foreground uppercase",
        compact ? "bg-muted-opaque" : "bg-muted-faint",
      )}
      style={grid.style}
    >
      {showSelection ? <span className={SIDE_BY_SIDE_CHECK_AREA_CLASS_NAME} /> : null}
      {showSegmentNumbers ? (
        <p className={cn(SIDE_BY_SIDE_INDEX_AREA_CLASS_NAME, "text-end")}>
          <Text tagName="span" size="inherit" aria-hidden="true">
            #
          </Text>
          <VisuallyHidden>
            <FormattedMessage {...sideBySideMessages.segmentNumberColumn} />
          </VisuallyHidden>
        </p>
      ) : null}
      {/* Compact's status column is a dot wide: its name stays for screen readers. */}
      <p
        className={cn(
          SIDE_BY_SIDE_STATUS_AREA_CLASS_NAME,
          compact ? "sr-only" : "hidden @3xl:block",
        )}
      >
        <FormattedMessage {...sideBySideMessages.statusColumn} />
      </p>
      {showTmMatch ? (
        <p className={cn(sideBySideMatchAreaClassName(compact), "justify-center")}>
          <FormattedMessage {...sideBySideMessages.matchColumn} />
        </p>
      ) : null}
      {/* The column is too narrow for its name in many languages. */}
      {showScreenshots ? (
        <ScreenshotsIcon
          className={cn(SIDE_BY_SIDE_SCREENSHOT_AREA_CLASS_NAME, "size-3.5 self-center")}
          role="img"
          aria-label={intl.formatMessage(sideBySideMessages.screenshotColumn)}
        />
      ) : null}
      <p className={cn(SIDE_BY_SIDE_SOURCE_AREA_CLASS_NAME, "flex items-center gap-1.5")}>
        <Text tagName="span" size="inherit">
          <FormattedMessage {...sideBySideMessages.sourceColumn} />
        </Text>
        <LocaleTag locale={sourceLocale} />
      </p>
      {compact ? <TargetSurface place="header" /> : null}
      <p
        className={cn(
          SIDE_BY_SIDE_TARGET_AREA_CLASS_NAME,
          "flex items-center gap-1.5",
          // In line with the translations, which keep this distance from the line.
          compact && "border-s border-transparent ps-(--editor-cell-px)",
        )}
      >
        <Text tagName="span" size="inherit">
          <FormattedMessage {...sideBySideMessages.translationColumn} />
        </Text>
        <LocaleTag locale={targetLocale} />
      </p>
    </div>
  );
}

/** The open file, how many strings it has, and the way to the string before and after. */
export function ContentEditorSideBySideToolbar({
  filename,
  totalCount,
  filteredWordCount,
  position,
  rowSizeMenu,
  onPrevious,
  onNext,
}: {
  filename?: string;
  totalCount: number | null;
  /** The words of the filtered list. Undefined when nothing narrows it or nobody counts them. */
  filteredWordCount?: number;
  position: number;
  /** Changes how tall the rows are. */
  rowSizeMenu?: ReactNode;
  onPrevious?: () => void;
  onNext?: () => void;
}) {
  const intl = useIntl();
  return (
    <Box
      display="flex"
      flexSize="fixed"
      alignY="center"
      spacing="1u"
      border="bottom"
      paddingX="2u"
      paddingY="1u"
    >
      {filename ? (
        <>
          <FileKindIcon path={filename} />
          <Text tagName="div" minWidth="0" size="small" weight="medium">
            <MiddleCutText>{filename}</MiddleCutText>
          </Text>
        </>
      ) : null}
      <ListSize strings={totalCount} words={filteredWordCount} leavesOutStringsWhenNarrow />
      <Box pushToEnd display="flex" flexSize="fixed" alignY="center" spacing="0.5u">
        {rowSizeMenu}
        <Button
          type="button"
          variant="outline"
          size="icon-compact"
          disabled={!onPrevious}
          onClick={onPrevious}
          aria-label={intl.formatMessage(sideBySideMessages.previousString)}
        >
          <BackIcon />
        </Button>
        <Column width="3.5rem" alignY="center">
          <Text font="mono" size="xsmall" numeric="tabular" alignment="center" tone="subtle">
            <FormattedMessage
              {...sideBySideMessages.segmentPosition}
              values={{ position, total: totalCount ?? "…" }}
            />
          </Text>
        </Column>
        <Button
          type="button"
          variant="outline"
          size="icon-compact"
          disabled={!onNext}
          onClick={onNext}
          aria-label={intl.formatMessage(sideBySideMessages.nextString)}
        >
          <ForwardIcon />
        </Button>
      </Box>
    </Box>
  );
}
