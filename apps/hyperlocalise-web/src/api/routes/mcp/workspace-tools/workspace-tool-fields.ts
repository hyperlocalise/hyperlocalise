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

export const projectField = z
  .string()
  .trim()
  .min(1)
  .max(256)
  .describe("The project: its ID, identifier, or exact name (case-insensitive).");

export const localeField = z.string().trim().min(1).max(32).describe("BCP-47 locale tag.");

/** Text that is saved as given: leading and trailing spaces can matter where it is joined. */
export const savedTextField = z
  .string()
  .max(100_000)
  .refine((text) => text.trim() !== "", "Text cannot be blank.");

export const sourcePathField = z
  .string()
  .trim()
  .min(1)
  .max(2048)
  .describe("The file the string lives in, such as locales/promo.json.");

export const stringIdField = z
  .string()
  .trim()
  .min(1)
  .max(128)
  .describe("The string's ID: the id that list_translations returns.");

export const stringIdsField = z
  .array(stringIdField)
  .min(1)
  .max(50)
  .describe("String IDs, at most 50.");
