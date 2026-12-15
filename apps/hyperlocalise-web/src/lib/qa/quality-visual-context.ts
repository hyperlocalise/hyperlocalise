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
import { and, desc, eq, inArray, lte, sql } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { getStoredFileStore } from "@/lib/file-storage/stored-file-store";
import { createLogger } from "@/lib/log";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";

import type { QeVisualContext } from "./quality-decision";

/** Screenshots larger than this are not sent; the Gateway takes file data inline only. */
export const QE_VISUAL_MAX_IMAGE_BYTES = 5 * 1024 * 1024;
/** Distinct screenshots one scan step downloads. */
export const QE_VISUAL_MAX_IMAGES_PER_STEP = 32;
const QE_VISUAL_DOWNLOAD_CONCURRENCY = 4;

const logger = createLogger("translation-quality-visual-context");

/** Loads the screenshot each key is bound to; tests replace it. */
export type QeLoadVisualContext = (input: {
  organizationId: string;
  projectId: string;
  translationKeyIds: readonly string[];
  signal?: AbortSignal;
}) => Promise<Map<string, QeVisualContext>>;

/**
 * The screenshot each translation key is bound to, by key id: a manual binding before an OCR
 * match, then the newest. Only ready screenshots of at most 5 MB, and at most
 * `QE_VISUAL_MAX_IMAGES_PER_STEP` distinct ones. A screenshot that cannot be read is left out,
 * so its strings are estimated on text alone.
 */
export const loadQeVisualContext: QeLoadVisualContext = async (input) => {
  const result = new Map<string, QeVisualContext>();
  if (input.translationKeyIds.length === 0) return result;
  const bindings = schema.projectVisualContextBindings;
  const screenshots = schema.projectVisualContextScreenshots;
  const rows = await db
    .select({
      translationKeyId: bindings.translationKeyId,
      screenshotId: screenshots.id,
      contentType: screenshots.contentType,
      figmaNodeId: screenshots.figmaNodeId,
      name: screenshots.name,
      markerLeft: bindings.markerLeft,
      markerTop: bindings.markerTop,
      markerWidth: bindings.markerWidth,
      markerHeight: bindings.markerHeight,
      storedFileId: schema.storedFiles.id,
      storedFileOrganizationId: schema.storedFiles.organizationId,
      storageKey: schema.storedFiles.storageKey,
    })
    .from(bindings)
    .innerJoin(screenshots, eq(bindings.screenshotId, screenshots.id))
    .innerJoin(schema.storedFiles, eq(screenshots.storedFileId, schema.storedFiles.id))
    .where(
      and(
        eq(bindings.organizationId, input.organizationId),
        eq(bindings.projectId, input.projectId),
        inArray(bindings.translationKeyId, [...input.translationKeyIds]),
        eq(screenshots.status, "ready"),
        lte(schema.storedFiles.byteSize, QE_VISUAL_MAX_IMAGE_BYTES),
      ),
    )
    .orderBy(sql`${bindings.source} = 'manual' desc`, desc(bindings.createdAt));

  const chosen = new Map<string, (typeof rows)[number]>();
  const wanted = new Map<string, (typeof rows)[number]>();
  for (const row of rows) {
    if (chosen.has(row.translationKeyId)) continue;
    if (!wanted.has(row.screenshotId) && wanted.size >= QE_VISUAL_MAX_IMAGES_PER_STEP) continue;
    chosen.set(row.translationKeyId, row);
    wanted.set(row.screenshotId, row);
  }

  const images = new Map<string, Uint8Array>();
  const storage = getStoredFileStore();
  await mapWithConcurrency([...wanted.values()], QE_VISUAL_DOWNLOAD_CONCURRENCY, async (row) => {
    if (input.signal?.aborted) return;
    try {
      const stored = await storage.read({
        id: row.storedFileId,
        organizationId: row.storedFileOrganizationId,
        storageKey: row.storageKey,
      });
      if (!stored) return;
      const bytes = new Uint8Array(await new Response(stored.body).arrayBuffer());
      if (bytes.byteLength > QE_VISUAL_MAX_IMAGE_BYTES) return;
      images.set(row.screenshotId, bytes);
    } catch (error) {
      logger.warn(
        {
          screenshotId: row.screenshotId,
          errorName: error instanceof Error ? error.name : typeof error,
        },
        "quality estimate screenshot could not be read",
      );
    }
  });

  for (const [translationKeyId, row] of chosen) {
    const data = images.get(row.screenshotId);
    if (!data) continue;
    const hasMarker =
      row.markerLeft != null &&
      row.markerTop != null &&
      row.markerWidth != null &&
      row.markerHeight != null;
    result.set(translationKeyId, {
      data,
      mediaType: row.contentType as `image/${string}`,
      screenshotId: row.screenshotId,
      marker: hasMarker
        ? {
            left: row.markerLeft!,
            top: row.markerTop!,
            width: row.markerWidth!,
            height: row.markerHeight!,
          }
        : null,
      figmaFrame: row.figmaNodeId ? (row.name ?? row.figmaNodeId) : null,
    });
  }
  return result;
};
