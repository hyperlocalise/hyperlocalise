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
import { useEffect } from "react";

import { Box } from "@/components/ui/layout/box";
import { SelectionResultNotice, type SelectionResult } from "@/components/ui/selection-result";
import { cn } from "@/lib/primitives/cn";

import { useContentEditorResults } from "./use-results";

/** The last row in sight has its result below the edge of the list. */
const scrollIntoSight = (element: HTMLElement | null) => {
  element?.scrollIntoView?.({ block: "nearest" });
};

function FloatingResult({
  result,
  place,
  onDismiss,
}: {
  result: SelectionResult;
  place: "string" | "page";
  onDismiss: () => void;
}) {
  return (
    <div
      ref={place === "string" ? scrollIntoSight : undefined}
      data-slot={`${place}-result`}
      className={cn(
        "done-mark-motion absolute z-30 w-max max-w-full rounded-lg bg-popover px-3 py-2 text-popover-foreground shadow-floating ring-1 ring-border",
        place === "string" ? "end-0 top-full -mt-1" : "inset-x-0 top-2 mx-auto",
      )}
    >
      <SelectionResultNotice result={result} onDismiss={onDismiss} />
    </div>
  );
}

/**
 * On a string: what was just done to it, such as splitting it or copying its link. It floats over
 * what comes after the string, so no row grows or moves. Put it in the string's own box, which has
 * to be `relative`.
 */
export const ContentEditorStringResult = observer(function ContentEditorStringResult({
  segmentId,
}: {
  segmentId: string;
}) {
  // Reads a store through methods: the React Compiler would cache their answers.
  "use no memo";
  const results = useContentEditorResults();
  useEffect(() => results.addPlace(segmentId), [results, segmentId]);

  const result = results.onString(segmentId);
  return result ? (
    <FloatingResult place="string" result={result} onDismiss={() => results.clear()} />
  ) : null;
});

/** Under the toolbar, over the list: what was done to many strings at once, or to the file. */
export const ContentEditorPageResult = observer(function ContentEditorPageResult() {
  "use no memo";
  const results = useContentEditorResults();
  useEffect(() => results.addPlace(), [results]);

  const result = results.onPage;
  return result ? (
    <Box position="relative">
      <FloatingResult place="page" result={result} onDismiss={() => results.clear()} />
    </Box>
  ) : null;
});
