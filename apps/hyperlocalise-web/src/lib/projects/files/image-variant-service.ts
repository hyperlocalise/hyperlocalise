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
import { createLogger } from "@/lib/log";
import { safeErrorLogFields } from "@/lib/safe-error-log-fields";
import path from "node:path";

import { imageEditPrompt, imageEditUsesMask, type ImageEditRequest } from "./image-edit";
import { imageTextLayerPrompt, readImageTextLayers } from "./image-text-layers";

import { and, eq, ne, sql } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { createStoredFile, getStoredFileContent } from "@/lib/file-storage/records";
import {
  buildImageLocalizationPrompt,
  localizedImageOutputFilename,
} from "@/lib/agents/image-localization";
import { regenerateImageFromAttachment } from "@/lib/agents/image-generation";
import { extractImageText } from "@/lib/agents/image-text-extraction";
import { imageTextFromRegions } from "@/lib/projects/files/image-translation-context";
import { mediaLocalizationOperationKey } from "@/lib/billing/media-localization-operation-key";
import { ManagedAiCreditAccessError } from "@/lib/billing/managed-ai-credit";
import { err, ok, type Result } from "@/lib/primitives/result/results";
import {
  MAX_PUBLIC_HTTP_RESPONSE_BYTES,
  readBoundedResponseBody,
  withPublicHttpFetch,
} from "@/lib/security/public-http-fetch";
import {
  fileVariantStillAt,
  isFileVariantStale,
  type FileVariantBase,
  type StaleFileVariantError,
} from "./file-variant-base";

const logger = createLogger("image-variant-service");

export type ProjectImageVariantStatus =
  (typeof schema.projectTranslationStatusEnum.enumValues)[number];
export type ProjectImageVariantProvenance =
  (typeof schema.projectTranslationProvenanceEnum.enumValues)[number];

export type ImageVariantError =
  | { code: "variant_not_found" }
  | { code: "source_file_not_found" }
  | { code: "source_bytes_missing" }
  | { code: "approved_locked" }
  | { code: "variant_branch_conflict" }
  | StaleFileVariantError
  | { code: "fetch_failed"; message: string }
  | { code: "unsupported_image_response" }
  | {
      code: "ai_credit_insufficient";
      requiredAmountUsd: number;
      remainingAmountUsd: number;
    }
  | { code: "ai_credit_unavailable"; message: string }
  | { code: "localization_failed"; message: string }
  | { code: "aborted" };

function variantBoundToOtherSourceFile(
  existingFileId: string | null | undefined,
  requestedFileId?: string | null,
): boolean {
  const existing = existingFileId?.trim();
  const requested = requestedFileId?.trim();
  return Boolean(existing && requested && existing !== requested);
}

export function projectImageAssetPath(input: {
  organizationSlug: string;
  projectId: string;
  fileId: string;
}) {
  return `/api/orgs/${encodeURIComponent(input.organizationSlug)}/projects/${encodeURIComponent(input.projectId)}/assets/${encodeURIComponent(input.fileId)}`;
}

export function projectImageAssetUrl(input: {
  organizationSlug: string;
  projectId: string;
  fileId: string;
  origin?: string | null;
}) {
  const path = projectImageAssetPath(input);
  if (!input.origin) {
    return path;
  }
  return `${input.origin.replace(/\/$/, "")}${path}`;
}

