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
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

const END_LENGTH = 14;
const SHORTEST_CUT = 32;

/**
 * A file name, path or email address on one line. When there is no room it is cut in the middle, so
 * that the end, which often tells two of them apart, still shows. Pointing at it shows all of it.
 */
export function MiddleCutText({ children: text }: { children: string }) {
  const cutAt = text.length < SHORTEST_CUT ? text.length : text.length - END_LENGTH;
  return (
    <Tooltip whenTruncated>
      <TooltipTrigger
        render={
          // Read left to right in every language, or the parts would trade places.
          <span dir="ltr" data-slot="middle-cut-text" className="flex min-w-0" />
        }
      >
        <span className="truncate whitespace-pre">{text.slice(0, cutAt)}</span>
        {cutAt < text.length ? (
          <span className="shrink-0 whitespace-pre">{text.slice(cutAt)}</span>
        ) : null}
      </TooltipTrigger>
      <TooltipContent>{text}</TooltipContent>
    </Tooltip>
  );
}
