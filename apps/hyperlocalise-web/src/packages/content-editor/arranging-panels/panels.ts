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
import {
  EyeIcon,
  KeyboardIcon,
  ListBulletsIcon,
  PaperclipIcon,
  PencilSimpleIcon,
  RowsIcon,
  TagIcon,
  TextAaIcon,
  TranslateIcon,
  type Icon,
} from "@phosphor-icons/react";
import {
  ActivityIcon,
  CommentIcon,
  GlossariesIcon,
  GuidelineIcon,
  ProjectFilesIcon,
  QaIcon,
  QueriesIcon,
  ScreenshotsIcon,
  TranslationMemoriesIcon,
} from "@/components/ui/app-icons";
import type { MessageDescriptor } from "react-intl";

import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";

import type { ContentEditorFileViewFamily } from "@/packages/content-editor/showing-files/file-family";
import type { ContentEditorDetailsSectionId } from "@/packages/content-editor/describing-keys/details-sections-store";
import { contentEditorViewTitleMessages as titles } from "./panels.messages";

/** Every panel the content editor can show. Details tool ids match the Details section ids. */
export type ContentEditorViewId =
  | "files"
  | "reference-files"
  | "strings"
  | "segment"
  | "grid"
  | "multilingual"
  | "file-preview"
  | "how-translated"
  | "qa"
  | "comments"
  | "queries"
  | "glossary"
  | "guideline"
  | "style-guide"
  | "unicode"
  | "activity"
  | ContentEditorDetailsSectionId;

/** Surfaces are where you translate and live in the centre; tools can dock anywhere. */
export type ContentEditorViewKind = "surface" | "tool";

/** The places around the centre a view can live in. */
export type ContentEditorViewSlot = "left" | "right" | "top" | "bottom" | "center";

export type ContentEditorViewAvailabilityContext = {
  fileFamily: ContentEditorFileViewFamily;
  /**
   * Whether the open string's project lets its source text be edited, and you may. Unset
   * where the caller can't tell, which keeps the Source text panel available.
   */
  canEditSourceText?: boolean;
  /**
   * Whether you can see queries about the project's strings. Unset where the caller can't tell,
   * which keeps the Queries panel available.
   */
  hasQueries?: boolean;
  /**
   * Whether we know how the project's translations were made, which a connected TMS doesn't tell.
   * Unset where the caller can't tell, which keeps the How it was translated panel available.
   */
  knowsHowTranslated?: boolean;
  /**
   * What the project's plan has to read beside a translation: its guidelines, or the style guide
   * alone. Unset where the caller can't tell, which keeps the Guideline panel available.
   */
  guidance?: "guideline" | "style-guide" | "none";
  /** Whether the editor was opened from a job that has files to read, such as a brief. */
  hasReferenceFiles?: boolean;
};

export type ContentEditorViewDefinition = {
  id: ContentEditorViewId;
  title: MessageDescriptor;
  icon: Icon;
  kind: ContentEditorViewKind;
  /** False shows "Not available for this file" in place of the view; the view is never removed. */
  availableFor: (context: ContentEditorViewAvailabilityContext) => boolean;
  singleton: boolean;
  /** Where the view goes when it is shown and has no place yet. */
  defaultSlot: ContentEditorViewSlot;
};

const always = () => true;

/** Images and videos have no text to edit, so text-only tools don't apply to them. */
function hasEditableText({ fileFamily }: ContentEditorViewAvailabilityContext) {
  return fileFamily !== "image" && fileFamily !== "video";
}

