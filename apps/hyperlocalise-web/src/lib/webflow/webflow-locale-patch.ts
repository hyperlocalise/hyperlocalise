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
import type { WebflowCollectionFieldType } from "./types";
import { validateSecondaryLocaleComponentWrite } from "./wf-component";

/**
 * Builds the field data written to one Webflow locale from approved
 * translations. Fails as a whole when any RichText translation would break a
 * secondary-locale component, so a locale is either written completely or not
 * at all.
 */
export function buildWebflowLocalePatch(input: {
  fields: ReadonlyArray<{ slug: string; type: WebflowCollectionFieldType }>;
  approvedMap: Record<string, unknown>;
  sourceMap: Record<string, unknown>;
}): { ok: true; fieldData: Record<string, string> } | { ok: false; code: string } {
  const fieldData: Record<string, string> = {};
  for (const field of input.fields) {
    const translated = input.approvedMap[field.slug];
    if (typeof translated !== "string") {
      continue;
    }
    const sourceValue = input.sourceMap[field.slug];
    if (typeof sourceValue === "string" && field.type === "RichText") {
      const guard = validateSecondaryLocaleComponentWrite({
        sourceHtml: sourceValue,
        patchHtml: translated,
      });
      if (!guard.ok) {
        return { ok: false, code: guard.code };
      }
    }
    fieldData[field.slug] = translated;
  }
  return { ok: true, fieldData };
}
