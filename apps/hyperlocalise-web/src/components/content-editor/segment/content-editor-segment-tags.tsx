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
import { useIntl, type IntlShape } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/primitives/cn";
import { Text } from "@/components/ui/typography";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import { contentEditorSegmentTagsMessages as messages } from "./content-editor-segment-tags.messages";

const COMMENT_TAG_PATTERN = /^\d+ comments?$/;
const ISSUE_TAG_PATTERN = /^\d+ issues?$/;

export type ContentEditorSegmentTagKind = "type" | "comment" | "issue";

export function getSegmentTagKind(tag: string): ContentEditorSegmentTagKind {
  if (ISSUE_TAG_PATTERN.test(tag)) {
    return "issue";
  }

  if (COMMENT_TAG_PATTERN.test(tag)) {
    return "comment";
  }

  return "type";
}

/** The store writes counts as English ("3 comments"), so they are put into words again here. */
function segmentTagLabel(intl: IntlShape, tag: string, kind: ContentEditorSegmentTagKind) {
  switch (kind) {
    case "issue":
      return intl.formatMessage(messages.issues, { count: Number.parseInt(tag, 10) });
    case "comment":
      return intl.formatMessage(messages.comments, { count: Number.parseInt(tag, 10) });
    default:
      return tag;
  }
}

function segmentTagClassName(kind: ContentEditorSegmentTagKind) {
  switch (kind) {
    case "issue":
      return "border-destructive-border text-destructive";
    case "type":
      return "font-mono";
    default:
      return undefined;
  }
}

export function ContentEditorSegmentTags({
  tags,
  className,
  badgeClassName,
}: {
  tags: string[];
  className?: string;
  badgeClassName?: string;
}) {
  const intl = useIntl();

  if (tags.length === 0) {
    return null;
  }

  return (
    <div className={cn("flex flex-wrap gap-1", className)}>
      {tags.map((tag, index) => {
        const kind = getSegmentTagKind(tag);
        const label = segmentTagLabel(intl, tag, kind);

        return (
          <Tooltip whenTruncated key={`${tag}-${index}`}>
            <TooltipTrigger
              render={
                <Badge
                  variant="outline"
                  className={cn(
                    "max-w-full font-normal",
                    segmentTagClassName(kind),
                    badgeClassName,
                  )}
                />
              }
            >
              <Text tagName="span" lineClamp={1} size="inherit">
                {label}
              </Text>
            </TooltipTrigger>
            <TooltipContent>{label}</TooltipContent>
          </Tooltip>
        );
      })}
    </div>
  );
}