export const CONTENT_EDITOR_VIEWS = [
  {
    id: "files",
    title: titles.files,
    icon: ProjectFilesIcon,
    kind: "tool",
    availableFor: always,
    singleton: true,
    defaultSlot: "left",
  },
  {
    id: "reference-files",
    title: titles.referenceFiles,
    icon: PaperclipIcon,
    kind: "tool",
    availableFor: ({ hasReferenceFiles }) => hasReferenceFiles === true,
    singleton: true,
    // The panels on the right follow the open string; these files are about the whole job.
    defaultSlot: "left",
  },
  {
    id: "strings",
    title: titles.strings,
    icon: ListBulletsIcon,
    kind: "tool",
    availableFor: always,
    singleton: true,
    defaultSlot: "left",
  },
  {
    id: "segment",
    title: titles.segment,
    icon: PencilSimpleIcon,
    kind: "surface",
    availableFor: always,
    singleton: true,
    defaultSlot: "center",
  },
  {
    id: "grid",
    title: titles.grid,
    icon: RowsIcon,
    kind: "surface",
    availableFor: always,
    singleton: true,
    defaultSlot: "center",
  },
  {
    id: "multilingual",
    title: titles.multilingual,
    icon: TranslateIcon,
    kind: "surface",
    availableFor: always,
    singleton: true,
    defaultSlot: "center",
  },
  {
    id: "file-preview",
    title: titles.filePreview,
    icon: EyeIcon,
    kind: "surface",
    availableFor: always,
    singleton: true,
    defaultSlot: "center",
  },
  {
    id: "tm",
    title: titles.tm,
    icon: TranslationMemoriesIcon,
    kind: "tool",
    availableFor: always,
    singleton: true,
    defaultSlot: "right",
  },
  {
    id: "how-translated",
    title: titles.howTranslated,
    icon: UnicornIcon,
    kind: "tool",
    availableFor: (context) => hasEditableText(context) && context.knowsHowTranslated !== false,
    singleton: true,
    defaultSlot: "right",
  },
  {
    id: "key",
    title: titles.key,
    icon: TagIcon,
    kind: "tool",
    availableFor: always,
    singleton: true,
    defaultSlot: "right",
  },
  {
    id: "visual",
    title: titles.visual,
    icon: ScreenshotsIcon,
    kind: "tool",
    availableFor: always,
    singleton: true,
    defaultSlot: "right",
  },
  {
    id: "source",
    title: titles.source,
    icon: TextAaIcon,
    kind: "tool",
    // The panel only edits the source, so it shows only where that is allowed.
    availableFor: (context) => hasEditableText(context) && context.canEditSourceText !== false,
    singleton: true,
    defaultSlot: "right",
  },
  {
    id: "qa",
    title: titles.qa,
    icon: QaIcon,
    kind: "tool",
    availableFor: always,
    singleton: true,
    defaultSlot: "right",
  },
  {
    id: "comments",
    title: titles.comments,
    icon: CommentIcon,
    kind: "tool",
    availableFor: always,
    singleton: true,
    defaultSlot: "right",
  },
  {
    id: "queries",
    title: titles.queries,
    icon: QueriesIcon,
    kind: "tool",
    availableFor: ({ hasQueries }) => hasQueries !== false,
    singleton: true,
    defaultSlot: "right",
  },
  {
    id: "glossary",
    title: titles.glossary,
    icon: GlossariesIcon,
    kind: "tool",
    availableFor: hasEditableText,
    singleton: true,
    defaultSlot: "right",
  },
  {
    id: "guideline",
    title: titles.guideline,
    icon: GuidelineIcon,
    kind: "tool",
    availableFor: ({ guidance = "guideline" }) => guidance === "guideline",
    singleton: true,
    defaultSlot: "right",
  },
  {
    id: "style-guide",
    title: titles.styleGuide,
    icon: GuidelineIcon,
    kind: "tool",
    availableFor: ({ guidance }) => guidance === "style-guide",
    singleton: true,
    defaultSlot: "right",
  },
  {
    id: "unicode",
    title: titles.unicode,
    icon: KeyboardIcon,
    kind: "tool",
    availableFor: hasEditableText,
    singleton: true,
    defaultSlot: "right",
  },
  {
    id: "activity",
    title: titles.activity,
    icon: ActivityIcon,
    kind: "tool",
    availableFor: always,
    singleton: true,
    defaultSlot: "right",
  },
] as const satisfies readonly ContentEditorViewDefinition[];

const VIEWS_BY_ID = new Map<ContentEditorViewId, ContentEditorViewDefinition>(
  CONTENT_EDITOR_VIEWS.map((view) => [view.id, view]),
);

export function getContentEditorView(id: ContentEditorViewId): ContentEditorViewDefinition {
  const view = VIEWS_BY_ID.get(id);
  if (!view) {
    throw new Error(`Unknown content editor view: ${id}`);
  }
  return view;
}
