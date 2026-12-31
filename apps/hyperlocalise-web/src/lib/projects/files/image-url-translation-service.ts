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
import { and, eq, ne } from "drizzle-orm";

import {
  buildImageLocalizationPrompt,
  localizedImageOutputFilename,
} from "@/lib/agents/image-localization";
import { regenerateImageFromAttachment } from "@/lib/agents/image-generation";
import { extractImageText } from "@/lib/agents/image-text-extraction";
import { mediaLocalizationOperationKey } from "@/lib/billing/media-localization-operation-key";
import { ManagedAiCreditAccessError } from "@/lib/billing/managed-ai-credit";
import { db, schema } from "@/lib/database/client";
import {
  recordProjectTranslationRevisions,
  revisionActorForProvenance,
  writeProjectTranslations,
} from "@/lib/projects/translations/project-translation-revisions";
import { createStoredFile } from "@/lib/file-storage/records";
import { imageTextFromRegions } from "@/lib/projects/files/image-translation-context";
import { loadProjectImageTranslationContextLines } from "@/lib/projects/files/image-translation-context-loader";
import { fetchImageBytesFromUrl } from "@/lib/projects/files/image-variant-service";
import { publicMediaAssetUrl, publicMediaMetadata } from "@/lib/projects/files/public-media";
import { err, ok, type Result } from "@/lib/primitives/result/results";
import { tagSyncChanges, userOrSystemSyncActor } from "@/lib/sync/sync-changes";

export const IMAGE_URL_CONTENT_KIND = "image_url" as const;

export type ImageUrlContentKindError =
  | { code: "key_not_found" }
  | { code: "fetch_failed"; message: string }
  | { code: "unsupported_image_response" }
  | {
      code: "ai_credit_insufficient";
      requiredAmountUsd: number;
      remainingAmountUsd: number;
    }
  | { code: "ai_credit_unavailable"; message: string }
  | { code: "localization_failed"; message: string }
  | { code: "approved_locked" }
  | { code: "aborted" };

export function isImageUrlContentKind(metadata: Record<string, unknown> | null | undefined) {
  return metadata?.contentKind === IMAGE_URL_CONTENT_KIND;
}

export async function setTranslationKeyTreatAsImage(input: {
  organizationId: string;
  projectId: string;
  translationKeyId: string;
  treatAsImage: boolean;
  /** The person changing the key. */
  actorUserId: string;
}): Promise<Result<typeof schema.projectTranslationKeys.$inferSelect, ImageUrlContentKindError>> {
  const [key] = await db
    .select()
    .from(schema.projectTranslationKeys)
    .where(
      and(
        eq(schema.projectTranslationKeys.id, input.translationKeyId),
        eq(schema.projectTranslationKeys.organizationId, input.organizationId),
        eq(schema.projectTranslationKeys.projectId, input.projectId),
      ),
    )
    .limit(1);

  if (!key) {
    return err({ code: "key_not_found" });
  }

  const metadata = { ...key.metadata };
  if (input.treatAsImage) {
    metadata.contentKind = IMAGE_URL_CONTENT_KIND;
  } else if (metadata.contentKind === IMAGE_URL_CONTENT_KIND) {
    delete metadata.contentKind;
  }

  const [updated] = await db.transaction(async (tx) => {
    await tagSyncChanges(tx, { actor: { actorKind: "user", actorUserId: input.actorUserId } });
    return tx
      .update(schema.projectTranslationKeys)
      .set({ metadata, updatedAt: new Date() })
      .where(eq(schema.projectTranslationKeys.id, key.id))
      .returning();
  });

  if (!updated) {
    return err({ code: "key_not_found" });
  }

  return ok(updated);
}

export async function localizeImageUrlTranslation(input: {
  organizationId: string;
  projectId: string;
  translationKeyId: string;
  targetLocale: string;
  sourceLocale?: string | null;
  origin?: string | null;
  instructions?: string | null;
  contextLines?: readonly (string | null | undefined)[];
  actorUserId?: string | null;
  force?: boolean;
  signal?: AbortSignal;
}): Promise<
  Result<
    {
      translation: typeof schema.projectTranslations.$inferSelect;
      assetUrl: string;
      storedFileId: string;
    },
    ImageUrlContentKindError
  >