export async function ensureImageVariantsForSourceFile(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  repositorySourceFileId?: string | null;
  externalTmsFileId?: string | null;
  targetLocales: string[];
  db?: typeof db;
}) {
  const database = input.db ?? db;
  const locales = [...new Set(input.targetLocales.map((locale) => locale.trim()).filter(Boolean))];
  if (locales.length === 0) {
    return [];
  }

  const rows = await Promise.all(
    locales.map(async (targetLocale) => {
      const [row] = await database
        .insert(schema.projectImageVariants)
        .values({
          organizationId: input.organizationId,
          projectId: input.projectId,
          repositorySourceFileId: input.repositorySourceFileId ?? null,
          externalTmsFileId: input.externalTmsFileId ?? null,
          sourcePath: input.sourcePath,
          targetLocale,
          status: "draft",
          provenance: "manual",
        })
        .onConflictDoUpdate({
          target: [
            schema.projectImageVariants.projectId,
            schema.projectImageVariants.sourcePath,
            schema.projectImageVariants.targetLocale,
          ],
          set: {
            // Keep the first bound source file. Rebinding a clone after #3343
            // would let deleting that clone CASCADE-delete the shared variant.
            repositorySourceFileId: sql`coalesce(${schema.projectImageVariants.repositorySourceFileId}, excluded.repository_source_file_id)`,
            externalTmsFileId: sql`coalesce(${schema.projectImageVariants.externalTmsFileId}, excluded.external_tms_file_id)`,
            updatedAt: new Date(),
          },
        })
        .returning();
      return row;
    }),
  );

  return rows.filter((row): row is NonNullable<typeof row> => Boolean(row));
}

export async function getImageVariant(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  targetLocale: string;
  db?: typeof db;
}) {
  const database = input.db ?? db;
  const [row] = await database
    .select()
    .from(schema.projectImageVariants)
    .where(
      and(
        eq(schema.projectImageVariants.organizationId, input.organizationId),
        eq(schema.projectImageVariants.projectId, input.projectId),
        eq(schema.projectImageVariants.sourcePath, input.sourcePath),
        eq(schema.projectImageVariants.targetLocale, input.targetLocale),
      ),
    )
    .limit(1);
  return row ?? null;
}

export async function updateImageVariantStatus(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  targetLocale: string;
  status: ProjectImageVariantStatus;
  actorUserId?: string | null;
  repositorySourceFileId?: string | null;
  /** The caller cannot approve: an approved file stays as it is. */
  keepApproved?: boolean;
  db?: typeof db;
}): Promise<Result<typeof schema.projectImageVariants.$inferSelect, ImageVariantError>> {
  const database = input.db ?? db;
  const existing = await getImageVariant(input);
  if (!existing) {
    return err({ code: "variant_not_found" });
  }
  if (
    variantBoundToOtherSourceFile(existing.repositorySourceFileId, input.repositorySourceFileId)
  ) {
    return err({ code: "variant_branch_conflict" });
  }

  const reviewedAt = input.status === "approved" || input.status === "rejected" ? new Date() : null;

  const [updated] = await database
    .update(schema.projectImageVariants)
    .set({
      status: input.status,
      reviewedByUserId: input.actorUserId ?? null,
      reviewedAt,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(schema.projectImageVariants.id, existing.id),
        input.keepApproved ? ne(schema.projectImageVariants.status, "approved") : undefined,
      ),
    )
    .returning();

  if (!updated) {
    return err({ code: input.keepApproved ? "approved_locked" : "variant_not_found" });
  }

  return ok(updated);
}

async function loadSourceImageBytes(input: {
  organizationId: string;
  storedFileId: string;
  targetLocale: string;
}): Promise<
  Result<
    { content: Buffer; contentType: string; filename: string; layerContext: string | null },
    ImageVariantError
  >
> {
  const [file] = await db
    .select({
      id: schema.storedFiles.id,
      contentType: schema.storedFiles.contentType,
      filename: schema.storedFiles.filename,
      metadata: schema.storedFiles.metadata,
      sha256: schema.storedFiles.sha256,
    })
    .from(schema.storedFiles)
    .where(
      and(
        eq(schema.storedFiles.id, input.storedFileId),
        eq(schema.storedFiles.organizationId, input.organizationId),
      ),
    )
    .limit(1);

  if (!file) {
    return err({ code: "source_file_not_found" });
  }

  try {
    const stored = await getStoredFileContent({
      organizationId: input.organizationId,
      fileId: file.id,
    });
    return ok({
      content: stored.content,
      contentType: file.contentType,
      filename: file.filename,
      layerContext: imageTextLayerPrompt(
        readImageTextLayers(file.metadata, file.sha256),
        input.targetLocale,
      ),
    });
  } catch (error) {
    logger.error(
      { fileId: file.id, ...safeErrorLogFields(error) },
      "source image could not be read",
    );
    return err({ code: "source_bytes_missing" });
  }
}

