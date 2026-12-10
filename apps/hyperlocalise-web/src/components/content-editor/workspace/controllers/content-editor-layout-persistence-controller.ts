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
import {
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

/**
 * Saves each family's layout to local storage a short while after it last changed.
 * Reading goes through the layout store, which normalizes whatever was saved.
 */
export class ContentEditorLayoutPersistenceController implements WorkspaceControllerLifecycle {
  private disposer?: IReactionDisposer;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly pending = new Map<ContentEditorLayoutFamily, ContentEditorLayoutModel>();

  constructor(
    private readonly workspace: ContentEditorLayoutPersistenceWorkspace,
    private readonly options: {
      storage?: ContentEditorLayoutStorage | null;
      debounceMs?: number;
    } = {},
  ) {}

  start() {
    this.disposer?.();
    this.disposer = reaction(
      () => this.workspace.layout.revision,
      () => {
        const { family, model } = this.workspace.layout;
        if (!family || !model) {
          return;
        }
        this.pending.set(family, model);
        this.schedule();
      },
    );
  }

  dispose() {
    this.disposer?.();
    this.disposer = undefined;
    this.flush();
  }

  /** Writes every layout waiting to be saved. */
  flush() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    const storage = this.options.storage === undefined ? browserStorage() : this.options.storage;
    for (const [family, model] of this.pending) {
      try {
        storage?.setItem(contentEditorLayoutStorageKey(family), JSON.stringify(model));
      } catch {
        // Storage can be full or blocked; the layout still works for this visit.
      }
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
