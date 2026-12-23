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
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/primitives/cn";
import { Text } from "@/components/ui/typography";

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
  if (tags.length === 0) {
    return null;
  }

  return (
    <div className={cn("flex flex-wrap gap-1", className)}>
      {tags.map((tag, index) => {
        const kind = getSegmentTagKind(tag);

        return (
          <Badge
            key={`${tag}-${index}`}
            variant="outline"
            title={tag}
            className={cn("max-w-full font-normal", segmentTagClassName(kind), badgeClassName)}
          >
            <Text tagName="span" lineClamp={1} size="inherit">
              {tag}
            </Text>
          </Badge>
        );
      })}
    </div>
  );
}
