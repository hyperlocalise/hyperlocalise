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
import { reaction, type IReactionDisposer } from "mobx";

import type {
  ContentEditorWorkspaceOrchestrator,
  WorkspaceControllerLifecycle,
} from "../content-editor-workspace-orchestrator";
import type { ContentEditorViewId } from "../views/content-editor-view-registry";
import {
  CONTENT_EDITOR_LAYOUT_LOCKED_STORAGE_KEY,
  contentEditorLayoutHiddenStorageKey,
  contentEditorLayoutStorageKey,
  type ContentEditorLayoutFamily,
  type ContentEditorLayoutModel,
} from "../views/content-editor-workspace-layout-model";

export type ContentEditorLayoutPersistenceWorkspace = Pick<
  ContentEditorWorkspaceOrchestrator,
  "layout"
>;

export type ContentEditorLayoutStorage = Pick<Storage, "setItem">;

export const CONTENT_EDITOR_LAYOUT_SAVE_DEBOUNCE_MS = 500;

function browserStorage(): ContentEditorLayoutStorage | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

type PendingLayout = {
  model: ContentEditorLayoutModel;
  hiddenViews: readonly ContentEditorViewId[];
};

/**
 * Saves each family's layout, and the panels it hides, to local storage a short while
 * after it last changed, and Lock layout as soon as it changes. Reading goes through the
 * layout store, which normalizes whatever was saved.
 */
export class ContentEditorLayoutPersistenceController implements WorkspaceControllerLifecycle {
  private disposers: IReactionDisposer[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly pending = new Map<ContentEditorLayoutFamily, PendingLayout>();

  constructor(
    private readonly workspace: ContentEditorLayoutPersistenceWorkspace,
    private readonly options: {
      storage?: ContentEditorLayoutStorage | null;
      debounceMs?: number;
    } = {},
  ) {}

  start() {
    this.disposeReactions();
    this.disposers = [
      reaction(
        () => this.workspace.layout.revision,
        () => {
          const { family, model, hiddenViews } = this.workspace.layout;
          if (!family || !model) {
            return;
          }
          this.pending.set(family, { model, hiddenViews: [...hiddenViews] });
          this.schedule();
        },
      ),
      reaction(
        () => this.workspace.layout.locked,
        (locked) => this.write(CONTENT_EDITOR_LAYOUT_LOCKED_STORAGE_KEY, String(locked)),
      ),
    ];
  }

  dispose() {
    this.disposeReactions();
    this.flush();
  }

  private disposeReactions() {
    for (const dispose of this.disposers) dispose();
    this.disposers = [];
  }

  private storage() {
    return this.options.storage === undefined ? browserStorage() : this.options.storage;
  }

  private write(key: string, value: string) {
    try {
      this.storage()?.setItem(key, value);
    } catch {
      // Storage can be full or blocked; the layout still works for this visit.
    }
  }

  /** Writes every layout waiting to be saved. */
  flush() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    for (const [family, { model, hiddenViews }] of this.pending) {
      this.write(contentEditorLayoutStorageKey(family), JSON.stringify(model));
      this.write(contentEditorLayoutHiddenStorageKey(family), JSON.stringify(hiddenViews));
    }
    this.pending.clear();
  }

  private schedule() {
    if (this.timer) {
      clearTimeout(this.timer);
    }
    this.timer = setTimeout(
      () => this.flush(),
      this.options.debounceMs ?? CONTENT_EDITOR_LAYOUT_SAVE_DEBOUNCE_MS,
    );
  }
}
