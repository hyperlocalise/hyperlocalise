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
import { makeAutoObservable, observable } from "mobx";

/** Where a group sits in the shortcut list. Higher comes first. */
export const SHORTCUT_PRIORITY = { page: 20, goTo: 10, everywhere: 0 } as const;

const SINGLE_KEYS_STORAGE_KEY = "hyperlocalise:single-key-shortcuts";

export type ShortcutDefinition = {
  id: string;
  label: string;
  /** `"mod+k"`, `"mod+/ ?"` for either, or `"g>i"` for one key after the other. */
  keys: string;
  /** Leave this out to only list a shortcut that something else already runs. */
  run?: (event: KeyboardEvent) => void;
  /** Shortcuts with Ctrl, Cmd or Alt run in text fields too. `false` stops that. */
  allowInInput?: boolean;
  /** Runs again and again while the keys are held. */
  repeat?: boolean;
};

export type ShortcutGroup = {
  /** Groups with the same id show as one, under the first label. */
  id: string;
  label: string;
  priority?: number;
  shortcuts: readonly ShortcutDefinition[];
  /** Settings about these shortcuts, shown under the list. */
  settings?: readonly {
    id: string;
    label: string;
    checked: boolean;
    onCheckedChange: (checked: boolean) => void;
  }[];
};

/** The shortcuts of the page on screen, and what people see of them. One per tab, like the keyboard. */
export class ShortcutStore {
  private readonly registered = observable.map<symbol, ShortcutGroup>(undefined, { deep: false });
  helpOpen = false;
  /** True while Ctrl or Cmd is held on its own, which shows the keys beside each control. */
  revealed = false;
  /** False once someone turns off shortcuts that are one key without Ctrl, Cmd or Alt. */
  singleKeysEnabled = true;

  constructor() {
    makeAutoObservable(this, {}, { autoBind: true });
  }

  register(group: ShortcutGroup): () => void {
    const key = Symbol(group.id);
    this.registered.set(key, group);
    return () => this.unregister(key);
  }

  private unregister(key: symbol) {
    this.registered.delete(key);
  }

  get groups(): readonly ShortcutGroup[] {
    const merged = new Map<string, ShortcutGroup>();
    for (const group of this.registered.values()) {
      const earlier = merged.get(group.id);
      if (!earlier) {
        merged.set(group.id, group);
        continue;
      }
      const ids = new Set(earlier.shortcuts.map((shortcut) => shortcut.id));
      merged.set(group.id, {
        ...earlier,
        shortcuts: [
          ...earlier.shortcuts,
          ...group.shortcuts.filter((shortcut) => !ids.has(shortcut.id)),
        ],
        settings: [...(earlier.settings ?? []), ...(group.settings ?? [])],
      });
    }
    return [...merged.values()].sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
  }

  setHelpOpen(open: boolean) {
    this.helpOpen = open;
  }

  setRevealed(revealed: boolean) {
    this.revealed = revealed;
  }

  setSingleKeysEnabled(enabled: boolean) {
    this.singleKeysEnabled = enabled;
    try {
      if (enabled) {
        window.localStorage.removeItem(SINGLE_KEYS_STORAGE_KEY);
      } else {
        window.localStorage.setItem(SINGLE_KEYS_STORAGE_KEY, "off");
      }
    } catch {
      // Storage can be blocked. The choice then lasts until the page reloads.
    }
  }

  loadPreferences() {
    try {
      this.singleKeysEnabled = window.localStorage.getItem(SINGLE_KEYS_STORAGE_KEY) !== "off";
    } catch {
      this.singleKeysEnabled = true;
    }
  }
}

export const shortcutStore = new ShortcutStore();
