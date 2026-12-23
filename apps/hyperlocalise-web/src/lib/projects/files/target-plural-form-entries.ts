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
import { sql } from "drizzle-orm";

import type { ProjectSourceStringEntry } from "@/api/routes/project/project.schema";
import type { DatabaseClient } from "@/lib/database/client";

/** CLDR plural categories in the order forms are listed. */
export const PLURAL_CATEGORIES = ["zero", "one", "two", "few", "many", "other"] as const;

/**
 * Adds, for each plural message in entries, the forms its target locales use and the source
 * file lacks, such as `files.few` and `files.many` for Polish from an English file. Each new
 * entry starts from the message's `other` text and is marked `targetOnly`, so it applies only
 * to locales that use its category. A message without an `other` form gets none, and a key
 * the file already has is never replaced.
 */
export function withTargetPluralForms(
  entries: ProjectSourceStringEntry[],
  categoriesUsed: ReadonlySet<string>,
): ProjectSourceStringEntry[] {
  if (categoriesUsed.size === 0) {
    return entries;
  }
  const keys = new Set(entries.map((entry) => entry.key.trim()));
  const forms = new Map<string, { other?: ProjectSourceStringEntry; categories: Set<string> }>();
  for (const entry of entries) {
    if (!entry.plural || entry.plural.targetOnly) {
      continue;
    }
    const group = forms.get(entry.plural.base) ?? { categories: new Set<string>() };
    group.categories.add(entry.plural.category);
    if (entry.plural.category === "other") {
      group.other = entry;
    }
    forms.set(entry.plural.base, group);
  }
  const added: ProjectSourceStringEntry[] = [];
  for (const [base, group] of forms) {
    if (!group.other) {
      continue;
    }
    for (const category of PLURAL_CATEGORIES) {
      const key = `${base}${category}`;
      if (group.categories.has(category) || !categoriesUsed.has(category) || keys.has(key)) {
        continue;
      }
      keys.add(key);
      added.push({
        key,
        text: group.other.text,
        context: group.other.context,
        type: "plural",
        ...(group.other.maxLength ? { maxLength: group.other.maxLength } : {}),
        plural: { base, category, targetOnly: true },
      });
    }
  }
  return added.length > 0 ? [...entries, ...added] : entries;
}

/**
 * The plural categories at least one of locales uses, by the database's CLDR rules
 * (`plural_category_used`), so ingest and the filters that hide target-only forms agree.
 */
export async function pluralCategoriesUsedByLocales(
  database: DatabaseClient,
  locales: readonly string[],
): Promise<Set<string>> {
  if (locales.length === 0) {
    return new Set();
  }
  const result = await database.execute<{ category: string }>(sql`
    select category
    from jsonb_array_elements_text(${JSON.stringify(PLURAL_CATEGORIES)}::jsonb) as category
    where exists (
      select 1 from jsonb_array_elements_text(${JSON.stringify(locales)}::jsonb) as locale
      where plural_category_used(category, locale)
    )
  `);
  return new Set(result.rows.map((row) => row.category));
}

/** The plural categories each of locales uses, by the database's CLDR rules. */
export async function pluralCategoriesByLocale(
  database: DatabaseClient,
  locales: readonly string[],
): Promise<Map<string, Set<string>>> {
  const out = new Map<string, Set<string>>(locales.map((locale) => [locale, new Set<string>()]));
  if (locales.length === 0) {
    return out;
  }
  const result = await database.execute<{ locale: string; category: string }>(sql`
    select locale, category
    from jsonb_array_elements_text(${JSON.stringify(locales)}::jsonb) as locale
    cross join jsonb_array_elements_text(${JSON.stringify(PLURAL_CATEGORIES)}::jsonb) as category
    where plural_category_used(category, locale)
  `);
  for (const row of result.rows) {
    out.get(row.locale)?.add(row.category);
  }
  return out;
}

/** Whether a key applies to a locale whose plural categories are `categories`. */
export function pluralFormApplies(
  key: { pluralTargetOnly: boolean; pluralCategory: string | null },
  categories: ReadonlySet<string> | undefined,
): boolean {
  return (
    !key.pluralTargetOnly ||
    (key.pluralCategory !== null && categories?.has(key.pluralCategory) === true)
  );
}
