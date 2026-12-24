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

import { cn } from "@/lib/primitives/cn";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import { Row } from "@/components/ui/layout/row";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export function ContentEditorSegmentKeyMeta({
  segmentKey,
  sourcePath,
  className,
  keyClassName,
  pathClassName,
  trailing,
  inline = false,
}: {
  segmentKey: string;
  sourcePath?: string | null;
  className?: string;
  keyClassName?: string;
  pathClassName?: string;
  trailing?: ReactNode;
  /** Key and path share one line; the path truncates first. */
  inline?: boolean;
}) {
  if (inline) {
    const [keyHead, keyTail] = splitKeyForMiddleTruncation(segmentKey);
    return (
      <div className={cn("flex min-w-0 items-center font-mono text-2xs", className)}>
        {/* The key wins the space; the path gives it up first. Keys that share a long prefix
            differ at the end, so the cut goes in the middle. */}
        <Tooltip whenTruncated>
          <TooltipTrigger
            render={
              <span
                // The two parts of a key keep their order in a right-to-left page.
                dir="ltr"
                className={cn("flex min-w-0 overflow-hidden text-foreground", keyClassName)}
              />
            }
          >
            {/* The head gives way first but keeps its ellipsis, so a cut key always looks cut. */}
            <span className={cn("truncate", keyTail ? "min-w-4 shrink-[1000]" : "min-w-0")}>
              {keyHead}
            </span>
            {keyTail ? (
              <Text tagName="span" minWidth="0" lineClamp={1} size="inherit">
                {keyTail}
              </Text>
            ) : null}
          </TooltipTrigger>
          <TooltipContent>{segmentKey}</TooltipContent>
        </Tooltip>
        {sourcePath ? (
          <Tooltip whenTruncated>
            <TooltipTrigger
              render={
                <span
                  className={cn(
                    "min-w-0 shrink-[1000] truncate text-muted-foreground",
                    pathClassName,
                  )}
                />
              }
            >
              <Box tagName="span" paddingX="0.75u" textTone="subtlest" aria-hidden>
                ·
              </Box>
              {sourcePath}
            </TooltipTrigger>
            <TooltipContent>{sourcePath}</TooltipContent>
          </Tooltip>
        ) : null}
      </div>
    );
  }

  return (
    <div className={cn("flex min-w-0 flex-col gap-0.5", className)}>
      <Row spacing="1u" alignX="spaceBetween" alignY="center" width="auto" minWidth="0">
        <Tooltip whenTruncated>
          <TooltipTrigger
            render={
              <p
                className={cn(
                  "min-w-0 flex-1 truncate font-mono text-2xs leading-5 text-muted-foreground",
                  keyClassName,
                )}
              />
            }
          >
            {segmentKey}
          </TooltipTrigger>
          <TooltipContent>{segmentKey}</TooltipContent>
        </Tooltip>
        {trailing}
      </Row>
      {sourcePath ? (
        <Tooltip whenTruncated>
          <TooltipTrigger
            render={
              <p
                className={cn(
                  "min-w-0 truncate font-mono text-2xs leading-4 text-subtle-foreground",
                  pathClassName,
                )}
              />
            }
          >
            {sourcePath}
          </TooltipTrigger>
          <TooltipContent>{sourcePath}</TooltipContent>
        </Tooltip>
      ) : null}
    </div>
  );
}

/** Keys this short never need cutting in the middle. */
const MIDDLE_TRUNCATION_MIN_LENGTH = 16;
/** The tail always shows at least this many characters, so keys that differ near the end differ on screen. */
const KEY_TAIL_TARGET_LENGTH = 10;
/** Past this, the tail stops at a separator and keeps only its last target-length characters. */
const KEY_TAIL_MAX_LENGTH = 20;
const KEY_SEPARATOR = /[./:]/;

/**
 * Splits a key into a head that may truncate and a tail that always shows. The tail starts at a
 * separator when one sits close enough, so `settings.notifications.channel_2.label` keeps
 * `.channel_2.label`, not just the `.label` every sibling shares.
 */
export function splitKeyForMiddleTruncation(key: string): [string, string] {
  if (key.length < MIDDLE_TRUNCATION_MIN_LENGTH) return [key, ""];
  const latestStart = key.length - KEY_TAIL_TARGET_LENGTH;
  const earliestStart = key.length - KEY_TAIL_MAX_LENGTH;
  let cut = latestStart;
  for (let index = latestStart; index >= Math.max(1, earliestStart); index -= 1) {
    if (KEY_SEPARATOR.test(key[index] ?? "")) {
      cut = index;
      break;
    }
  }
  return [key.slice(0, cut), key.slice(cut)];
}