/**
 * The text in a stored image, in reading order: its reviewed text layers when they
 * match the file, otherwise text extracted from the pixels. Used to match glossary
 * terms against an image source and to run glossary QA on a localized image.
 */
export async function readStoredImageText(input: {
  organizationId: string;
  projectId?: string;
  storedFileId: string;
  /** When false, an image without text layers reads as empty instead of calling the model. */
  allowExtraction?: boolean;
  signal?: AbortSignal;
}): Promise<
  Result<string, { code: "source_file_not_found" } | { code: "image_text_unavailable" }>
> {
  const [file] = await db
    .select({
      id: schema.storedFiles.id,
      contentType: schema.storedFiles.contentType,
      metadata: schema.storedFiles.metadata,
      sha256: schema.storedFiles.sha256,
    })
    .from(schema.storedFiles)
    .where(
      and(
        eq(schema.storedFiles.id, input.storedFileId),
        eq(schema.storedFiles.organizationId, input.organizationId),
      ),
    )
    .limit(1);

  if (!file) {
    return err({ code: "source_file_not_found" });
  }

  const layers = readImageTextLayers(file.metadata, file.sha256);
  if (layers) {
    return ok(imageTextFromRegions(layers.regions));
  }
  if (input.allowExtraction === false) {
    return ok("");
  }

  let content: Buffer;
  try {
    ({ content } = await getStoredFileContent({
      organizationId: input.organizationId,
      fileId: file.id,
    }));
  } catch (error) {
    logger.error(
      { fileId: file.id, ...safeErrorLogFields(error) },
      "stored image could not be read",
    );
    return err({ code: "image_text_unavailable" });
  }

  const extracted = await extractImageText({
    content,
    contentType: file.contentType,
    organizationId: input.organizationId,
    projectId: input.projectId,
    fileId: file.id,
    signal: input.signal,
  });
  if (!extracted.ok) {
    return err({ code: "image_text_unavailable" });
  }
  return ok(imageTextFromRegions(extracted.value));
}

export async function fetchImageBytesFromUrl(
  url: string,
  options: { signal?: AbortSignal } = {},
): Promise<Result<{ content: Buffer; contentType: string; filename: string }, ImageVariantError>> {
  try {
    return await withPublicHttpFetch(
      url,
      { method: "GET", redirect: "error", signal: options.signal },
      async (response) => {
        if (!response.ok) {
          return err({
            code: "fetch_failed",
            message: `image fetch failed with status ${response.status}`,
          });
        }

        const contentType =
          (response.headers.get("content-type") ?? "").split(";")[0]?.trim() ?? "";
        if (!contentType.toLowerCase().startsWith("image/")) {
          return err({ code: "unsupported_image_response" });
        }

        const body = await readBoundedResponseBody(response, MAX_PUBLIC_HTTP_RESPONSE_BYTES);
        const content = Buffer.from(body);
        let filename = "image.png";
        try {
          const pathname = new URL(url).pathname;
          const base = pathname.split("/").filter(Boolean).at(-1);
          if (base) {
            filename = base;
          }
        } catch {
          // keep default
        }

        return ok({ content, contentType, filename });
      },
    );
  } catch (error) {
    if (options.signal?.aborted) {
      return err({ code: "aborted" });
    }
    return err({
      code: "fetch_failed",
      message: error instanceof Error ? error.message : "image fetch failed",
    });
  }
}

function mapImageGenerationError(error: unknown, signal?: AbortSignal): ImageVariantError {
  if (signal?.aborted) {
    return { code: "aborted" };
  }
  if (error instanceof ManagedAiCreditAccessError) {
    return { code: "ai_credit_unavailable", message: error.message };
  }

  return {
    code: "localization_failed",
    message: error instanceof Error ? error.message : "image localization failed",
  };
}

