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

export const MAX_LANGUAGE_GROUPS = 100;
export const MAX_LANGUAGE_GROUP_LOCALES = 200;

const groupNameSchema = z.string().trim().min(1).max(80);

/** Locales without blanks or repeats; a repeat differs only by case. */
const groupLocalesSchema = z
  .array(z.string().trim().min(1).max(32))
  .min(1)
  .max(MAX_LANGUAGE_GROUP_LOCALES)
  .transform((locales) => {
    const seen = new Set<string>();
    return locales.filter((locale) => {
      const key = locale.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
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
