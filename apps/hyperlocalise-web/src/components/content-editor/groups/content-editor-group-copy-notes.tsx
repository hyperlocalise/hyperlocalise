"use client";

/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License 1.1,
 * use of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { useMemo, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { MarkdownContent } from "@/components/markdown-editor/markdown-editor";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";

import {
  copyCharacterLimit,
  groupCopiesByContextNote,
  type ContentEditorCopyNoteGroup,
} from "./content-editor-group-copies";
import { useContentEditorGrouping } from "./content-editor-grouping-context";
import { groupMessages as m } from "./content-editor-groups.messages";
import { useContentEditorGroupCopies } from "./use-content-editor-group-variants";

type MergedRowContextProps = {
  segmentId?: string;
  occurrenceCount?: number;
  locale?: string;
  /** The row's own note, shown as before while copies share it. */
  note: ReactNode;
};

/**
 * The Context section body of a merged row: each copy's key, note and character limit.
 * Copies with the same note show it once. Other rows show `note` unchanged.
 */
export function ContentEditorMergedRowContext(props: MergedRowContextProps) {
  const grouping = useContentEditorGrouping();
  if (
    grouping?.view !== "grouped" ||
    !props.segmentId ||
    !props.locale ||
    (props.occurrenceCount ?? 0) <= 1
  ) {
    return <>{props.note}</>;
  }
  return <MergedRowContextBody {...props} />;
}

function MergedRowContextBody(props: MergedRowContextProps) {
  const { copies, isLoading, isError } = useContentEditorGroupCopies(props);
  const groups = useMemo(() => (copies ? groupCopiesByContextNote(copies) : undefined), [copies]);

  if (groups && groups.length > 1) {
    return (
      <div className="space-y-3">
        <p className="text-sm leading-relaxed text-subtle-foreground">
          <FormattedMessage {...m.copiesWithDifferentNotes} values={{ count: copies!.length }} />
        </p>
        <ContentEditorGroupCopyNotes groups={groups} showNotes />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {props.note}
      {groups ? <ContentEditorGroupCopyNotes groups={groups} showNotes={false} /> : null}
      {isLoading ? (
        <div className="space-y-1.5" aria-hidden>
          <Skeleton className="h-3 w-24 rounded-full bg-skeleton" />
          <Skeleton className="h-3 w-40 rounded-full bg-skeleton" />
        </div>
      ) : null}
      {isError ? (
        <p className="text-xs text-destructive">
          <FormattedMessage {...m.copiesLoadFailed} />
        </p>
      ) : null}
    </div>
  );
}

/** Copies grouped by context note, each with its key, file and character limit. */
export function ContentEditorGroupCopyNotes({
  groups,
  showNotes,
}: {
  groups: readonly ContentEditorCopyNoteGroup[];
  /** Show each group's note; off when every copy shares the note already shown. */
  showNotes: boolean;
}) {
  const intl = useIntl();
  return (
    <ul className="space-y-3" aria-label={intl.formatMessage(m.copiesAria)}>
      {groups.map((group) => (
        <li key={group.note ?? "__no-note__"} className="space-y-1">
          {showNotes ? (
            group.note ? (
              <MarkdownContent
                value={group.note}
                contentClassName="px-0 py-0 text-sm leading-relaxed text-foreground"
              />
            ) : (
              <p className="text-sm italic text-subtle-foreground">
                <FormattedMessage {...m.noContextNote} />
              </p>
            )
          ) : null}
          <p className="text-xs font-medium text-muted-foreground">
            <FormattedMessage {...m.copiesSharingNote} values={{ count: group.copies.length }} />
          </p>
          <ul className="space-y-0.5 text-xs text-muted-foreground">
            {group.copies.map((copy) => {
              const limit = copyCharacterLimit(copy);
              return (
                <li key={copy.id} className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate font-mono text-foreground/80">{copy.key}</span>
                  <span className="truncate">{copy.sourcePath}</span>
                  {limit !== undefined ? (
                    <Badge
                      variant="outline"
                      className="ml-auto h-4 shrink-0 px-1 font-normal text-[0.625rem]"
                    >
                      <FormattedMessage {...m.copyLimit} values={{ count: limit }} />
                    </Badge>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </li>
      ))}
    </ul>
  );
}
