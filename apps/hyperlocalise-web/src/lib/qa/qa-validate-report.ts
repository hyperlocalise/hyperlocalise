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

const findingSchema = z.object({
  checkType: z.string(),
  severity: z.enum(["error", "warning"]),
  category: z.enum(["qa", "length", "placeholder", "glossary", "syntax", "spelling"]),
  message: z.string(),
  relatedTokens: z.array(z.string()),
});

/** What `hl validate` and the qa-validate Lambda both return: a result per segment, in order. */
export const qaValidateReportSchema = z.object({
  results: z.array(
    z.object({
      id: z.string(),
      checks: z.array(findingSchema),
      skippedChecks: z.array(z.string()).optional(),
    }),
  ),
});

export type QaPageSegment = {
  id: string;
  sourceText: string;
  targetText: string;
  sourcePath: string;
  targetLocale: string;
  maxLength: number;
  /** auto | icu | i18next; omitted means auto. */
  messageFormat?: string;
  /** The file's custom placeholder regular expressions. */
  placeholderPatterns?: string[];
};

export type QaSegmentResult = z.infer<typeof qaValidateReportSchema>["results"][number];
