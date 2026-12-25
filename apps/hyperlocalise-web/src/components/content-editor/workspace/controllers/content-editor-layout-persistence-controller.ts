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
import { parseHiddenViews } from "@/packages/content-editor/arranging-panels/layout-store";
import type { ContentEditorViewId } from "@/packages/content-editor/arranging-panels/panels";
import {
  CONTENT_EDITOR_LAYOUT_LOCKED_STORAGE_KEY,
  contentEditorLayoutHiddenStorageKey,
  contentEditorLayoutStartingPresetStorageKey,
  contentEditorLayoutStorageKey,
  contentEditorLayoutUpdatedAtStorageKey,
  type ContentEditorLayoutFamily,
  type ContentEditorLayoutModel,
} from "@/packages/content-editor/arranging-panels/layout-model";

export type ContentEditorLayoutPersistenceWorkspace = Pick<
  ContentEditorWorkspaceOrchestrator,
  "layout"
>;

export type ContentEditorLayoutStorage = Pick<Storage, "getItem" | "setItem"> &
  Partial<Pick<Storage, "removeItem" | "key" | "length">>;

/**
 * What the editor saved before the dockable workspace: the view mode, the per-file-family
 * personas, and the fixed Details panel's collapsed state and sections. Nothing reads them
 * any more, so they're removed once.
 */
export const CONTENT_EDITOR_LEGACY_LAYOUT_STORAGE_KEYS = [
  "content-editor-workspace-view-mode:v1",
  "content-editor-details-panel-collapsed:v1",
  "content-editor-details-collapsed-sections:v1",
] as const;
export const CONTENT_EDITOR_LEGACY_PERSONA_STORAGE_KEY_PREFIX =
  "content-editor-workspace-persona:v1";

/** A family's layout as the account keeps it. `model` is normalized before use. */
export type ContentEditorSavedLayout = {
  model: unknown;
  hiddenViews: unknown;
  /** ISO time of the server's last save. */
  updatedAt: string;
};

/** Reads and saves the signed-in person's layouts, so they follow them to other browsers. */
export interface ContentEditorLayoutServer {
  load(family: ContentEditorLayoutFamily): Promise<ContentEditorSavedLayout | null>;
  save(
    family: ContentEditorLayoutFamily,
    layout: { model: ContentEditorLayoutModel; hiddenViews: readonly ContentEditorViewId[] },
  ): Promise<ContentEditorSavedLayout>;
}

export type ContentEditorLayoutPersistencePorts = {
  /** Null outside a signed-in session (Storybook, tests): layouts stay in this browser. */
  server: ContentEditorLayoutServer | null;
};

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

function parseTime(value: string | null | undefined): number | null {
  if (!value) {
    return null;
  }
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : time;
}

