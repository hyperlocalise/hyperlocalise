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
import path from "node:path";

import { and, eq } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { getStoredFileStore } from "@/lib/file-storage/stored-file-store";
import type { FileStorageAdapter } from "@/lib/file-storage/types";
import {
  findDeliverableFileVariantIds,
  type DeliveryRequirement,
} from "@/lib/projects/delivery/delivery-requirement";
import { inferSupportedVideoTranslationFileFormat } from "@/lib/translation/file-formats";

export type ProjectFileVariantDownload = {
  body: ReadableStream;
  contentType: string;
  /** Name the variant's file was stored under. */
  storedFilename: string;
  /**
   * When these bytes were saved. Reviewing the variant leaves it alone, since only new bytes
   * make a new stored file.
   */
  savedAt: Date;
};

type FileVariantLookup = {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  locale: string;
};

type FoundFileVariant = {
  id: string;
  status: string;
  storedFileId: string | null;
  kind: "image" | "video";
};

/** Video variants are kept apart from those of images, documents, and office files. */
async function findFileVariant(input: FileVariantLookup): Promise<FoundFileVariant | null> {
  if (inferSupportedVideoTranslationFileFormat(input.sourcePath)) {
    const [variant] = await db
      .select({
        id: schema.projectVideoVariants.id,
        status: schema.projectVideoVariants.status,
        storedFileId: schema.projectVideoVariants.storedFileId,
      })
      .from(schema.projectVideoVariants)
      .where(
        and(
          eq(schema.projectVideoVariants.organizationId, input.organizationId),
          eq(schema.projectVideoVariants.projectId, input.projectId),
          eq(schema.projectVideoVariants.sourcePath, input.sourcePath),
          eq(schema.projectVideoVariants.targetLocale, input.locale),
        ),
      )
      .limit(1);
    return variant ? { ...variant, kind: "video" } : null;
  }

  const [variant] = await db
    .select({
      id: schema.projectImageVariants.id,
      status: schema.projectImageVariants.status,
      storedFileId: schema.projectImageVariants.storedFileId,
    })
    .from(schema.projectImageVariants)
    .where(
      and(
        eq(schema.projectImageVariants.organizationId, input.organizationId),
        eq(schema.projectImageVariants.projectId, input.projectId),
        eq(schema.projectImageVariants.sourcePath, input.sourcePath),
        eq(schema.projectImageVariants.targetLocale, input.locale),
      ),
    )
    .limit(1);
  return variant ? { ...variant, kind: "image" } : null;
}

/**
 * The file variant saved as a source file's translation in one locale, whatever its review
 * status unless `requirement` asks for more. Images, documents, office files, and video are translated as whole files and have
 * no string keys. Returns null when no file has been saved for the locale, or it may not be
 * delivered yet.
 */
export async function loadProjectFileVariant(
  input: FileVariantLookup & {
    fileStorageAdapter?: FileStorageAdapter;
    requirement?: DeliveryRequirement;
  },
): Promise<ProjectFileVariantDownload | null> {
  const variant = await findFileVariant(input);
  const storedFileId = variant?.storedFileId;
  if (!variant || !storedFileId) {
    return null;
  }
  if (input.requirement && input.requirement !== "any") {
    const deliverable = await findDeliverableFileVariantIds({
      organizationId: input.organizationId,
      projectId: input.projectId,
      requirement: input.requirement,
      kind: variant.kind,
      variants: [variant],
    });
    if (!deliverable.has(variant.id)) {
      return null;
    }
  }

  const [file] = await db
    .select({
      id: schema.storedFiles.id,
      organizationId: schema.storedFiles.organizationId,
      storageKey: schema.storedFiles.storageKey,
      contentType: schema.storedFiles.contentType,
      filename: schema.storedFiles.filename,
      createdAt: schema.storedFiles.createdAt,
    })
    .from(schema.storedFiles)
    .where(
      and(
        eq(schema.storedFiles.id, storedFileId),
        eq(schema.storedFiles.organizationId, input.organizationId),
      ),
    )
    .limit(1);
  if (!file) {
    return null;
  }

  const storedObject = await getStoredFileStore(input.fileStorageAdapter).read(file);
  if (!storedObject) {
    return null;
  }

  return {
    body: storedObject.body,
    contentType: storedObject.contentType ?? file.contentType ?? "application/octet-stream",
    storedFilename: file.filename,
    savedAt: file.createdAt,
  };
}

/**
 * `guide.docx` in `de-DE` downloads as `guide-de-DE.docx`. The extension is the stored file's
 * where it has one, because a variant can be another type than its source: an `.xls`
 * workbook is saved as `.xlsx`, and an uploaded image need not match the source image's type.
 */
export function fileVariantDownloadName(input: {
  sourcePath: string;
  locale: string;
  storedFilename: string;
}): string {
  const sourceExtension = path.extname(input.sourcePath);
  const baseName = path.basename(input.sourcePath, sourceExtension);
  const localized = baseName.endsWith(`-${input.locale}`)
    ? baseName
    : `${baseName}-${input.locale}`;
  return `${localized}${path.extname(input.storedFilename) || sourceExtension}`;
}
