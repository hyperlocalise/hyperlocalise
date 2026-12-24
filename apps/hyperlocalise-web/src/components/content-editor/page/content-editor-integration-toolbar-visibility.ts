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

/** Ingest and Push toolbar buttons share this visibility gate. */
export function contentEditorToolbarShowsIntegration(
  candidates: readonly unknown[] | undefined,
): boolean {
  return (candidates?.length ?? 0) > 0;
}

export function selectActionablePushCandidates<T extends { pushRunInProgress: boolean }>(
  candidates: readonly T[],
): T[] {
  return candidates.filter((candidate) => !candidate.pushRunInProgress);
}

export function nextPushDialogSelection(
  current: readonly string[],
  availableSourcePaths: readonly string[],
): string[] {
  const available = new Set(availableSourcePaths);
  return current.filter((path) => available.has(path));
}

export function selectedPushRowsHaveEligibleLocales<
  T extends { sourcePath: string; eligibleLocaleCount: number },
>(items: readonly T[], selectedSourcePaths: readonly string[]): boolean {
  if (selectedSourcePaths.length === 0) {
    return false;
  }
  const byPath = new Map(items.map((item) => [item.sourcePath, item]));
  return selectedSourcePaths.some((path) => (byPath.get(path)?.eligibleLocaleCount ?? 0) > 0);
}

/** A file without approved text has nothing to push. */
export function canPushItem(item: { eligibleLocaleCount: number }): boolean {
  return item.eligibleLocaleCount > 0;
}

/** The file that is open in the editor starts selected, when it can be pushed. */
export function defaultPushSelection(
  items: readonly { sourcePath: string; eligibleLocaleCount: number }[],
  sourcePath: string | null,
): string[] {
  const openItem = items.find((item) => item.sourcePath === sourcePath);
  return openItem && canPushItem(openItem) ? [openItem.sourcePath] : [];
}

export function contentEditorPushDialogCandidates<
  T extends {
    automationId: string;
    name: string;
    eligibleLocaleCount: number;
    pushRunInProgress: boolean;
  },
>(input: {
  ingestCandidates: readonly { automationId: string; name: string }[] | undefined;
  pushCandidates: readonly T[] | undefined;
  pushQueryFailed: boolean;
}): T[] {
  const actionable = selectActionablePushCandidates(input.pushCandidates ?? []);
  if (actionable.length > 0 || !input.pushQueryFailed) {
    return actionable;
  }
  return (input.ingestCandidates ?? []).map(
    (candidate) =>
      ({
        automationId: candidate.automationId,
        name: candidate.name,
        eligibleLocaleCount: 0,
        pushRunInProgress: false,
      }) as T,
  );
}
