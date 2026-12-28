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
import type { ReactNode } from "react";

export type AutomationTemplateCategory =
  | "popular"
  | "source-content"
  | "marketing"
  | "translation-delivery"
  | "quality"
  | "release";

/** A ready-made agent to start from. */
export type AutomationTemplate = {
  id: string;
  name: string;
  description: string;
  categories: readonly AutomationTemplateCategory[];
  /** What starts it, or the service it works with. */
  icon: ReactNode;
  /** What starts it, then each tool it uses. */
  steps: readonly AutomationTemplateStep[];
  /** Null while the template can't be used yet. */
  href: string | null;
};

export type AutomationTemplateStep = { label: string; icon: ReactNode };

const CATEGORY_ORDER: readonly AutomationTemplateCategory[] = [
  "popular",
  "source-content",
  "marketing",
  "translation-delivery",
  "quality",
  "release",
];

/** The categories that have a template, in the order people see them. */
export function categoriesOfTemplates(
  templates: readonly Pick<AutomationTemplate, "categories">[],
): AutomationTemplateCategory[] {
  return CATEGORY_ORDER.filter((category) =>
    templates.some((template) => template.categories.includes(category)),
  );
}
