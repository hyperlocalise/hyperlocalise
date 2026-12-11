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

/** Sections of the Details tab that can be collapsed and jumped to. */
export type ContentEditorDetailsSectionId =
  | "tm"
  | "context"
  | "key"
  | "visual"
  | "source"
  | "agent";

/** The order the Details panel stacks its sections in. */
export const CONTENT_EDITOR_DETAILS_SECTION_ORDER = [
  "tm",
  "context",
  "agent",
  "key",
  "visual",
  "source",
] as const satisfies readonly ContentEditorDetailsSectionId[];

/** Which Details sections are collapsed, kept while moving between strings. */
export class ContentEditorDetailsSectionsStore {
  collapsed = new Set<ContentEditorDetailsSectionId>();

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
  }

  toggle(id: ContentEditorDetailsSectionId) {
    this.setCollapsed(id, !this.collapsed.has(id));
  }
}
