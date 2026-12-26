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
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useIntl } from "react-intl";

import { cn } from "@/lib/primitives/cn";
import { Box } from "@/components/ui/layout/box";

import { ContentEditorConflictNotice } from "./conflict-notice";
import type { ContentEditorLiveEditing } from "./live-editing";
import { useContentEditorLiveEditing } from "./live-editing";
import { PresenceEditedContext } from "./presence-edited";
import { ContentEditorPresenceMarker } from "./presence-marker";
import { contentEditorPresenceMessages as messages } from "./presence.messages";
import { usePresenceNames } from "./use-presence-names";

export type PresenceDocument = {
  fileId: string;
  /** Someone who only reads the document cannot overwrite anything, so is not warned. */
  canEdit: boolean;
  /** Its strings are saved one by one, rather than the whole file at once. */
  savesStrings: boolean;
};

type FieldProps = {
  /** The strings the input saves to: more than one when identical strings are merged. */
  segmentIds: readonly string[];
  targetLocale: string;
  /** For an image or video, which has no text input: being open counts as being on it. */
  isOpen?: boolean;
  /** Fills a whole panel, whose header says who else is there. */
  isPane?: boolean;
  /**
   * For a document edited as a whole. People anywhere in the file count, not only those on the same
   * string, and its editor says when it was changed with `useReportPresenceEdited`.
   */
  document?: PresenceDocument;
  /**
   * What it says under the input: that others are writing there, and what became of the person's
   * text. "none" is for a row with its own `ContentEditorRowNotes`, which never make it grow.
   */
  notes?: "all" | "writers" | "none";
  className?: string;
  children: ReactNode;
};

/** Without live sync, only says when the server refused a save because someone saved first. */
export function ContentEditorPresenceField(props: FieldProps) {
  const liveSync = useContentEditorLiveEditing();
  if (liveSync) return <LiveField {...props} liveSync={liveSync} />;
  return (
    <>
      {props.children}
      {(props.notes ?? "all") === "all" ? (
        <ContentEditorConflictNotice
          segmentIds={props.segmentIds}
          targetLocale={props.targetLocale}
        />
      ) : null}
    </>
  );
}

/**
 * Goes around every translation input. It tells the others when this person is in it, marks who
 * else is, and warns when both are editing or when someone else changed the string first. It never
 * stops anyone from typing.
 */
const LiveField = observer(function LiveField({
  segmentIds,
  targetLocale,
  isOpen = false,
  isPane = false,
  document: openDocument,
  notes = "all",
  className,
  children,
  liveSync,
}: FieldProps & { liveSync: ContentEditorLiveEditing }) {
  // Reads the store through a method: the React Compiler would cache its answer.
  "use no memo";
  const intl = useIntl();
  const { namesOf } = usePresenceNames();
  const fieldRef = useRef<HTMLDivElement>(null);
  const isEditing = useRef(false);
  /** The document the person has changed. Moving about in it does not undo that. */
  const editedFileId = useRef<string | null>(null);
  const [isFocused, setIsFocused] = useState(false);
  const segmentKey = segmentIds.join("\0");

  const hasFocus = () => isOpen || Boolean(fieldRef.current?.contains(document.activeElement));
  const report = (editing: boolean) => {
    isEditing.current = editing;
    if (fieldRef.current) {
      liveSync.focusString(fieldRef.current, { segmentIds, targetLocale, editing });
    }
  };
  const reportArrival = () =>
    report(openDocument !== undefined && editedFileId.current === openDocument.fileId);
  const reportEditedRef = useRef(() => {});
  reportEditedRef.current = () => {
    if (!openDocument) return;
    const isNew = editedFileId.current !== openDocument.fileId;
    editedFileId.current = openDocument.fileId;
    if (isNew) report(true);
  };
  const reportEdited = useCallback(() => reportEditedRef.current(), []);

  // The same field can move to another string. An input removed while focused sends no blur.
  useEffect(() => {
    const field = fieldRef.current;
    if (!field) return;
    const focused = hasFocus();
    setIsFocused(focused);
    if (focused) reportArrival();
    return () => liveSync.leaveString(field);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `segmentKey` stands for the ids
  }, [liveSync, segmentKey, targetLocale]);

  const others = openDocument
    ? openDocument.canEdit
      ? liveSync.presence.peopleInFile(openDocument.fileId, targetLocale)
      : []
    : liveSync.presence.peopleOn(segmentIds, targetLocale);
  const editors = isFocused ? others.filter((person) => person.editing) : [];
  const warning = !openDocument
    ? messages.alsoEditing
    : openDocument.savesStrings
      ? messages.alsoEditingDocument
      : messages.alsoEditingWholeFile;

  return (
    <div
      ref={fieldRef}
      className={className}
      onFocus={() => {
        if (isFocused && !isOpen) return;
        setIsFocused(true);
        reportArrival();
      }}
      onBlur={(event) => {
        // Switching to another window leaves the caret here, and so the person.
        if (event.currentTarget.contains(event.relatedTarget as Node | null) || hasFocus()) return;
        setIsFocused(false);
        liveSync.leaveString(event.currentTarget);
      }}
      onInput={() => {
        if (!openDocument && !isEditing.current) report(true);
      }}
    >
      {isPane ? (
        <Box display="flex" flexDirection="column" flexSize="fill" minHeight="0">
          <PresenceEditedContext.Provider value={reportEdited}>
            {children}
          </PresenceEditedContext.Provider>
        </Box>
      ) : (
        <Box position="relative">
          {children}
          <ContentEditorPresenceMarker
            segmentIds={segmentIds}
            targetLocale={targetLocale}
            isInput
          />
        </Box>
      )}
      {notes === "all" ? (
        <ContentEditorConflictNotice segmentIds={segmentIds} targetLocale={targetLocale} />
      ) : null}
      {/* Mounted with the focus, before it has anything to say, so that it is read out. */}
      {isFocused && notes !== "none" ? (
        <p
          role="status"
          className={cn(
            "text-xs text-pretty text-warning",
            editors.length > 0 &&
              (openDocument ? "border-t border-border-faint px-4 py-2" : "mt-3"),
          )}
        >
          {editors.length > 0
            ? intl.formatMessage(warning, {
                names: namesOf(editors),
                count: editors.length,
              })
            : null}
        </p>
      ) : null}
    </div>
  );
});