export async function localizeAndStoreImageVariant(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  targetLocale: string;
  sourceLocale?: string | null;
  sourceStoredFileId?: string | null;
  sourceUrl?: string | null;
  repositorySourceFileId?: string | null;
  externalTmsFileId?: string | null;
  instructions?: string | null;
  /** Project context for the prompt: glossary, guidelines, project instructions. */
  contextLines?: Array<string | null | undefined>;
  provenance: ProjectImageVariantProvenance;
  sourceJobId?: string | null;
  createdByUserId?: string | null;
  force?: boolean;
  signal?: AbortSignal;
}): Promise<Result<typeof schema.projectImageVariants.$inferSelect, ImageVariantError>> {
  const existing = await getImageVariant({
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourcePath: input.sourcePath,
    targetLocale: input.targetLocale,
  });

  if (
    variantBoundToOtherSourceFile(existing?.repositorySourceFileId, input.repositorySourceFileId)
  ) {
    return err({ code: "variant_branch_conflict" });
  }

  if (existing?.status === "approved" && !input.force) {
    return err({ code: "approved_locked" });
  }

  let sourceBytes: {
    content: Buffer;
    contentType: string;
    filename: string;
    layerContext?: string | null;
  };
  if (input.sourceStoredFileId) {
    const loaded = await loadSourceImageBytes({
      organizationId: input.organizationId,
      storedFileId: input.sourceStoredFileId,
      targetLocale: input.targetLocale,
    });
    if (!loaded.ok) {
      return loaded;
    }
    sourceBytes = loaded.value;
  } else if (input.sourceUrl) {
    const fetched = await fetchImageBytesFromUrl(input.sourceUrl, { signal: input.signal });
    if (!fetched.ok) {
      return fetched;
    }
    sourceBytes = fetched.value;
  } else {
    return err({ code: "source_bytes_missing" });
  }

  const prompt = buildImageLocalizationPrompt({
    attachment: {
      type: "image",
      name: sourceBytes.filename,
      mimeType: sourceBytes.contentType,
      data: sourceBytes.content,
    },
    sourceLocale: input.sourceLocale,
    targetLocale: input.targetLocale,
    instructions: input.instructions,
    contextLines: [sourceBytes.layerContext, ...(input.contextLines ?? [])],
  });

  let localized: { image: Buffer; mimeType: string };
  try {
    const result = await regenerateImageFromAttachment(
      sourceBytes.content,
      sourceBytes.contentType,
      prompt,
      {
        organizationId: input.organizationId,
        projectId: input.projectId,
        operationKey: mediaLocalizationOperationKey(
          `image-localization:variant:${input.projectId}:${input.sourcePath}:${input.targetLocale}`,
        ),
        source: "project_image_variant",
        dimensions: {
          channel: "project",
          project_id: input.projectId,
          target_locale: input.targetLocale,
        },
      },
      { signal: input.signal },
    );
    localized = { image: result.image, mimeType: result.mimeType || "image/png" };
  } catch (error) {
    return err(mapImageGenerationError(error, input.signal));
  }

  // The caller may have moved on (or started a newer generation) while the model ran.
  if (input.signal?.aborted) {
    return err({ code: "aborted" });
  }

  const outputFilename = localizedImageOutputFilename(
    sourceBytes.filename,
    input.targetLocale,
    localized.mimeType,
  );

  const stored = await createStoredFile({
    organizationId: input.organizationId,
    projectId: input.projectId,
    createdByUserId: input.createdByUserId ?? null,
    role: "output",
    sourceKind: "job_output",
    sourceJobId: input.sourceJobId ?? null,
    filename: outputFilename,
    contentType: localized.mimeType,
    content: localized.image,
    metadata: {
      imageLocalizationOutput: true,
      sourcePath: input.sourcePath,
      targetLocale: input.targetLocale,
      ...(input.sourceUrl ? { sourceUrl: input.sourceUrl } : {}),
    },
  });

  await ensureImageVariantsForSourceFile({
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourcePath: input.sourcePath,
    repositorySourceFileId: input.repositorySourceFileId,
    externalTmsFileId: input.externalTmsFileId,
    targetLocales: [input.targetLocale],
  });

  const [updated] = await db
    .update(schema.projectImageVariants)
    .set({
      storedFileId: stored.id,
      status: "needs_review",
      provenance: input.provenance,
      sourceJobId: input.sourceJobId ?? null,
      reviewedByUserId: null,
      reviewedAt: null,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(schema.projectImageVariants.projectId, input.projectId),
        eq(schema.projectImageVariants.sourcePath, input.sourcePath),
        eq(schema.projectImageVariants.targetLocale, input.targetLocale),
        // Generating took a while: someone may have approved the image meanwhile.
        input.force ? undefined : ne(schema.projectImageVariants.status, "approved"),
      ),
    )
    .returning();

  if (!updated) {
    const latest = await getImageVariant(input);
    return err({ code: latest?.status === "approved" ? "approved_locked" : "variant_not_found" });
  }

  return ok(updated);
}

