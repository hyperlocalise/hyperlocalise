"use client";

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
import type { ViewToolbarFilterCategory, ViewToolbarFilterOption } from "./view-toolbar";

export type ViewToolbarFilterMatch<TField extends string = string> = {
  category: ViewToolbarFilterCategory<TField>;
  /** Left out when the field itself matches. */
  option?: ViewToolbarFilterOption;
};

/**
 * What the filter menu's search finds: values and fields. Names that start with the query come
 * first, and otherwise the order is the menu's own.
 */
export function matchFilterQuery<TField extends string>(
  categories: readonly ViewToolbarFilterCategory<TField>[],
  query: string,
): ViewToolbarFilterMatch<TField>[] {
  const wanted = query.trim().toLowerCase();
  if (!wanted) return [];
  const starting: ViewToolbarFilterMatch<TField>[] = [];
  const containing: ViewToolbarFilterMatch<TField>[] = [];
  const add = (label: string, match: ViewToolbarFilterMatch<TField>) => {
    const position = label.toLowerCase().indexOf(wanted);
    if (position === 0) starting.push(match);
    else if (position > 0) containing.push(match);
  };
  for (const category of categories) {
    add(category.label, { category });
    for (const option of category.options) add(option.label, { category, option });
  }
  return [...starting, ...containing];
}
