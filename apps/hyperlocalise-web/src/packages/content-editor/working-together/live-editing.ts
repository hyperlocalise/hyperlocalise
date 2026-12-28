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
import { createContext, useContext, useEffect } from "react";

import type { ContentEditorFormatCheck } from "@/packages/strings/describing-strings/string-types";

import type {
  ContentEditorCell,
  ContentEditorCellNotice,
  ContentEditorConflictsStore,
} from "./conflicts-store";
import type { ContentEditorPresenceStore } from "./presence-store";
import type { ContentEditorSourceChange } from "./typed-over";

/** The editor's unsaved text. A row that has some keeps the translation it was typed over. */
export type ContentEditorLiveDrafts = {
  isDirty: (segmentId: string, targetLocale: string) => boolean;
  /** Calls back when a row stops being dirty. */
  subscribe: (listener: () => void) => () => void;
  /**
   * Puts text the server refused back as unsaved text, unless the person has typed something
   * newer. Returns whether an input holds it now.
   */
  restore?: (refused: {
    sourcePath: string;
    targetLocale: string;
    segmentId: string;
    text: string;
    /** The server's text, which the row shows without it. */
    savedText: string;
  }) => boolean;
  /** The unsaved text of a string, or undefined when it has none. */
  unsavedText?: (cell: ContentEditorCell) => string | undefined;
  /** The saved text that a string's unsaved text was typed over. */
  typedOverText?: (cell: ContentEditorCell) => string | undefined;
  /** The source text the list shows for a string now. */
  sourceText?: (segmentId: string) => string | undefined;
  /** The checks the editor shows for a string, for a save that has to pass them. */
  reportedChecks?: (cell: ContentEditorCell) => readonly ContentEditorFormatCheck[] | undefined;
  /** Drops unsaved text, so that the row shows `savedText`, the translation in the cache. */
  discard?: (cell: ContentEditorCell & { savedText: string }) => void;
};

/** Where this person's caret is. */
export type ContentEditorStringFocus = {
  segmentIds: readonly string[];
  targetLocale: string;
  editing: boolean;
};

/** What the app's live connection to the other people in a file does for this package. */
export interface ContentEditorLiveEditing {
  /** Who else is in the open files. */
  readonly presence: ContentEditorPresenceStore;
  readonly edits: {
    readonly conflicts: ContentEditorConflictsStore;
    /** Whether an edit to one of the strings waits in this browser, because nothing gets through. */
    isKeptHere(segmentIds: readonly string[], targetLocale: string): boolean;
  };
  /** Tells the others which string this person is on. `field` stands for the input. */
  focusString(field: object, focus: ContentEditorStringFocus): void;
  leaveString(field: object): void;
  /** Saves the person's text over someone else's. Returns whether it was kept. */
  keepMine(notice: ContentEditorCellNotice): Promise<boolean>;
  /** Drops the person's text for the one someone else saved. */
  takeTheirs(notice: ContentEditorCellNotice): void;
  /**
   * The person's text fits the changed source. Saves it again when a save was refused for that
   * change, and returns whether it was kept.
   */
  keepOverSource(change: ContentEditorSourceChange): Promise<boolean>;
  /** Follows other languages live too, while they are on screen. */
  showLocales(targetLocales: readonly string[]): void;
}

export const ContentEditorLiveEditingContext = createContext<ContentEditorLiveEditing | null>(null);

/** Null where the editor isn't connected live. */
export const useContentEditorLiveEditing = () => useContext(ContentEditorLiveEditingContext);

/** Keeps these languages of the open list live while the component that shows them is mounted. */
export function useContentEditorLiveLocales(targetLocales: readonly string[]) {
  const liveEditing = useContentEditorLiveEditing();
  const key = targetLocales.join("\0");
  useEffect(() => {
    liveEditing?.showLocales(key ? key.split("\0") : []);
  }, [liveEditing, key]);
  useEffect(() => () => liveEditing?.showLocales([]), [liveEditing]);
}
