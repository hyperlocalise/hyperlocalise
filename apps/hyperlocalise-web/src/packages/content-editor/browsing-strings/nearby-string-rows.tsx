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
import { ArrowSquareOutIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { SearchMatchProvider } from "@/components/ui/search-match";
import { Text } from "@/components/ui/typography";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { contentLang } from "@/lib/i18n/content-language";
import { cn } from "@/lib/primitives/cn";
import {
  SIDE_BY_SIDE_SOURCE_AREA_CLASS_NAME,
  SIDE_BY_SIDE_STATUS_AREA_CLASS_NAME,
  SIDE_BY_SIDE_TARGET_AREA_CLASS_NAME,
  sideBySideGrid,
} from "@/packages/content-editor/editing-side-by-side/columns";
import { ContentEditorHiddenStringBadge } from "@/packages/strings/describing-strings/hidden-string-badge";
import { SegmentStatusMark } from "@/packages/strings/describing-strings/string-status";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";
import { MessageText } from "@/packages/strings/showing-messages/message-text";

import type { NearbyString, NearbyStrings } from "./nearby-strings";
import { nearbyStringsMessages as messages } from "./nearby-strings.messages";
import type { ContentEditorDensity } from "./row-density";

/** Marks strings shown for context. A click on one never selects the string that it is beside. */
export const NEARBY_STRINGS_ATTRIBUTE = "data-nearby-strings";

/** Centres the status mark on the first line of the text. */
const MARK_CLASS_NAME = "h-(--editor-line-height) shrink-0 items-center";

/**
 * The strings just before or after a string of a filtered list, greyed, to read only. They are not
 * strings of the list: they have no tick box or menu, and nothing counts or changes them.
 */
export function NearbyStringRows({
  side,
  strings,
  segment,
  linkTo,
  inTabOrder,
  density,
  columns,
}: {
  side: "before" | "after";
  strings: readonly NearbyString[];
  /** The string of the list that they are beside. They share its file and languages. */
  segment: ContentEditorSegment;
  linkTo?: NearbyStrings["linkTo"];
  /** False beside rows that are not open, so that Tab goes from translation to translation. */
  inTabOrder: boolean;
  density: ContentEditorDensity;
  /** The columns of the side-by-side list, to line up with its rows. Left out in a narrow list. */
  columns?: { selection: boolean; index: boolean; match: boolean; screenshot: boolean };
}) {
  const intl = useIntl();
  if (strings.length === 0) return null;
  const compact = density === "compact";
  const grid = columns ? sideBySideGrid({ compact, ...columns }) : null;
  const lines = compact || !grid ? 1 : 2;
  return (
    // oxlint-disable-next-line hyperlocalise/no-raw-html -- a named group that the list's gestures skip
    <div
      role="group"
      aria-label={intl.formatMessage(messages[side], { key: segment.pluralBase ?? segment.key })}
      className={cn(grid && "border-b border-border bg-muted-faint")}
      {...{ [NEARBY_STRINGS_ATTRIBUTE]: side }}
    >
      {strings.map((nearby) => {
        const status = <SegmentStatusMark status={nearby.status} />;
        const source = (
          <>
            <NearbyText
              text={nearby.sourceText}
              locale={segment.sourceLocale}
              placeholderPatterns={segment.placeholderPatterns}
              lines={lines}
            />
            {nearby.isHidden ? <ContentEditorHiddenStringBadge size="sm" /> : null}
          </>
        );
        const target = nearby.targetText.trim() ? (
          <NearbyText
            text={nearby.targetText}
            locale={segment.targetLocale}
            placeholderPatterns={segment.placeholderPatterns}
            lines={lines}
          />
        ) : (
          <Text size="editor" tone="subtlest" fontStyle="italic" flexSize="grow" lineClamp={1}>
            <FormattedMessage {...messages.notTranslated} />
          </Text>
        );
        const link = linkTo ? (
          <NearbyStringLink nearby={nearby} href={linkTo(nearby)} inTabOrder={inTabOrder} />
        ) : null;
        if (!grid) {
          return (
            <Box key={nearby.id} display="flex" spacing="1.5u" paddingX="1u" paddingY="0.5u">
              {/* As wide as the number of a string, so that the texts line up. */}
              <Cell className={cn(MARK_CLASS_NAME, "w-5")}>{status}</Cell>
              <Box minWidth="0" flexSize="grow">
                <Box display="flex" spacing="1u">
                  {source}
                </Box>
                {target}
              </Box>
              {link}
            </Box>
          );
        }
        return (
          // oxlint-disable-next-line hyperlocalise/no-raw-html -- has the columns of the list's rows
          <div
            key={nearby.id}
            className={cn(grid.className, "px-(--editor-cell-px) py-0.5")}
            style={grid.style}
          >
            <Cell
              className={cn(
                SIDE_BY_SIDE_STATUS_AREA_CLASS_NAME,
                MARK_CLASS_NAME,
                !compact && "hidden @3xl:flex",
              )}
            >
              {status}
            </Cell>
            <Cell className={cn(SIDE_BY_SIDE_SOURCE_AREA_CLASS_NAME, !compact && "@3xl:px-3")}>
              {/* A narrow Comfortable row has its status on a line above, too much for context. */}
              {compact ? null : (
                <Cell className={cn(MARK_CLASS_NAME, "@3xl:hidden")}>{status}</Cell>
              )}
              {source}
            </Cell>
            <Cell
              className={cn(
                SIDE_BY_SIDE_TARGET_AREA_CLASS_NAME,
                compact ? "border-s border-border-faint ps-(--editor-cell-px)" : "ps-3",
              )}
            >
              {target}
              {link}
            </Cell>
          </div>
        );
      })}
    </div>
  );
}

/** A place in a row, such as the cell under a column of the side-by-side list. */
function Cell({ className, children }: { className: string; children: ReactNode }) {
  return (
    // oxlint-disable-next-line hyperlocalise/no-raw-html -- its place is a named grid area
    <div className={cn("flex items-start gap-2", className)}>{children}</div>
  );
}

function NearbyText({
  text,
  locale,
  placeholderPatterns,
  lines,
}: {
  text: string;
  locale: string;
  placeholderPatterns?: string[];
  lines: number;
}) {
  return (
    <Text
      size="editor"
      tone="subtlest"
      flexSize="grow"
      minWidth="0"
      breakBehavior="word"
      lineClamp={lines}
      lang={contentLang(locale)}
      dir="auto"
    >
      {/* Only the results of the search are marked, not the strings around them. */}
      <SearchMatchProvider matcher={null}>
        <MessageText text={text} placeholderPatterns={placeholderPatterns} />
      </SearchMatchProvider>
    </Text>
  );
}

function NearbyStringLink({
  nearby,
  href,
  inTabOrder,
}: {
  nearby: NearbyString;
  href: string;
  inTabOrder: boolean;
}) {
  const intl = useIntl();
  const label = intl.formatMessage(messages.open, { key: nearby.key });
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={label}
            tabIndex={inTabOrder ? undefined : -1}
            className="inline-flex size-5 shrink-0 items-center justify-center rounded-sm text-subtle-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
          />
        }
      >
        <ArrowSquareOutIcon aria-hidden className="size-3.5 rtl:-scale-x-100" />
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