function parseJson(raw: string | null): unknown {
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

type PendingLayout = {
  model: ContentEditorLayoutModel;
  hiddenViews: readonly ContentEditorViewId[];
  /** Someone changed it themselves, so it's newer than the account's copy. */
  own: boolean;
};

/**
 * Saves each family's layout, and the panels it hides, to local storage a short while
 * after it last changed, and Lock layout as soon as it changes. Reading goes through the
 * layout store, which normalizes whatever was saved.
 *
 * With a server, local storage is a cache of the account's layouts: opening a family
 * loads the account's copy and the newer `updatedAt` wins, and changes someone makes are
 * saved to the account too. Popout windows aren't saved: their panels are neither in the
 * main layout nor hidden, so loading puts them back in their default places.
 */
export class ContentEditorLayoutPersistenceController implements WorkspaceControllerLifecycle {
  private disposers: IReactionDisposer[] = [];
  private stopListeningForPageHide: (() => void) | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly pending = new Map<ContentEditorLayoutFamily, PendingLayout>();
  private server: ContentEditorLayoutServer | null = null;
  /** Families whose account copy was loaded (or is loading) for the current server. */
  private readonly loadedFamilies = new Set<ContentEditorLayoutFamily>();
  /** Bumped when the server changes or the controller stops, to drop stale responses. */
  private serverGeneration = 0;
  private started = false;

  constructor(
    private readonly workspace: ContentEditorLayoutPersistenceWorkspace,
    private readonly options: {
      storage?: ContentEditorLayoutStorage | null;
      debounceMs?: number;
    } = {},
  ) {}

  configure({ server }: ContentEditorLayoutPersistencePorts) {
    if (this.server === server) {
      return;
    }
    this.server = server;
    this.serverGeneration += 1;
    this.loadedFamilies.clear();
    if (this.started) {
      void this.loadFamily(this.workspace.layout.family);
    }
  }

  start() {
    this.disposeReactions();
    if (!this.workspace.layout.persistent) {
      // A demo's layout: nothing to load from the account, and nothing to save.
      return;
    }
    this.started = true;
    this.removeLegacyKeys();
    this.disposers = [
      reaction(
        () => this.workspace.layout.revision,
        () => {
          // Areas tucked away for the open file are saved as they were left.
          const { family, savedModel: model, hiddenViews, lastChangeIsOwn } = this.workspace.layout;
          if (!family || !model) {
            return;
          }
          const own = lastChangeIsOwn || (this.pending.get(family)?.own ?? false);
          this.pending.set(family, { model, hiddenViews: [...hiddenViews], own });
          this.schedule();
        },
      ),
      reaction(
        () => {
          const { family, pickedPresets } = this.workspace.layout;
          return family ? { family, preset: pickedPresets.get(family) } : null;
        },
        (picked) => {
          if (picked?.preset) {
            this.write(contentEditorLayoutStartingPresetStorageKey(picked.family), picked.preset);
          }
        },
        { equals: (a, b) => a?.family === b?.family && a?.preset === b?.preset },
      ),
      reaction(
        () => this.workspace.layout.locked,
        (locked) => this.write(CONTENT_EDITOR_LAYOUT_LOCKED_STORAGE_KEY, String(locked)),
      ),
      reaction(
        () => this.workspace.layout.family,
        (family) => void this.loadFamily(family),
        { fireImmediately: true },
      ),
    ];
    this.stopListeningForPageHide = this.listenForPageHide();
  }

  dispose() {
    this.disposeReactions();
    this.started = false;
    this.flush();
    this.serverGeneration += 1;
    this.loadedFamilies.clear();
  }

  private disposeReactions() {
    for (const dispose of this.disposers) dispose();
    this.disposers = [];
    this.stopListeningForPageHide?.();
    this.stopListeningForPageHide = null;
  }

  /**
   * A reload or a closed tab ends the visit before the debounced save: write what is waiting
   * now. Local storage keeps it, stamped newer than the account's copy, so the next visit
   * sends it to the account if this one could not.
   */
  private readonly flushOnPageHide = () => this.flush();

  private listenForPageHide() {
    if (typeof window === "undefined") {
      return () => {};
    }
    window.addEventListener("pagehide", this.flushOnPageHide);
    return () => window.removeEventListener("pagehide", this.flushOnPageHide);
  }

  private storage() {
    return this.options.storage === undefined ? browserStorage() : this.options.storage;
  }

  /** Best effort: storage can be blocked, and the old keys are harmless if they stay. */
  private removeLegacyKeys() {
    try {
      const storage = this.storage();
      if (!storage?.removeItem) {
        return;
      }
      const keys: string[] = [...CONTENT_EDITOR_LEGACY_LAYOUT_STORAGE_KEYS];
      if (storage.key && storage.length !== undefined) {
        for (let index = 0; index < storage.length; index += 1) {
          const key = storage.key(index);
          if (key?.startsWith(CONTENT_EDITOR_LEGACY_PERSONA_STORAGE_KEY_PREFIX)) {
            keys.push(key);
          }
        }
      }
      for (const key of keys) {
        storage.removeItem(key);
      }
    } catch {
      // Nothing to do: the layout doesn't read these keys.
    }
  }

  private write(key: string, value: string) {
    try {
      this.storage()?.setItem(key, value);
    } catch {
      // Storage can be full or blocked; the layout still works for this visit.
    }
  }

  private read(key: string): string | null {
    try {
      return this.storage()?.getItem(key) ?? null;
    } catch {
      return null;
    }
  }

  private writeLocal(
    family: ContentEditorLayoutFamily,
    model: unknown,
    hiddenViews: readonly ContentEditorViewId[],
  ) {
    this.write(contentEditorLayoutStorageKey(family), JSON.stringify(model));
    this.write(contentEditorLayoutHiddenStorageKey(family), JSON.stringify(hiddenViews));
  }

  /** Writes every layout waiting to be saved, and sends people's own changes to the account. */
  flush() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    for (const [family, { model, hiddenViews, own }] of this.pending) {
      this.writeLocal(family, model, hiddenViews);
      if (own) {
        const updatedAt = new Date().toISOString();
        this.write(contentEditorLayoutUpdatedAtStorageKey(family), updatedAt);
        void this.saveToServer(family, { model, hiddenViews }, updatedAt);
      }
    }
    this.pending.clear();
  }

  private async saveToServer(
    family: ContentEditorLayoutFamily,
    layout: { model: ContentEditorLayoutModel; hiddenViews: readonly ContentEditorViewId[] },
    localUpdatedAt: string,
  ) {
    const server = this.server;
    if (!server) {
      return;
    }
    const generation = this.serverGeneration;
    let saved: ContentEditorSavedLayout;
    try {
      saved = await server.save(family, layout);
    } catch {
      // The layout stays in this browser, stamped newer, so the next visit sends it again.
      return;
    }
    // Take the server's time, unless a newer change was made here while this one saved.
    const key = contentEditorLayoutUpdatedAtStorageKey(family);
    if (generation === this.serverGeneration && this.read(key) === localUpdatedAt) {
      this.write(key, saved.updatedAt);
    }
  }

  /**
   * Compares a family's layout here with the account's when it opens. The newer one wins:
   * the account's replaces the one on screen; this browser's is sent to the account.
   */
  private async loadFamily(family: ContentEditorLayoutFamily | null) {
    const server = this.server;
    if (!family || !server || this.loadedFamilies.has(family)) {
      return;
    }
    this.loadedFamilies.add(family);
    const generation = this.serverGeneration;
    let remote: ContentEditorSavedLayout | null;
    try {
      remote = await server.load(family);
    } catch {
      // Try again the next time the family opens.
      this.loadedFamilies.delete(family);
      return;
    }
    if (generation !== this.serverGeneration) {
      return;
    }
    if (this.pending.get(family)?.own) {
      // Changed here while loading: that change is newest, and the next flush saves it.
      return;
    }
    const localUpdatedAt = parseTime(this.read(contentEditorLayoutUpdatedAtStorageKey(family)));
    const remoteUpdatedAt = remote ? parseTime(remote.updatedAt) : null;

    if (
      remote &&
      remoteUpdatedAt !== null &&
      (localUpdatedAt === null || remoteUpdatedAt > localUpdatedAt)
    ) {
      const hiddenViews = parseHiddenViews(remote.hiddenViews);
      this.writeLocal(family, remote.model, hiddenViews);
      this.write(contentEditorLayoutUpdatedAtStorageKey(family), remote.updatedAt);
      this.workspace.layout.applySavedLayout(family, remote.model, hiddenViews);
      return;
    }

    // The account has nothing yet (this browser's layout may predate saving to it), or
    // this browser's change hasn't reached it.
    const localIsNewer =
      remoteUpdatedAt === null || (localUpdatedAt !== null && localUpdatedAt > remoteUpdatedAt);
    if (localIsNewer) {
      const model = parseJson(this.read(contentEditorLayoutStorageKey(family)));
      if (model && typeof model === "object" && !Array.isArray(model)) {
        const hiddenViews = parseHiddenViews(
          parseJson(this.read(contentEditorLayoutHiddenStorageKey(family))),
        );
        void this.saveToServer(
          family,
          { model: model as ContentEditorLayoutModel, hiddenViews },
          this.read(contentEditorLayoutUpdatedAtStorageKey(family)) ?? "",
        );
      }
    }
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
