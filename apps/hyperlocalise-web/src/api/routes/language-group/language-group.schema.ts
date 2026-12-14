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
import { z } from "zod";

import { canonicalizeLocale } from "@/lib/i18n/locales";

export const MAX_LANGUAGE_GROUPS = 100;
export const MAX_LANGUAGE_GROUP_LOCALES = 200;

const groupNameSchema = z.string().trim().min(1).max(80);

/**
 * BCP-47 locales, canonicalised the same way as the UI and project locales
 * (`fr-fr` becomes `fr-FR`), without repeats. An invalid tag fails validation.
 */
const groupLocalesSchema = z
  .array(z.string().trim().min(1).max(32))
  .min(1)
  .max(MAX_LANGUAGE_GROUP_LOCALES)
  .transform((locales, ctx) => {
    const seen = new Set<string>();
    const canonicalLocales: string[] = [];
    for (const [index, locale] of locales.entries()) {
      const canonical = canonicalizeLocale(locale);
      if (!canonical) {
        ctx.addIssue({
          code: "custom",
          path: [index],
          message: `"${locale}" is not a valid BCP-47 locale code`,
        });
        continue;
      }
      const key = canonical.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      canonicalLocales.push(canonical);
    }
    return canonicalLocales;
  });

export const createLanguageGroupBodySchema = z.object({
  name: groupNameSchema,
  locales: groupLocalesSchema,
});

export const updateLanguageGroupBodySchema = z
  .object({
    name: groupNameSchema.optional(),
    locales: groupLocalesSchema.optional(),
  })
  .refine((body) => body.name !== undefined || body.locales !== undefined, {
    message: "At least one of name or locales is required",
  });

export const languageGroupIdParamSchema = z.object({ groupId: z.string().uuid() });
