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
export type IssueSheetSelectOption = {
  id: string;
  label: string;
  color?: string;
};

/** A choice while it is edited. A new one has no `option` yet. */
export type ChoiceDraft = {
  key: string;
  label: string;
  option?: IssueSheetSelectOption;
};

export function choiceDrafts(options: readonly IssueSheetSelectOption[]): ChoiceDraft[] {
  return options.map((option) => ({ key: option.id, label: option.label, option }));
}

/**
 * The choices to save. Queries refer to a choice by its id, so a renamed choice keeps its own, and
 * a new choice never takes the id of another. A new line that was left empty is no choice.
 */
export function optionsFromDrafts(drafts: readonly ChoiceDraft[]): IssueSheetSelectOption[] {
  const usedIds = new Set(drafts.flatMap(({ option }) => (option ? [option.id] : [])));
  return drafts.flatMap(({ label: typed, option }) => {
    const label = typed.trim();
    if (option) return [{ ...option, label }];
    if (!label) return [];
    let id = label;
    for (let suffix = 2; usedIds.has(id); suffix += 1) id = `${label} ${suffix}`;
    usedIds.add(id);
    return [{ id, label }];
  });
}

/** What is wrong with each choice, by its `key`. */
export function choiceProblems(drafts: readonly ChoiceDraft[]) {
  const problems = new Map<string, "empty" | "repeated">();
  const labels = new Set<string>();
  for (const { key, label: typed, option } of drafts) {
    const label = typed.trim();
    if (!label) {
      if (option) problems.set(key, "empty");
    } else if (labels.has(label.toLowerCase())) problems.set(key, "repeated");
    else labels.add(label.toLowerCase());
  }
  return problems;
}