export async function replaceImageVariantBytes(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  targetLocale: string;
  content: Buffer;
  contentType: string;
  filename: string;
  repositorySourceFileId?: string | null;
  externalTmsFileId?: string | null;
  createdByUserId?: string | null;
  force?: boolean;
  baseStoredFileId?: FileVariantBase;
  provenance?: (typeof schema.projectImageVariants.$inferSelect)["provenance"];
  sourceJobId?: string | null;
  status?: ProjectImageVariantStatus;
}): Promise<Result<typeof schema.projectImageVariants.$inferSelect, ImageVariantError>> {
  const existing = await getImageVariant(input);
  if (
    variantBoundToOtherSourceFile(existing?.repositorySourceFileId, input.repositorySourceFileId)
  ) {
    return err({ code: "variant_branch_conflict" });
  }
  if (existing?.status === "approved" && !input.force) {
    return err({ code: "approved_locked" });
  }
  const currentStoredFileId = existing?.storedFileId ?? null;
  const isStale = await isFileVariantStale({
    organizationId: input.organizationId,
    base: input.baseStoredFileId,
    currentStoredFileId,
    content: input.content,
  });
  if (isStale) {
    return err({ code: "stale_base", currentStoredFileId });
  }

  const stored = await createStoredFile({
    organizationId: input.organizationId,
    projectId: input.projectId,
    createdByUserId: input.createdByUserId ?? null,
    role: "asset",
    sourceKind: "chat_upload",
    filename: input.filename,
    contentType: input.contentType,
    content: input.content,
    metadata: {
      imageLocalizationManualUpload: true,
      sourcePath: input.sourcePath,
      targetLocale: input.targetLocale,
    },
  });

  await ensureImageVariantsForSourceFile({
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourcePath: input.sourcePath,
    repositorySourceFileId: input.repositorySourceFileId,
    externalTmsFileId: input.externalTmsFileId,
    targetLocales: [input.targetLocale],
  });

  const status = input.status ?? "needs_review";
  const reviewedAt = status === "approved" || status === "rejected" ? new Date() : null;

  const [updated] = await db
    .update(schema.projectImageVariants)
    .set({
      storedFileId: stored.id,
      status,
      provenance: input.provenance ?? "manual",
      sourceJobId: input.sourceJobId ?? null,
      reviewedByUserId:
        status === "approved" || status === "rejected" ? (input.createdByUserId ?? null) : null,
      reviewedAt,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(schema.projectImageVariants.projectId, input.projectId),
        eq(schema.projectImageVariants.sourcePath, input.sourcePath),
        eq(schema.projectImageVariants.targetLocale, input.targetLocale),
        fileVariantStillAt(
          schema.projectImageVariants.storedFileId,
          input.baseStoredFileId === undefined ? undefined : currentStoredFileId,
        ),
        input.force ? undefined : ne(schema.projectImageVariants.status, "approved"),
      ),
    )
    .returning();

  if (!updated) {
    const latest = await getImageVariant(input);
    if (
      latest &&
      input.baseStoredFileId !== undefined &&
      latest.storedFileId !== currentStoredFileId
    ) {
      // Someone else's save landed after this one was checked.
      return err({ code: "stale_base", currentStoredFileId: latest.storedFileId });
    }
    return err({ code: latest?.status === "approved" ? "approved_locked" : "variant_not_found" });
  }

  return ok(updated);
}

