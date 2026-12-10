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
import type { ComponentType } from "react";
import type { MessageDescriptor } from "react-intl";
import {
  BookOpenIcon,
  ChatCircleTextIcon,
  ClockCounterClockwiseIcon,
  DatabaseIcon,
  EyeIcon,
  FileIcon,
  FolderSimpleIcon,
  ImagesIcon,
  KeyboardIcon,
  ListBulletsIcon,
  ListChecksIcon,
  ListMagnifyingGlassIcon,
  PencilSimpleLineIcon,
  RowsIcon,
  TagIcon,
  TextAaIcon,
  TextTIcon,
  TranslateIcon,
  type Icon,
} from "@phosphor-icons/react";

import type { ContentEditorFileViewFamily } from "../content-editor-file-view-capabilities";
import type { ContentEditorWorkspacePersona } from "../content-editor-workspace-persona";
import type { ContentEditorDetailsSectionId } from "../store/content-editor-details-sections-store";
import { contentEditorViewTitleMessages as titles } from "./content-editor-view-registry.messages";

/** Every panel the content editor can show. Details tool ids match the Details section ids. */
export type ContentEditorViewId =
  | "files"
  | "strings"
  | "segment"
  | "grid"
  | "multilingual"
  | "file-preview"
  | "qa"
  | "comments"
  | "glossary"
  | "unicode"
  | "activity"
  | ContentEditorDetailsSectionId;

/** Surfaces are where you translate and live in the centre; tools can dock anywhere. */
export type ContentEditorViewKind = "surface" | "tool";

/** The places around the centre a view can live in. */
export type ContentEditorViewSlot = "left" | "right" | "top" | "bottom" | "center";

export type ContentEditorViewAvailabilityContext = {
  fileFamily: ContentEditorFileViewFamily;
  persona?: ContentEditorWorkspacePersona;
};

/** A view module default-exports a component that takes no props and reads the stores. */
export type ContentEditorViewModule = { default: ComponentType };

export type ContentEditorViewDefinition = {
  id: ContentEditorViewId;
  title: MessageDescriptor;
  icon: Icon;
  kind: ContentEditorViewKind;
  load: () => Promise<ContentEditorViewModule>;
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
    icon: FolderSimpleIcon,
    kind: "tool",
    load: () => import("./surfaces/content-editor-files-view"),
    availableFor: always,
    singleton: true,
    defaultSlot: "left",
  },
  {
    id: "strings",
    title: titles.strings,
    icon: ListBulletsIcon,
    kind: "tool",
    load: () => import("./surfaces/content-editor-strings-view"),
    availableFor: always,
    singleton: true,
    defaultSlot: "left",
  },
  {
    id: "segment",
    title: titles.segment,
    icon: PencilSimpleLineIcon,
    kind: "surface",
    load: () => import("./surfaces/content-editor-segment-view"),
    availableFor: always,
    singleton: true,
    defaultSlot: "center",
  },
  {
    id: "grid",
    title: titles.grid,
    icon: RowsIcon,
    kind: "surface",
    load: () => import("./surfaces/content-editor-grid-view"),
    availableFor: always,
    singleton: true,
    defaultSlot: "center",
  },
  {
    id: "multilingual",
    title: titles.multilingual,
    icon: TranslateIcon,
    kind: "surface",
    load: () => import("./surfaces/content-editor-multilingual-view"),
    availableFor: always,
    singleton: true,
    defaultSlot: "center",
  },
  {
    id: "file-preview",
    title: titles.filePreview,
    icon: EyeIcon,
    kind: "surface",
    load: () => import("./surfaces/content-editor-file-preview-view"),
    availableFor: always,
    singleton: true,
    defaultSlot: "center",
  },
  {
    id: "tm",
    title: titles.tm,
    icon: DatabaseIcon,
    kind: "tool",
    load: () => import("./tools/content-editor-tm-view"),
    availableFor: always,
    singleton: true,
    defaultSlot: "right",
  },
  {
    id: "context",
    title: titles.context,
    icon: FileIcon,
    kind: "tool",
    load: () => import("./tools/content-editor-context-view"),
    availableFor: always,
    singleton: true,
    defaultSlot: "top",
  },
  {
    id: "key",
    title: titles.key,
    icon: TagIcon,
    kind: "tool",
    load: () => import("./tools/content-editor-key-view"),
    availableFor: always,
    singleton: true,
    defaultSlot: "right",
  },
  {
    id: "visual",
    title: titles.visual,
    icon: ImagesIcon,
    kind: "tool",
    load: () => import("./tools/content-editor-visual-view"),
    availableFor: always,
    singleton: true,
    defaultSlot: "right",
  },
  {
    id: "source",
    title: titles.source,
    icon: TextAaIcon,
    kind: "tool",
    load: () => import("./tools/content-editor-source-view"),
    availableFor: hasEditableText,
    singleton: true,
    defaultSlot: "right",
  },
  {
    id: "limit",
    title: titles.limit,
    icon: TextTIcon,
    kind: "tool",
    load: () => import("./tools/content-editor-limit-view"),
    availableFor: hasEditableText,
    singleton: true,
    defaultSlot: "right",
  },
  {
    id: "agent",
    title: titles.agent,
    icon: ListMagnifyingGlassIcon,
    kind: "tool",
    load: () => import("./tools/content-editor-agent-view"),
    availableFor: always,
    singleton: true,
    defaultSlot: "right",
  },
  {
    id: "qa",
    title: titles.qa,
    icon: ListChecksIcon,
    kind: "tool",
    load: () => import("./tools/content-editor-qa-view"),
    availableFor: always,
    singleton: true,
    defaultSlot: "right",
  },
  {
    id: "comments",
    title: titles.comments,
    icon: ChatCircleTextIcon,
    kind: "tool",
    load: () => import("./tools/content-editor-comments-view"),
    availableFor: always,
    singleton: true,
    defaultSlot: "right",
  },
  {
    id: "glossary",
    title: titles.glossary,
    icon: BookOpenIcon,
    kind: "tool",
    load: () => import("./tools/content-editor-glossary-view"),
    availableFor: hasEditableText,
    singleton: true,
    defaultSlot: "right",
  },
  {
    id: "unicode",
    title: titles.unicode,
    icon: KeyboardIcon,
    kind: "tool",
    load: () => import("./tools/content-editor-unicode-view"),
    availableFor: hasEditableText,
    singleton: true,
    defaultSlot: "right",
  },
  {
    id: "activity",
    title: titles.activity,
    icon: ClockCounterClockwiseIcon,
    kind: "tool",
    load: () => import("./tools/content-editor-activity-view"),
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