> {
  const [key] = await db
    .select()
    .from(schema.projectTranslationKeys)
    .where(
      and(
        eq(schema.projectTranslationKeys.id, input.translationKeyId),
        eq(schema.projectTranslationKeys.organizationId, input.organizationId),
        eq(schema.projectTranslationKeys.projectId, input.projectId),
      ),
    )
    .limit(1);

  if (!key) {
    return err({ code: "key_not_found" });
  }

  const [existingTranslation] = await db
    .select()
    .from(schema.projectTranslations)
    .where(
      and(
        eq(schema.projectTranslations.translationKeyId, key.id),
        eq(schema.projectTranslations.targetLocale, input.targetLocale),
      ),
    )
    .limit(1);

  if (existingTranslation?.status === "approved" && !input.force) {
    return err({ code: "approved_locked" });
  }

  const fetched = await fetchImageBytesFromUrl(key.sourceText, { signal: input.signal });
  if (!fetched.ok) {
    if (fetched.error.code === "aborted") {
      return err({ code: "aborted" });
    }
    if (fetched.error.code === "fetch_failed") {
      return err({ code: "fetch_failed", message: fetched.error.message });
    }
    if (fetched.error.code === "unsupported_image_response") {
      return err({ code: "unsupported_image_response" });
    }
    return err({
      code: "fetch_failed",
      message: "image fetch failed",
    });
  }

  const contextLines =
    input.contextLines ??
    (await loadProjectImageTranslationContextLines({
      organizationId: input.organizationId,
      projectId: input.projectId,
      targetLocale: input.targetLocale,
      sourceLocale: input.sourceLocale,
      readSourceText: async () => {
        const regions = await extractImageText({
          content: fetched.value.content,
          contentType: fetched.value.contentType,
          organizationId: input.organizationId,
          projectId: input.projectId,
          fileId: key.id,
          signal: input.signal,
        });
        return regions.ok ? imageTextFromRegions(regions.value) : "";
      },
    }));

  const prompt = buildImageLocalizationPrompt({
    attachment: {
      type: "image",
      name: fetched.value.filename,
      mimeType: fetched.value.contentType,
      data: fetched.value.content,
    },
    sourceLocale: input.sourceLocale,
    targetLocale: input.targetLocale,
    instructions: input.instructions,
    contextLines: [...contextLines],
  });

  let localized: { image: Buffer; mimeType: string };
  try {
    const result = await regenerateImageFromAttachment(
      fetched.value.content,
      fetched.value.contentType,
      prompt,
      {
        organizationId: input.organizationId,
        projectId: input.projectId,
        operationKey: mediaLocalizationOperationKey(
          `image-localization:url:${input.projectId}:${input.translationKeyId}:${input.targetLocale}`,
        ),
        source: "project_image_url_translation",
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
    if (input.signal?.aborted) {
      return err({ code: "aborted" });
    }
    if (error instanceof ManagedAiCreditAccessError) {
      return err({ code: "ai_credit_unavailable", message: error.message });
    }
    return err({
      code: "localization_failed",
      message: error instanceof Error ? error.message : "image localization failed",
    });
  }

  // The caller may have moved on (or started a newer generation) while the model ran.
  if (input.signal?.aborted) {
    return err({ code: "aborted" });
  }

  const stored = await createStoredFile({
    organizationId: input.organizationId,
    projectId: input.projectId,
    createdByUserId: input.actorUserId ?? null,
    role: "output",
    sourceKind: "job_output",
    filename: localizedImageOutputFilename(
      fetched.value.filename,
      input.targetLocale,
      localized.mimeType,
    ),
    contentType: localized.mimeType,
    content: localized.image,
    metadata: publicMediaMetadata({
      imageLocalizationOutput: true,
      contentKind: IMAGE_URL_CONTENT_KIND,
      translationKeyId: key.id,
      sourceUrl: key.sourceText,
      targetLocale: input.targetLocale,
    }),
  });

  const assetUrl = publicMediaAssetUrl({
    fileId: stored.id,
    origin: input.origin,
  });

  const metadata = { ...key.metadata, contentKind: IMAGE_URL_CONTENT_KIND };
  const translation = await writeProjectTranslations(
    db,
    {
      organizationId: input.organizationId,
      translationKeyIds: [key.id],
      targetLocales: [input.targetLocale],
      actor: { actorKind: "agent", actorUserId: input.actorUserId ?? null },
    },
    async (tx, before) => {
      await tx
        .update(schema.projectTranslationKeys)
        .set({ metadata, updatedAt: new Date() })
        .where(eq(schema.projectTranslationKeys.id, key.id));
      const [translation] = await tx
        .insert(schema.projectTranslations)
        .values({
          organizationId: input.organizationId,
          projectId: input.projectId,
          translationKeyId: key.id,
          targetLocale: input.targetLocale,
          text: assetUrl,
          status: "needs_review",
          provenance: "agent",
          origin: "machine",
          metadata: {
            contentKind: IMAGE_URL_CONTENT_KIND,
            storedFileId: stored.id,
          },
        })
        .onConflictDoUpdate({
          target: [
            schema.projectTranslations.translationKeyId,
            schema.projectTranslations.targetLocale,
          ],
          set: {
            text: assetUrl,
            status: "needs_review",
            provenance: "agent",
            origin: "machine",
            reviewedByUserId: null,
            reviewedAt: null,
            metadata: {
              contentKind: IMAGE_URL_CONTENT_KIND,
              storedFileId: stored.id,
            },
            updatedAt: new Date(),
          },
          // An approval that landed since the check above stays.
          setWhere: input.force ? undefined : ne(schema.projectTranslations.status, "approved"),
        })
        .returning();
      if (translation) {
        await recordProjectTranslationRevisions(tx, {
          before,
          saved: [translation],
          actor: {
            actorKind: revisionActorForProvenance(translation.provenance).actorKind,
            actorUserId: input.actorUserId ?? null,
          },
        });
      }
      return translation;
    },
  );

  if (!translation) {
    return err({ code: input.force ? "key_not_found" : "approved_locked" });
  }

  return ok({ translation, assetUrl, storedFileId: stored.id });
}

export async function replaceImageUrlTranslationBytes(input: {
  organizationId: string;
  projectId: string;
  translationKeyId: string;
  targetLocale: string;
  origin?: string | null;
  content: Buffer;
  contentType: string;
  filename: string;
  actorUserId?: string | null;
  force?: boolean;
}): Promise<
  Result<
    {
      translation: typeof schema.projectTranslations.$inferSelect;
      assetUrl: string;
      storedFileId: string;
    },
    ImageUrlContentKindError
  >
> {
  const [key] = await db
    .select()
    .from(schema.projectTranslationKeys)
    .where(
      and(
        eq(schema.projectTranslationKeys.id, input.translationKeyId),
        eq(schema.projectTranslationKeys.organizationId, input.organizationId),
        eq(schema.projectTranslationKeys.projectId, input.projectId),
      ),
    )
    .limit(1);

  if (!key) {
    return err({ code: "key_not_found" });
  }

  const [existingTranslation] = await db
    .select()
    .from(schema.projectTranslations)
    .where(
      and(
        eq(schema.projectTranslations.translationKeyId, key.id),
        eq(schema.projectTranslations.targetLocale, input.targetLocale),
      ),
    )
    .limit(1);

  if (existingTranslation?.status === "approved" && !input.force) {
    return err({ code: "approved_locked" });
  }

  const stored = await createStoredFile({
    organizationId: input.organizationId,
    projectId: input.projectId,
    createdByUserId: input.actorUserId ?? null,
    role: "asset",
    sourceKind: "chat_upload",
    filename: input.filename,
    contentType: input.contentType,
    content: input.content,
    metadata: publicMediaMetadata({
      imageLocalizationManualUpload: true,
      contentKind: IMAGE_URL_CONTENT_KIND,
      translationKeyId: key.id,
      targetLocale: input.targetLocale,
    }),
  });

  const assetUrl = publicMediaAssetUrl({
    fileId: stored.id,
    origin: input.origin,
  });

  const metadata = { ...key.metadata, contentKind: IMAGE_URL_CONTENT_KIND };
  const translation = await writeProjectTranslations(
    db,
    {
      organizationId: input.organizationId,
      translationKeyIds: [key.id],
      targetLocales: [input.targetLocale],
      actor: userOrSystemSyncActor(input.actorUserId),
    },
    async (tx, before) => {
      await tx
        .update(schema.projectTranslationKeys)
        .set({ metadata, updatedAt: new Date() })
        .where(eq(schema.projectTranslationKeys.id, key.id));
      const [translation] = await tx
        .insert(schema.projectTranslations)
        .values({
          organizationId: input.organizationId,
          projectId: input.projectId,
          translationKeyId: key.id,
          targetLocale: input.targetLocale,
          text: assetUrl,
          status: "needs_review",
          provenance: "manual",
          // A person's own asset: always new text, so human.
          origin: "human",
          metadata: {
            contentKind: IMAGE_URL_CONTENT_KIND,
            storedFileId: stored.id,
          },
        })
        .onConflictDoUpdate({
          target: [
            schema.projectTranslations.translationKeyId,
            schema.projectTranslations.targetLocale,
          ],
          set: {
            text: assetUrl,
            status: "needs_review",
            provenance: "manual",
            // A person's own asset: always new text, so human.
            origin: "human",
            reviewedByUserId: null,
            reviewedAt: null,
            metadata: {
              contentKind: IMAGE_URL_CONTENT_KIND,
              storedFileId: stored.id,
            },
            updatedAt: new Date(),
          },
          // An approval that landed since the check above stays.
          setWhere: input.force ? undefined : ne(schema.projectTranslations.status, "approved"),
        })
        .returning();
      if (translation) {
        await recordProjectTranslationRevisions(tx, {
          before,
          saved: [translation],
          actor: {
            actorKind: revisionActorForProvenance(translation.provenance).actorKind,
            actorUserId: input.actorUserId ?? null,
          },
        });
      }
      return translation;
    },
  );

  if (!translation) {
    return err({ code: input.force ? "key_not_found" : "approved_locked" });
  }

  return ok({ translation, assetUrl, storedFileId: stored.id });
}
