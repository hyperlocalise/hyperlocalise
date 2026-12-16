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

/**
 * A file job's strings, reused translations and accepted answers live in files in its sandbox, so
 * each page's steps take only what changed since the last page. Workflow step inputs are kept in
 * the run's history and replayed on every wake-up: passing the whole maps every page made that
 * history, and each replay, grow with the square of the job's size.
 *
 * Pure: the workflow records changes here and the sandbox steps apply them.
 */

export type LocaleEntries = Record<string, Record<string, string>>;

export type SandboxJobState = {
  prefilled: LocaleEntries;
  confirmed: LocaleEntries;
};

export type SandboxJobStatePatch = {
  prefilledSet?: LocaleEntries;
  prefilledRemove?: Record<string, string[]>;
  confirmedSet?: LocaleEntries;
};

/** Applies a patch to a state in place and returns it. Applying a patch twice changes nothing. */
export function applySandboxJobStatePatch(
  state: SandboxJobState,
  patch: SandboxJobStatePatch,
): SandboxJobState {
  for (const [locale, keys] of Object.entries(patch.prefilledRemove ?? {})) {
    const entries = state.prefilled[locale];
    if (!entries) continue;
    for (const key of keys) delete entries[key];
  }
  for (const [locale, entries] of Object.entries(patch.prefilledSet ?? {})) {
    state.prefilled[locale] = { ...state.prefilled[locale], ...entries };
  }
  for (const [locale, entries] of Object.entries(patch.confirmedSet ?? {})) {
    state.confirmed[locale] = { ...state.confirmed[locale], ...entries };
  }
  return state;
}

export function isEmptySandboxJobStatePatch(patch: SandboxJobStatePatch): boolean {
  return (
    Object.keys(patch.prefilledSet ?? {}).length === 0 &&
    Object.keys(patch.prefilledRemove ?? {}).length === 0 &&
    Object.keys(patch.confirmedSet ?? {}).length === 0
  );
}

/**
 * Collects the workflow's changes between pages. A later change to the same string wins, as it
 * would on the workflow's own maps.
 */
export class SandboxJobStatePatchRecorder {
  private prefilledSet: LocaleEntries = {};
  private prefilledRemove: Record<string, Set<string>> = {};
  private confirmedSet: LocaleEntries = {};

  setPrefilled(locale: string, key: string, text: string) {
    this.prefilledRemove[locale]?.delete(key);
    (this.prefilledSet[locale] ??= {})[key] = text;
  }

  removePrefilled(locale: string, key: string) {
    delete this.prefilledSet[locale]?.[key];
    (this.prefilledRemove[locale] ??= new Set()).add(key);
  }

  setConfirmed(locale: string, key: string, text: string) {
    (this.confirmedSet[locale] ??= {})[key] = text;
  }

  /** The changes since the last call, which then start over. */
  take(): SandboxJobStatePatch {
    const patch: SandboxJobStatePatch = {
      prefilledSet: this.prefilledSet,
      prefilledRemove: Object.fromEntries(
        Object.entries(this.prefilledRemove)
          .filter(([, keys]) => keys.size > 0)
          .map(([locale, keys]) => [locale, [...keys]]),
      ),
      confirmedSet: this.confirmedSet,
    };
    this.prefilledSet = {};
    this.prefilledRemove = {};
    this.confirmedSet = {};
    return patch;
  }
}
