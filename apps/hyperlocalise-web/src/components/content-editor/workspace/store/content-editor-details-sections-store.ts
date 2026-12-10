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
import { makeAutoObservable } from "mobx";

import {
  readBrowserLocalStorageItem,
  writeBrowserLocalStorageItem,
} from "@/lib/primitives/browser-local-storage/browser-local-storage";

/** Sections of the Details tab that can be collapsed and jumped to. */
export type ContentEditorDetailsSectionId =
  | "tm"
  | "context"
  | "key"
  | "visual"
  | "source"
  | "limit"
  | "agent";

/** The order the Details panel stacks its sections in. */
export const CONTENT_EDITOR_DETAILS_SECTION_ORDER = [
  "tm",
  "context",
  "agent",
  "key",
  "visual",
  "source",
  "limit",
] as const satisfies readonly ContentEditorDetailsSectionId[];

export const CAT_DETAILS_COLLAPSED_SECTIONS_STORAGE_KEY =
  "content-editor-details-collapsed-sections:v1";

const SECTION_IDS = new Set<ContentEditorDetailsSectionId>([
  "tm",
  "context",
  "key",
  "visual",
  "source",
  "limit",
  "agent",
]);

export function readCollapsedDetailsSections(): ContentEditorDetailsSectionId[] {
  const raw = readBrowserLocalStorageItem(CAT_DETAILS_COLLAPSED_SECTIONS_STORAGE_KEY);
  if (!raw) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter((value): value is ContentEditorDetailsSectionId =>
      SECTION_IDS.has(value as ContentEditorDetailsSectionId),
    );
  } catch {
    return [];
  }
}

/** Which Details sections are collapsed, remembered in this browser across strings and visits. */
export class ContentEditorDetailsSectionsStore {
  collapsed = new Set<ContentEditorDetailsSectionId>(readCollapsedDetailsSections());

  constructor() {
    makeAutoObservable(this, {}, { autoBind: true });
  }

  isCollapsed(id: ContentEditorDetailsSectionId) {
    return this.collapsed.has(id);
  }

  setCollapsed(id: ContentEditorDetailsSectionId, collapsed: boolean) {
    if (this.collapsed.has(id) === collapsed) {
      return;
    }
    if (collapsed) {
      this.collapsed.add(id);
    } else {
      this.collapsed.delete(id);
    }
    writeBrowserLocalStorageItem(
      CAT_DETAILS_COLLAPSED_SECTIONS_STORAGE_KEY,
      JSON.stringify([...this.collapsed]),
    );
  }

  toggle(id: ContentEditorDetailsSectionId) {
    this.setCollapsed(id, !this.collapsed.has(id));
  }
}
