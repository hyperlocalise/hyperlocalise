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

import { OTA_MAX_DISPLAY_NAME_LENGTH } from "@/lib/ota/locale-delivery";
import { OTA_ACTIVITY_CATEGORIES } from "@/lib/ota/release-history";

export const otaDistributionFormatSchema = z.enum(["json", "android_xml", "ios_strings"]);

export const otaDistributionProjectParamsSchema = z.object({
  organizationSlug: z.string().min(1),
  projectId: z.string().min(1),
});

export const otaDistributionParamsSchema = otaDistributionProjectParamsSchema.extend({
  distributionId: z.string().uuid(),
});

/** The files a new distribution would release, checked before it exists. */
export const checkOtaDistributionBodySchema = z.object({
  fileIds: z.array(z.uuid()).min(1).max(200),
  branchName: z.string().trim().min(1).max(200),
});

export const createOtaDistributionBodySchema = z.object({
  name: z.string().trim().min(1).max(120),
  fileIds: z.array(z.string().uuid()).min(1),
  locales: z.array(z.string().min(1)).min(1),
  format: otaDistributionFormatSchema,
  branchName: z.string().trim().min(1).max(128).optional(),
  destinationId: z.string().uuid().nullable().optional(),
});

export const updateOtaDistributionBodySchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    fileIds: z.array(z.string().uuid()).min(1).optional(),
    locales: z.array(z.string().min(1)).min(1).optional(),
    format: otaDistributionFormatSchema.optional(),
    destinationId: z.string().uuid().nullable().optional(),
  })
  .refine(
    (value) =>
      value.name !== undefined ||
      value.fileIds !== undefined ||
      value.locales !== undefined ||
      value.format !== undefined ||
      value.destinationId !== undefined,
    { message: "No fields to update" },
  );

export const releaseOtaDistributionBodySchema = z.object({
  /** The review's `previewId`; the release fails with `preview_stale` once content moves on. */
  previewId: z.string().min(1).max(128).optional(),
  /** Publish even though locales with live strings would ship empty files. */
  acknowledgeEmptiedLocales: z.boolean().optional(),
});

export const otaDistributionLocationParamsSchema = otaDistributionParamsSchema.extend({
  locationId: z.string().uuid(),
});

export const otaDistributionCompareParamsSchema = otaDistributionParamsSchema.extend({
  otherDistributionId: z.string().uuid(),
});

export const moveOtaDistributionBodySchema = z.object({
  /** Null moves to the Hyperlocalise CDN. */
  destinationId: z.string().uuid().nullable(),
  /** The live release shown when the member confirmed; the move is refused once it is replaced. */
  releaseId: z.string().uuid().optional(),
});

export const rotateOtaDistributionBodySchema = z.object({
  /** The hash shown when the member confirmed, so a repeated request cannot rotate twice. */
  expectedHash: z
    .string()
    .regex(/^[0-9a-f]{32}$/)
    .optional(),
});

const OTA_HISTORY_MAX_PAGE_SIZE = 100;

/** `from` is included and `to` is not, so a day ends where the next one starts. */
const historyWindowShape = {
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
};

export const otaReleaseHistoryQuerySchema = z.object({
  cursor: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(OTA_HISTORY_MAX_PAGE_SIZE).default(20),
  publishedBy: z.uuid().optional(),
  ...historyWindowShape,
});

export const otaActivityQuerySchema = z.object({
  cursor: z.string().min(1).max(200).optional(),
  limit: z.coerce.number().int().min(1).max(OTA_HISTORY_MAX_PAGE_SIZE).default(25),
  category: z.enum(OTA_ACTIVITY_CATEGORIES).optional(),
  distributionId: z.uuid().optional(),
  actor: z.uuid().optional(),
  ...historyWindowShape,
});

export const otaDistributionLocaleParamsSchema = otaDistributionParamsSchema.extend({
  locale: z.string().min(1).max(64),
});

/** One change per request, so a failed switch never hides whether the name was saved. */
export const updateOtaLocaleBodySchema = z.union([
  z.strictObject({ enabled: z.boolean() }),
  z.strictObject({
    /** Null or empty clears the name. */
    displayName: z.string().trim().max(OTA_MAX_DISPLAY_NAME_LENGTH).nullable(),
  }),
]);

export const saveOtaLocaleAliasBodySchema = z.object({
  /** The locale an app asks for. */
  alias: z.string().trim().min(1).max(100),
  /** The distribution locale it gets. */
  target: z.string().min(1).max(64),
  /** The rule this one takes the place of. */
  replaces: z.string().min(1).max(100).optional(),
});

export const otaLocaleAliasParamsSchema = otaDistributionParamsSchema.extend({
  alias: z.string().min(1).max(100),
});

export const otaDistributionReleaseParamsSchema = otaDistributionParamsSchema.extend({
  releaseId: z.uuid(),
});
