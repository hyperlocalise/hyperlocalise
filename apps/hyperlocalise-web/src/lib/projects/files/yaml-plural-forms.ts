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
import type { ProjectSourceStringEntry } from "@/api/routes/project/project.schema";

import { PLURAL_CATEGORIES } from "./target-plural-form-entries";

const PLURAL_CATEGORY_NAMES: ReadonlySet<string> = new Set(PLURAL_CATEGORIES);

/**
 * Marks the forms of each Rails-style plural in a YAML file: a mapping whose only keys are plural
 * categories, `other` and at least one more. YAML does not mark plurals, so a mapping with any
 * other key, or with a nested value, stays plain strings.
 */
export function withYamlPluralForms(
  entries: readonly ProjectSourceStringEntry[],
): ProjectSourceStringEntry[] {
  const categoriesByBase = new Map<string, Set<string>>();
  for (const { key } of entries) {
    const base = key.slice(0, key.lastIndexOf(".") + 1);
    const category = key.slice(base.length);
    if (base && PLURAL_CATEGORY_NAMES.has(category)) {
      const categories = categoriesByBase.get(base) ?? new Set<string>();
      categories.add(category);
      categoriesByBase.set(base, categories);
    }
  }
  for (const [base, categories] of categoriesByBase) {
    if (categories.size < 2 || !categories.has("other")) {
      categoriesByBase.delete(base);
    }
  }
  if (categoriesByBase.size === 0) {
    return [...entries];
  }
  for (const { key } of entries) {
    for (let dot = key.indexOf("."); dot !== -1; dot = key.indexOf(".", dot + 1)) {
      if (!PLURAL_CATEGORY_NAMES.has(key.slice(dot + 1))) {
        categoriesByBase.delete(key.slice(0, dot + 1));
      }
    }
  }
  return entries.map((entry) => {
    const base = entry.key.slice(0, entry.key.lastIndexOf(".") + 1);
    return categoriesByBase.has(base)
      ? { ...entry, type: "plural", plural: { base, category: entry.key.slice(base.length) } }
      : entry;
  });
}