/**
 * Runs a targeted AI edit (markup, comment, erase, remove background) on the
 * locale's current image and stores the result as the locale's new variant,
 * back in review. `image` is the current variant as prepared by the editor
 * (marks and pins drawn on it); `mask`, when sent, marks the only area the
 * model may redraw; `references` are the comment notes' reference images.
 */
export async function editAndStoreImageVariant(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  targetLocale: string;
  request: ImageEditRequest;
  image: Buffer;
  mask?: Buffer | null;
  references?: Buffer[];
  repositorySourceFileId?: string | null;
  createdByUserId?: string | null;
  force?: boolean;
  /** The image the person drew on. Left out by older clients. */
  baseStoredFileId?: FileVariantBase;
  signal?: AbortSignal;
}): Promise<Result<typeof schema.projectImageVariants.$inferSelect, ImageVariantError>> {
  const existing = await getImageVariant(input);
  if (!existing?.storedFileId) {
    return err({ code: "variant_not_found" });
  }
  const currentStoredFileId = existing.storedFileId;
  if (
    variantBoundToOtherSourceFile(existing.repositorySourceFileId, input.repositorySourceFileId)
  ) {
    return err({ code: "variant_branch_conflict" });
  }
  // Checked before the approval: that is about an image the person has not seen.
  if (input.baseStoredFileId !== undefined && input.baseStoredFileId !== currentStoredFileId) {
    return err({ code: "stale_base", currentStoredFileId });
  }
  if (existing.status === "approved" && !input.force) {
    return err({ code: "approved_locked" });
  }

  let edited: { image: Buffer; mimeType: string };
  try {
    const result = await regenerateImageFromAttachment(
      input.image,
      "image/png",
      imageEditPrompt(input.request),
      {
        organizationId: input.organizationId,
        projectId: input.projectId,
        operationKey: mediaLocalizationOperationKey(
          `image-edit:${input.request.kind}:${input.projectId}:${input.sourcePath}:${input.targetLocale}`,
        ),
        source: "project_image_variant",
        dimensions: {
          channel: "project",
          project_id: input.projectId,
          target_locale: input.targetLocale,
          image_edit_kind: input.request.kind,
        },
      },
      {
        signal: input.signal,
        ...(input.mask && imageEditUsesMask(input.request.kind) ? { mask: input.mask } : {}),
        ...(input.references?.length ? { references: input.references } : {}),
        transparentBackground: input.request.kind === "removeBackground",
      },
    );
    edited = { image: result.image, mimeType: result.mimeType || "image/png" };
  } catch (error) {
    return err(mapImageGenerationError(error, input.signal));
  }

  if (input.signal?.aborted) {
    return err({ code: "aborted" });
  }

  const stored = await createStoredFile({
    organizationId: input.organizationId,
    projectId: input.projectId,
    createdByUserId: input.createdByUserId ?? null,
    role: "output",
    sourceKind: "job_output",
    sourceJobId: null,
    filename: localizedImageOutputFilename(
      path.basename(input.sourcePath),
      input.targetLocale,
      edited.mimeType,
    ),
    contentType: edited.mimeType,
    content: edited.image,
    metadata: {
      imageLocalizationOutput: true,
      imageEdit: input.request.kind,
      previousStoredFileId: existing.storedFileId,
      sourcePath: input.sourcePath,
      targetLocale: input.targetLocale,
    },
  });

  const [updated] = await db
    .update(schema.projectImageVariants)
    .set({
      storedFileId: stored.id,
      status: "needs_review",
      provenance: "agent",
      reviewedByUserId: null,
      reviewedAt: null,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(schema.projectImageVariants.id, existing.id),
        // The edit took a while: someone may have saved or approved an image meanwhile.
        fileVariantStillAt(schema.projectImageVariants.storedFileId, currentStoredFileId),
        input.force ? undefined : ne(schema.projectImageVariants.status, "approved"),
      ),
    )
    .returning();

  if (!updated) {
    const latest = await getImageVariant(input);
    if (!latest) {
      return err({ code: "variant_not_found" });
    }
    return latest.storedFileId === currentStoredFileId
      ? err({ code: "approved_locked" })
      : err({ code: "stale_base", currentStoredFileId: latest.storedFileId });
  }

  return ok(updated);
}
