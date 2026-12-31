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
import { writeApprovedTranslationsToProjectMemoriesSafely } from "@/lib/memory/write-approved-project-translations";
import { captureNativeCatTranslationReporting } from "@/lib/projects/content-editor/native-cat-reporting-capture";
import { and, eq } from "drizzle-orm";

import type {
  ProjectFileContentEditorComment,
  ProjectFileContentEditorQueueFile,
  ProjectFileContentEditorSegment,
  ProjectFileContentEditorTranslation,
} from "@/api/routes/project/project.schema";
import { legacyNativeContentEditorSegmentLimit } from "@/api/routes/project/project.schema";
import { db, schema } from "@/lib/database/client";
import { createLogger } from "@/lib/log";
import {
  getLatestRepositorySourceFileVersion,
  getStoredFileContent,
} from "@/lib/file-storage/records";
import {
  isHashedHtmlEntryKey,
  isHtmlTranslationSourcePath,
  rewriteHashedHtmlSegmentKeys,
} from "@/lib/projects/files/html-ingest-entries";
import { NativeContentEditorCommentService } from "@/lib/projects/content-editor/native-content-editor-comment-service";
import {
  CAT_ALL_FILES_FILENAME,
  CONTENT_EDITOR_ALL_FILES_SOURCE_PATH,
  isContentEditorAllFilesSourcePath,
} from "@/lib/projects/content-editor-all-files";
import {
  buildCatFilePagination,
  type ProjectFileContentEditorPaginationInput,
} from "@/lib/projects/content-editor/project-file-content-editor-pagination";
import {
  isCatQueueFilterEmpty,
  type ContentEditorAdvancedQueueFilter,
} from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";
import {
  wholeFileMatchesAdvancedQueueFilter,
  type WholeFileQueueSubject,
} from "@/lib/projects/content-editor/native-content-editor-whole-file-filter";
import { getImageVariant, projectImageAssetPath } from "@/lib/projects/files/image-variant-service";
import {
  IMAGE_URL_CONTENT_KIND,
  isImageUrlContentKind,
} from "@/lib/projects/files/image-url-translation-service";
import { getVideoVariant, projectVideoAssetPath } from "@/lib/projects/files/video-variant-service";
import { requeueKeylessOfficeSourceIngest } from "@/lib/projects/files/office-legacy-reingest";
import { projectOfficeTranslationDownloadPath } from "@/lib/projects/files/office-translation-download";
import { projectHtmlTranslationDownloadPath } from "@/lib/projects/files/html-translation-download";
import {
  VIDEO_URL_CONTENT_KIND,
  isVideoUrlContentKind,
} from "@/lib/projects/files/video-url-translation-service";
import { ProjectServiceBase } from "@/lib/projects/project-service-base";
import {
  projectTranslationRevisionColumns,
  recordProjectTranslationRevisions,
  revisionActorForProvenance,
  syncActorForRevisionActor,
  writeProjectTranslations,
  type TranslationRevisionActor,
} from "@/lib/projects/translations/project-translation-revisions";
import {
  nextTranslationOrigin,
  translationOriginWriterForProvenance,
} from "@/lib/projects/translations/translation-origin-rule";
import { ProjectTranslationService } from "@/lib/projects/translations/project-translation-service";
import {
  inferSupportedDocumentTranslationFileFormat,
  inferSupportedImageTranslationFileFormat,
  inferSupportedOfficeTranslationFileFormat,
  inferSupportedPdfTranslationFileFormat,
  inferSupportedVideoTranslationFileFormat,
  inferSupportedWholeFileTranslationFileFormat,
  looksLikeImageUrl,
  looksLikeVideoUrl,
} from "@/lib/translation/file-formats";
import { resolveLottieSourceKind } from "@/lib/translation/lottie/lottie-translation-export";

const logger = createLogger("native-content-editor-service");

function filenameFromSourcePath(sourcePath: string) {
  return sourcePath.split("/").at(-1) ?? sourcePath;
}

export function fileBackedCatSegmentIds(
  sourceFileId: string | null | undefined,
  sourcePath: string,
) {
  const ids = new Set<string>();
  if (sourceFileId) {
    ids.add(sourceFileId);
  }
  ids.add(`binary:${sourcePath}`);
  ids.add(`image:${sourcePath}`);
  ids.add(`video:${sourcePath}`);
  return [...ids];
}

export function isFileBackedCatSegmentId(
  externalStringId: string,
  sourceFileId: string | null | undefined,
  sourcePath: string,
) {
  return fileBackedCatSegmentIds(sourceFileId, sourcePath).includes(externalStringId);
}

function isUnfilteredCatKeyQuery(pagination: {
  search?: string;
  queueFilter?: string;
  queueFilterQualifier?: string;
  advancedFilter?: ContentEditorAdvancedQueueFilter;
}) {
  return (
    !pagination.search &&
    (!pagination.queueFilter || pagination.queueFilter === "all") &&
    !pagination.queueFilterQualifier &&
    // How the search matches changes nothing without a search.
    isCatQueueFilterEmpty({
      ...pagination.advancedFilter,
      wholeWord: undefined,
      regex: undefined,
    })
  );
}

function publicDocumentView(
  loaded: NonNullable<ProjectFileContentEditorQueueFile["documentView"]> & {
    hasTarget: boolean;
    approvalStatus: string | null;
  },
): NonNullable<ProjectFileContentEditorQueueFile["documentView"]> {
  return {
    externalStringId: loaded.externalStringId,
    sourceAssetUrl: loaded.sourceAssetUrl,
    targetAssetUrl: loaded.targetAssetUrl,
    imageVariantId: loaded.imageVariantId,
  };
}

function retainWholeFileSegments(
  file: ProjectFileContentEditorQueueFile,
  subject: WholeFileQueueSubject,
  advancedFilter: ContentEditorAdvancedQueueFilter | undefined,
): ProjectFileContentEditorQueueFile {
  if (wholeFileMatchesAdvancedQueueFilter(subject, advancedFilter)) {
    return file;
  }
  return { ...file, segments: [] };
}

function binaryFileExternalStringId(sourceFileId: string, sourcePath: string) {
  return sourceFileId || `binary:${sourcePath}`;
}

function imageFileExternalStringId(sourceFileId: string, sourcePath: string) {
  return binaryFileExternalStringId(sourceFileId, sourcePath);
}

function videoFileExternalStringId(sourceFileId: string, sourcePath: string) {
  return binaryFileExternalStringId(sourceFileId, sourcePath);
}

function officeFileExternalStringId(sourceFileId: string, sourcePath: string) {
  return binaryFileExternalStringId(sourceFileId, sourcePath);
}

function documentFileExternalStringId(sourceFileId: string, sourcePath: string) {
  return binaryFileExternalStringId(sourceFileId, sourcePath);
}

function toCatTranslation(row: {
  id: string;
  text: string;
  status: "draft" | "needs_review" | "approved" | "rejected";
  contentKind?: ProjectFileContentEditorTranslation["contentKind"];
  targetAssetUrl?: string | null;
  imageVariantId?: string | null;
}): ProjectFileContentEditorTranslation {
  return {
    text: row.text,
    externalTranslationId: row.id,
    isApproved: row.status === "approved",
    ...(row.contentKind ? { contentKind: row.contentKind } : {}),
    ...(row.targetAssetUrl !== undefined ? { targetAssetUrl: row.targetAssetUrl } : {}),
    ...(row.imageVariantId !== undefined ? { imageVariantId: row.imageVariantId } : {}),
    status: row.status,
  };
}

function mapTextSegment(
  key: {
    id: string;
    key: string;
    sourceText: string;
    context: string | null;
    type: string | null;
    maxLength: number | null;
    metadata: Record<string, unknown> | null;
    isHidden?: boolean;
    sourcePath?: string;
  },
  options?: { includeSourcePath?: boolean },
): ProjectFileContentEditorSegment {
  const isVideoUrl = isVideoUrlContentKind(key.metadata);
  const isImageUrl = isImageUrlContentKind(key.metadata);
  const contentKind = isVideoUrl
    ? VIDEO_URL_CONTENT_KIND
    : isImageUrl
      ? IMAGE_URL_CONTENT_KIND
      : undefined;
  const looksLikeImage = looksLikeImageUrl(key.sourceText);
  const looksLikeVideo = looksLikeVideoUrl(key.sourceText);

  return {
    externalStringId: key.id,
    key: key.key,
    sourceText: key.sourceText,
    context: key.context,
    type: key.type,
    ...(key.maxLength != null && key.maxLength > 0 ? { maxLength: key.maxLength } : {}),
    ...(key.isHidden ? { isHidden: true as const } : {}),
    ...(contentKind ? { contentKind } : {}),
    ...(contentKind === IMAGE_URL_CONTENT_KIND || contentKind === VIDEO_URL_CONTENT_KIND
      ? { sourceAssetUrl: key.sourceText }
      : {}),
    ...(looksLikeImage || isImageUrl ? { looksLikeImageUrl: looksLikeImage || isImageUrl } : {}),
    ...(looksLikeVideo || isVideoUrl ? { looksLikeVideoUrl: looksLikeVideo || isVideoUrl } : {}),
    ...(options?.includeSourcePath && key.sourcePath ? { sourcePath: key.sourcePath } : {}),
  };
}

export class NativeContentEditorService extends ProjectServiceBase {
  private readonly translations: ProjectTranslationService;
  private readonly comments: NativeContentEditorCommentService;

  constructor(
    database: typeof db = db,
    translations: ProjectTranslationService = new ProjectTranslationService(database),
    comments?: NativeContentEditorCommentService,
  ) {
    super(database, "projects.cat");
    this.translations = translations;
    this.comments = comments ?? new NativeContentEditorCommentService(database, translations);
  }

  async getCatFile(input: {
    organizationId: string;
    projectId: string;
    sourcePath: string;
    targetLocale: string;
    canEditTranslations: boolean;
    organizationSlug: string;
    pagination?: ProjectFileContentEditorPaginationInput;
    sourcePaths?: readonly string[] | null;
    branchName?: string | null;
  }): Promise<ProjectFileContentEditorQueueFile | null> {
    if (isContentEditorAllFilesSourcePath(input.sourcePath)) {
      return this.getAllFilesCatQueue(input);
    }

    const sourceFile = await this.translations.getRepositorySourceFileByPath({
      organizationId: input.organizationId,
      projectId: input.projectId,
      sourcePath: input.sourcePath,
      branchName: input.branchName,
    });

    if (!sourceFile) {
      return null;
    }

    const wholeFileFilter = {
      createdAt: sourceFile.createdAt,
      updatedAt: sourceFile.updatedAt,
      advancedFilter: input.pagination?.advancedFilter,
    };

    if (inferSupportedImageTranslationFileFormat(input.sourcePath)) {
      return this.withSourceIngest(
        input,
        await this.buildImageCatFileResponse({
          input,
          sourceFileId: sourceFile.id,
          ...wholeFileFilter,
        }),
      );
    }

    if (inferSupportedVideoTranslationFileFormat(input.sourcePath)) {
      return this.withSourceIngest(
        input,
        await this.buildVideoCatFileResponse({
          input,
          sourceFileId: sourceFile.id,
          ...wholeFileFilter,
        }),
      );
    }

    const isOffice = Boolean(inferSupportedOfficeTranslationFileFormat(input.sourcePath));
    if (
      isOffice &&
      !(await this.hasKeysForFile({ ...input, repositorySourceFileId: sourceFile.id }))
    ) {
      await requeueKeylessOfficeSourceIngest({
        organizationId: input.organizationId,
        projectId: input.projectId,
        sourcePath: input.sourcePath,
      }).catch((error: unknown) => {
        logger.warn(
          {
            repositorySourceFileId: sourceFile.id,
            errorName: error instanceof Error ? error.name : "unknown",
          },
          "failed to requeue Office ingest",
        );
      });
      return this.withSourceIngest(
        input,
        await this.buildOfficeCatFileResponse({
          input,
          sourceFileId: sourceFile.id,
          ...wholeFileFilter,
        }),
      );
    }

    const documentFormat = inferSupportedDocumentTranslationFileFormat(input.sourcePath);
    const isDocument = Boolean(documentFormat);
    const isHtml = documentFormat === "html";
    const isPdf = Boolean(inferSupportedPdfTranslationFileFormat(input.sourcePath));
    // The file view shows what the download writes: the saved file, or the strings once they
    // changed after it, so a translated string shows in the document.
    const translationDownloadPath = projectHtmlTranslationDownloadPath({
      organizationSlug: input.organizationSlug,
      projectId: input.projectId,
      sourcePath: input.sourcePath,
      targetLocale: input.targetLocale,
      branchName: input.branchName,
    });
    const loadKeyedFileDocumentView = async () =>
      isHtml
        ? await this.loadGeneratedTranslationFileDocumentView({
            input,
            sourceFileId: sourceFile.id,
            targetDownloadPath: translationDownloadPath,
          })
        : documentFormat === "markdown" || documentFormat === "mdx" || documentFormat === "txt"
          ? {
              ...publicDocumentView(
                await this.loadDocumentView({ input, sourceFileId: sourceFile.id }),
              ),
              targetAssetUrl: translationDownloadPath,
            }
          : isDocument
            ? publicDocumentView(
                await this.loadDocumentView({ input, sourceFileId: sourceFile.id }),
              )
            : isOffice || isPdf
              ? await this.loadGeneratedTranslationFileDocumentView({
                  input,
                  sourceFileId: sourceFile.id,
                })
              : undefined;
    const paginationInput = input.pagination ?? {
      offset: 0,
      limit: legacyNativeContentEditorSegmentLimit,
      search: undefined,
      queueFilter: "all",
      queueSort: "file_order",
      paginated: false,
    };

    if (!paginationInput.paginated) {
      const keys = await this.translations.listKeysForFile({
        organizationId: input.organizationId,
        projectId: input.projectId,
        repositorySourceFileId: sourceFile.id,
        limit: legacyNativeContentEditorSegmentLimit + 1,
      });

      if (isDocument && keys.length === 0 && isUnfilteredCatKeyQuery(paginationInput)) {
        return this.withSourceIngest(
          input,
          await this.buildDocumentCatFileResponse({
            input,
            sourceFileId: sourceFile.id,
            ...wholeFileFilter,
          }),
        );
      }

      const truncated = keys.length > legacyNativeContentEditorSegmentLimit;
      const visibleKeys = truncated ? keys.slice(0, legacyNativeContentEditorSegmentLimit) : keys;

      return this.withSourceIngest(
        input,
        await this.buildCatFileResponse({
          input,
          visibleKeys,
          truncated,
          pagination: undefined,
          documentView: await loadKeyedFileDocumentView(),
        }),
      );
    }

    const [totalCount, keys] = await Promise.all([
      this.translations.countKeysForFile({
        organizationId: input.organizationId,
        projectId: input.projectId,
        repositorySourceFileId: sourceFile.id,
        targetLocale: input.targetLocale,
        search: paginationInput.search,
        queueFilter: paginationInput.queueFilter,
        queueFilterQualifier: paginationInput.queueFilterQualifier,
        advancedFilter: paginationInput.advancedFilter,
      }),
      this.translations.listKeysForFile({
        organizationId: input.organizationId,
        projectId: input.projectId,
        repositorySourceFileId: sourceFile.id,
        targetLocale: input.targetLocale,
        limit: paginationInput.limit,
        offset: paginationInput.offset,
        search: paginationInput.search,
        queueFilter: paginationInput.queueFilter,
        queueFilterQualifier: paginationInput.queueFilterQualifier,
        advancedFilter: paginationInput.advancedFilter,
        queueSort: paginationInput.queueSort,
      }),
    ]);

    const pagination = buildCatFilePagination({
      offset: paginationInput.offset,
      limit: paginationInput.limit,
      returnedCount: keys.length,
      totalCount,
    });

    if (isDocument && totalCount === 0 && isUnfilteredCatKeyQuery(paginationInput)) {
      return this.withSourceIngest(
        input,
        await this.buildDocumentCatFileResponse({
          input,
          sourceFileId: sourceFile.id,
          ...wholeFileFilter,
        }),
      );
    }

    return this.withSourceIngest(
      input,
      await this.buildCatFileResponse({
        input,
        visibleKeys: keys,
        truncated: pagination.hasMore,
        pagination,
        documentView: await loadKeyedFileDocumentView(),
      }),
    );
  }

  private async withSourceIngest(
    input: {
      organizationId: string;
      projectId: string;
      sourcePath: string;
      branchName?: string | null;
    },
    file: ProjectFileContentEditorQueueFile,
  ): Promise<ProjectFileContentEditorQueueFile> {
    const latestVersion = await getLatestRepositorySourceFileVersion({
      organizationId: input.organizationId,
      projectId: input.projectId,
      sourcePath: input.sourcePath,
      branchName: input.branchName,
      db: this.database,
    });
    if (!latestVersion) {
      return file;
    }

    return {
      ...file,
      ingestState: latestVersion.ingestState,
      ...(latestVersion.ingestError ? { ingestError: latestVersion.ingestError } : {}),
    };
  }

  private async buildImageCatFileResponse(input: {
    input: {
      organizationId: string;
      projectId: string;
      sourcePath: string;
      targetLocale: string;
      canEditTranslations: boolean;
      organizationSlug: string;
      branchName?: string | null;
    };
    sourceFileId: string;
    createdAt?: Date | null;
    updatedAt?: Date | null;
    advancedFilter?: ContentEditorAdvancedQueueFilter;
  }): Promise<ProjectFileContentEditorQueueFile> {
    const [latestVersion, variant] = await Promise.all([
      getLatestRepositorySourceFileVersion({
        organizationId: input.input.organizationId,
        projectId: input.input.projectId,
        sourcePath: input.input.sourcePath,
        branchName: input.input.branchName,
        db: this.database,
      }),
      getImageVariant({
        organizationId: input.input.organizationId,
        projectId: input.input.projectId,
        sourcePath: input.input.sourcePath,
        targetLocale: input.input.targetLocale,
        db: this.database,
      }),
    ]);

    const sourceStoredFileId = latestVersion?.storedFileId ?? null;
    const targetStoredFileId = variant?.storedFileId ?? null;
    const sourceAssetUrl = sourceStoredFileId
      ? projectImageAssetPath({
          organizationSlug: input.input.organizationSlug,
          projectId: input.input.projectId,
          fileId: sourceStoredFileId,
        })
      : null;
    const targetAssetUrl = targetStoredFileId
      ? projectImageAssetPath({
          organizationSlug: input.input.organizationSlug,
          projectId: input.input.projectId,
          fileId: targetStoredFileId,
        })
      : null;

    return retainWholeFileSegments(
      {
        sourcePath: input.input.sourcePath,
        filename: filenameFromSourcePath(input.input.sourcePath),
        provider: null,
        targetLocale: input.input.targetLocale,
        canEditTranslations: input.input.canEditTranslations,
        truncated: false,
        segments: [
          {
            externalStringId: imageFileExternalStringId(input.sourceFileId, input.input.sourcePath),
            key: input.input.sourcePath,
            sourceText: input.input.sourcePath,
            context: null,
            type: null,
            contentKind: "image_file",
            sourceAssetUrl,
            targetAssetUrl,
            imageVariantId: variant?.id ?? null,
          },
        ],
      },
      {
        contentKind: "image_file",
        hasTarget: Boolean(targetStoredFileId),
        approvalStatus: variant?.status ?? null,
        createdAt: input.createdAt,
        updatedAt: input.updatedAt,
      },
      input.advancedFilter,
    );
  }

  private async buildVideoCatFileResponse(input: {
    input: {
      organizationId: string;
      projectId: string;
      sourcePath: string;
      targetLocale: string;
      canEditTranslations: boolean;
      organizationSlug: string;
      branchName?: string | null;
    };
    sourceFileId: string;
    createdAt?: Date | null;
    updatedAt?: Date | null;
    advancedFilter?: ContentEditorAdvancedQueueFilter;
  }): Promise<ProjectFileContentEditorQueueFile> {
    const [latestVersion, variant] = await Promise.all([
      getLatestRepositorySourceFileVersion({
        organizationId: input.input.organizationId,
        projectId: input.input.projectId,
        sourcePath: input.input.sourcePath,
        branchName: input.input.branchName,
        db: this.database,
      }),
      getVideoVariant({
        organizationId: input.input.organizationId,
        projectId: input.input.projectId,
        sourcePath: input.input.sourcePath,
        targetLocale: input.input.targetLocale,
        db: this.database,
      }),
    ]);

    const sourceStoredFileId = latestVersion?.storedFileId ?? null;
    const targetStoredFileId = variant?.storedFileId ?? null;
    const sourceAssetUrl = sourceStoredFileId
      ? projectVideoAssetPath({
          organizationSlug: input.input.organizationSlug,
          projectId: input.input.projectId,
          fileId: sourceStoredFileId,
        })
      : null;
    const targetAssetUrl = targetStoredFileId
      ? projectVideoAssetPath({
          organizationSlug: input.input.organizationSlug,
          projectId: input.input.projectId,
          fileId: targetStoredFileId,
        })
      : null;

    return retainWholeFileSegments(
      {
        sourcePath: input.input.sourcePath,
        filename: filenameFromSourcePath(input.input.sourcePath),
        provider: null,
        targetLocale: input.input.targetLocale,
        canEditTranslations: input.input.canEditTranslations,
        truncated: false,
        segments: [
          {
            externalStringId: videoFileExternalStringId(input.sourceFileId, input.input.sourcePath),
            key: input.input.sourcePath,
            sourceText: input.input.sourcePath,
            context: null,
            type: null,
            contentKind: "video_file",
            sourceAssetUrl,
            targetAssetUrl,
            imageVariantId: variant?.id ?? null,
          },
        ],
      },
      {
        contentKind: "video_file",
        hasTarget: Boolean(targetStoredFileId),
        approvalStatus: variant?.status ?? null,
        createdAt: input.createdAt,
        updatedAt: input.updatedAt,
      },
      input.advancedFilter,
    );
  }

  private async buildOfficeCatFileResponse(input: {
    input: {
      organizationId: string;
      projectId: string;
      sourcePath: string;
      targetLocale: string;
      canEditTranslations: boolean;
      organizationSlug: string;
      branchName?: string | null;
    };
    sourceFileId: string;
    createdAt?: Date | null;
    updatedAt?: Date | null;
    advancedFilter?: ContentEditorAdvancedQueueFilter;
  }): Promise<ProjectFileContentEditorQueueFile> {
    const [latestVersion, variant] = await Promise.all([
      getLatestRepositorySourceFileVersion({
        organizationId: input.input.organizationId,
        projectId: input.input.projectId,
        sourcePath: input.input.sourcePath,
        branchName: input.input.branchName,
        db: this.database,
      }),
      getImageVariant({
        organizationId: input.input.organizationId,
        projectId: input.input.projectId,
        sourcePath: input.input.sourcePath,
        targetLocale: input.input.targetLocale,
        db: this.database,
      }),
    ]);

    const sourceStoredFileId = latestVersion?.storedFileId ?? null;
    const targetStoredFileId = variant?.storedFileId ?? null;
    const sourceAssetUrl = sourceStoredFileId
      ? projectImageAssetPath({
          organizationSlug: input.input.organizationSlug,
          projectId: input.input.projectId,
          fileId: sourceStoredFileId,
        })
      : null;
    const targetAssetUrl = targetStoredFileId
      ? projectImageAssetPath({
          organizationSlug: input.input.organizationSlug,
          projectId: input.input.projectId,
          fileId: targetStoredFileId,
        })
      : null;

    return retainWholeFileSegments(
      {
        sourcePath: input.input.sourcePath,
        filename: filenameFromSourcePath(input.input.sourcePath),
        provider: null,
        targetLocale: input.input.targetLocale,
        canEditTranslations: input.input.canEditTranslations,
        truncated: false,
        segments: [
          {
            externalStringId: officeFileExternalStringId(
              input.sourceFileId,
              input.input.sourcePath,
            ),
            key: input.input.sourcePath,
            sourceText: input.input.sourcePath,
            context: null,
            type: null,
            contentKind: "office_file",
            sourceAssetUrl,
            targetAssetUrl,
            imageVariantId: variant?.id ?? null,
          },
        ],
      },
      {
        contentKind: "office_file",
        hasTarget: Boolean(targetStoredFileId),
        approvalStatus: variant?.status ?? null,
        createdAt: input.createdAt,
        updatedAt: input.updatedAt,
      },
      input.advancedFilter,
    );
  }

  private async loadDocumentView(input: {
    input: {
      organizationId: string;
      projectId: string;
      sourcePath: string;
      targetLocale: string;
      organizationSlug: string;
      branchName?: string | null;
    };
    sourceFileId: string;
  }): Promise<
    NonNullable<ProjectFileContentEditorQueueFile["documentView"]> & {
      hasTarget: boolean;
      approvalStatus: string | null;
    }
  > {
    const [latestVersion, variant] = await Promise.all([
      getLatestRepositorySourceFileVersion({
        organizationId: input.input.organizationId,
        projectId: input.input.projectId,
        sourcePath: input.input.sourcePath,
        branchName: input.input.branchName,
        db: this.database,
      }),
      getImageVariant({
        organizationId: input.input.organizationId,
        projectId: input.input.projectId,
        sourcePath: input.input.sourcePath,
        targetLocale: input.input.targetLocale,
        db: this.database,
      }),
    ]);

    const sourceStoredFileId = latestVersion?.storedFileId ?? null;
    const targetStoredFileId = variant?.storedFileId ?? null;
    const sourceAssetUrl = sourceStoredFileId
      ? projectImageAssetPath({
          organizationSlug: input.input.organizationSlug,
          projectId: input.input.projectId,
          fileId: sourceStoredFileId,
        })
      : null;
    const targetAssetUrl = targetStoredFileId
      ? projectImageAssetPath({
          organizationSlug: input.input.organizationSlug,
          projectId: input.input.projectId,
          fileId: targetStoredFileId,
        })
      : null;

    return {
      externalStringId: documentFileExternalStringId(input.sourceFileId, input.input.sourcePath),
      sourceAssetUrl,
      targetAssetUrl,
      imageVariantId: variant?.id ?? null,
      hasTarget: Boolean(targetStoredFileId),
      approvalStatus: variant?.status ?? null,
    };
  }

  private async hasKeysForFile(input: {
    organizationId: string;
    projectId: string;
    repositorySourceFileId: string;
  }) {
    const keys = await this.translations.listKeysForFile({
      organizationId: input.organizationId,
      projectId: input.projectId,
      repositorySourceFileId: input.repositorySourceFileId,
      limit: 1,
    });
    return keys.length > 0;
  }

  /** Segmented Office files have no stored target; File view previews the generated download. */
  private async loadGeneratedTranslationFileDocumentView(input: {
    input: {
      organizationId: string;
      projectId: string;
      sourcePath: string;
      targetLocale: string;
      organizationSlug: string;
      branchName?: string | null;
    };
    sourceFileId: string;
    targetDownloadPath?: string;
  }): Promise<NonNullable<ProjectFileContentEditorQueueFile["documentView"]>> {
    const latestVersion = await getLatestRepositorySourceFileVersion({
      organizationId: input.input.organizationId,
      projectId: input.input.projectId,
      sourcePath: input.input.sourcePath,
      branchName: input.input.branchName,
      db: this.database,
    });

    return {
      externalStringId: documentFileExternalStringId(input.sourceFileId, input.input.sourcePath),
      sourceAssetUrl: latestVersion
        ? projectImageAssetPath({
            organizationSlug: input.input.organizationSlug,
            projectId: input.input.projectId,
            fileId: latestVersion.storedFileId,
          })
        : null,
      targetAssetUrl:
        input.targetDownloadPath ??
        projectOfficeTranslationDownloadPath({
          organizationSlug: input.input.organizationSlug,
          projectId: input.input.projectId,
          sourcePath: input.input.sourcePath,
          targetLocale: input.input.targetLocale,
          branchName: input.input.branchName,
        }),
      imageVariantId: null,
    };
  }

  private async buildDocumentCatFileResponse(input: {
    input: {
      organizationId: string;
      projectId: string;
      sourcePath: string;
      targetLocale: string;
      canEditTranslations: boolean;
      organizationSlug: string;
    };
    sourceFileId: string;
    createdAt?: Date | null;
    updatedAt?: Date | null;
    advancedFilter?: ContentEditorAdvancedQueueFilter;
  }): Promise<ProjectFileContentEditorQueueFile> {
    const documentView = await this.loadDocumentView(input);

    return retainWholeFileSegments(
      {
        sourcePath: input.input.sourcePath,
        filename: filenameFromSourcePath(input.input.sourcePath),
        provider: null,
        targetLocale: input.input.targetLocale,
        canEditTranslations: input.input.canEditTranslations,
        truncated: false,
        segments: [
          {
            externalStringId: documentView.externalStringId,
            key: input.input.sourcePath,
            sourceText: input.input.sourcePath,
            context: null,
            type: null,
            contentKind: "document",
            sourceAssetUrl: documentView.sourceAssetUrl,
            targetAssetUrl: documentView.targetAssetUrl,
            imageVariantId: documentView.imageVariantId ?? null,
          },
        ],
      },
      {
        contentKind: "document",
        hasTarget: documentView.hasTarget,
        approvalStatus: documentView.approvalStatus,
        createdAt: input.createdAt,
        updatedAt: input.updatedAt,
      },
      input.advancedFilter,
    );
  }

  private async getAllFilesCatQueue(input: {
    organizationId: string;
    projectId: string;
    targetLocale: string;
    canEditTranslations: boolean;
    pagination?: ProjectFileContentEditorPaginationInput;
    sourcePaths?: readonly string[] | null;
    branchName?: string | null;
  }): Promise<ProjectFileContentEditorQueueFile> {
    const paginationInput = input.pagination ?? {
      offset: 0,
      limit: legacyNativeContentEditorSegmentLimit,
      search: undefined,
      queueFilter: "all",
      queueSort: "file_order",
      paginated: true,
    };

    const limit = paginationInput.paginated
      ? paginationInput.limit
      : legacyNativeContentEditorSegmentLimit + 1;
    const offset = paginationInput.paginated ? paginationInput.offset : 0;

    const [totalCount, keys] = await Promise.all([
      this.translations.countKeysForProject({
        organizationId: input.organizationId,
        projectId: input.projectId,
        targetLocale: input.targetLocale,
        search: paginationInput.search,
        queueFilter: paginationInput.queueFilter,
        queueFilterQualifier: paginationInput.queueFilterQualifier,
        advancedFilter: paginationInput.advancedFilter,
        sourcePaths: input.sourcePaths,
        branchName: input.branchName,
      }),
      this.translations.listKeysForProject({
        organizationId: input.organizationId,
        projectId: input.projectId,
        targetLocale: input.targetLocale,
        limit,
        offset,
        search: paginationInput.search,
        queueFilter: paginationInput.queueFilter,
        queueFilterQualifier: paginationInput.queueFilterQualifier,
        advancedFilter: paginationInput.advancedFilter,
        queueSort: paginationInput.queueSort,
        sourcePaths: input.sourcePaths,
        branchName: input.branchName,
      }),
    ]);

    const visibleKeys = paginationInput.paginated
      ? keys
      : keys.slice(0, legacyNativeContentEditorSegmentLimit);
    const truncated = paginationInput.paginated
      ? offset + visibleKeys.length < totalCount
      : keys.length > legacyNativeContentEditorSegmentLimit;

    const pagination = paginationInput.paginated
      ? buildCatFilePagination({
          offset,
          limit: paginationInput.limit,
          returnedCount: visibleKeys.length,
          totalCount,
        })
      : undefined;

    return {
      sourcePath: CONTENT_EDITOR_ALL_FILES_SOURCE_PATH,
      filename: CAT_ALL_FILES_FILENAME,
      provider: null,
      targetLocale: input.targetLocale,
      canEditTranslations: input.canEditTranslations,
      truncated,
      pagination,
      segments: visibleKeys.map((key) => mapTextSegment(key, { includeSourcePath: true })),
    };
  }

  private async buildCatFileResponse(input: {
    input: {
      sourcePath: string;
      targetLocale: string;
      canEditTranslations: boolean;
      organizationId: string;
      organizationSlug: string;
      projectId: string;
    };
    visibleKeys: Awaited<ReturnType<ProjectTranslationService["listKeysForFile"]>>;
    truncated: boolean;
    pagination: ReturnType<typeof buildCatFilePagination> | undefined;
    documentView?: ProjectFileContentEditorQueueFile["documentView"];
  }): Promise<ProjectFileContentEditorQueueFile> {
    const lottieSourceUrl = await this.resolveLottieSourceUrl({
      ...input.input,
      keys: input.visibleKeys.map((key) => key.key),
    });

    return {
      sourcePath: input.input.sourcePath,
      filename: filenameFromSourcePath(input.input.sourcePath),
      provider: null,
      targetLocale: input.input.targetLocale,
      canEditTranslations: input.input.canEditTranslations,
      truncated: input.truncated,
      pagination: input.pagination,
      ...(lottieSourceUrl ? { lottieSourceUrl } : {}),
      ...(input.documentView ? { documentView: input.documentView } : {}),
      segments: (await this.rewriteHtmlCatKeys(input.input, input.visibleKeys)).map((key) =>
        mapTextSegment(key),
      ),
    };
  }

  private async rewriteHtmlCatKeys<T extends { key: string; sourceText: string }>(
    input: {
      organizationId: string;
      projectId: string;
      sourcePath: string;
      branchName?: string | null;
    },
    keys: T[],
  ): Promise<T[]> {
    const needsRewrite =
      isHtmlTranslationSourcePath(input.sourcePath) &&
      keys.some((key) => isHashedHtmlEntryKey(key.key));
    if (!needsRewrite) {
      return keys;
    }
    const version = await getLatestRepositorySourceFileVersion({
      organizationId: input.organizationId,
      projectId: input.projectId,
      sourcePath: input.sourcePath,
      branchName: input.branchName,
      db: this.database,
    });
    if (!version?.storedFileId) {
      return keys;
    }
    try {
      const stored = await getStoredFileContent({
        fileId: version.storedFileId,
        organizationId: input.organizationId,
        projectId: input.projectId,
      });
      const rewritten = rewriteHashedHtmlSegmentKeys(stored.content.toString("utf8"), keys);
      return keys.map((key, index) => ({ ...key, key: rewritten[index] ?? key.key }));
    } catch {
      return keys;
    }
  }

  private async resolveLottieSourceUrl(input: {
    organizationId: string;
    organizationSlug: string;
    projectId: string;
    sourcePath: string;
    branchName?: string | null;
    keys: readonly string[];
  }): Promise<string | null> {
    if (!resolveLottieSourceKind(input.sourcePath, input.keys)) {
      return null;
    }

    const latestVersion = await getLatestRepositorySourceFileVersion({
      organizationId: input.organizationId,
      projectId: input.projectId,
      sourcePath: input.sourcePath,
      branchName: input.branchName,
      db: this.database,
    });
    if (!latestVersion?.storedFileId) {
      return null;
    }

    return projectImageAssetPath({
      organizationSlug: input.organizationSlug,
      projectId: input.projectId,
      fileId: latestVersion.storedFileId,
    });
  }

  async setKeysHidden(input: {
    organizationId: string;
    projectId: string;
    translationKeyIds: string[];
    isHidden: boolean;
    sourcePath?: string;
    /** The person changing the strings. */
    actorUserId: string;
  }) {
    let repositorySourceFileId: string | undefined;
    if (input.sourcePath && !isContentEditorAllFilesSourcePath(input.sourcePath)) {
      const sourceFile = await this.translations.getRepositorySourceFileByPath({
        organizationId: input.organizationId,
        projectId: input.projectId,
        sourcePath: input.sourcePath,
      });
      if (!sourceFile) {
        return { updatedCount: 0 };
      }
      repositorySourceFileId = sourceFile.id;
    }

    return this.translations.setKeysHidden({
      organizationId: input.organizationId,
      projectId: input.projectId,
      translationKeyIds: input.translationKeyIds,
      isHidden: input.isHidden,
      repositorySourceFileId,
      actor: { actorKind: "user", actorUserId: input.actorUserId },
    });
  }

  async setKeyMaxLength(input: {
    organizationId: string;
    projectId: string;
    translationKeyId: string;
    maxLength: number | null;
    sourcePath?: string;
    /** The person changing the string. */
    actorUserId: string;
  }) {
    let repositorySourceFileId: string | undefined;
    if (input.sourcePath && !isContentEditorAllFilesSourcePath(input.sourcePath)) {
      const sourceFile = await this.translations.getRepositorySourceFileByPath({
        organizationId: input.organizationId,
        projectId: input.projectId,
        sourcePath: input.sourcePath,
      });
      if (!sourceFile) {
        return { updated: false, maxLength: null };
      }
      repositorySourceFileId = sourceFile.id;
    }

    return this.translations.setKeyMaxLength({
      organizationId: input.organizationId,
      projectId: input.projectId,
      translationKeyId: input.translationKeyId,
      maxLength: input.maxLength,
      repositorySourceFileId,
      actor: { actorKind: "user", actorUserId: input.actorUserId },
    });
  }

  async saveComment(input: Parameters<NativeContentEditorCommentService["save"]>[0]) {
    return this.comments.save(input);
  }

  async resolveLegacyIssueComment(
    input: Parameters<NativeContentEditorCommentService["resolveLegacyIssue"]>[0],
  ) {
    return this.comments.resolveLegacyIssue(input);
  }

  async saveTranslation(input: {
    organizationId: string;
    projectId: string;
    sourcePath: string;
    targetLocale: string;
    translationKeyId: string;
    text: string;
    approve?: boolean;
    /** What a save without approval leaves the translation as. Defaults to a draft. */
    status?: "draft" | "needs_review";
    /** Leaves an approved translation as it is and returns it, for people who cannot approve. */
    keepApproved?: boolean;
    actorUserId?: string;
    provenance?: "manual" | "translation_job" | "import" | "agent";
    sourceJobId?: string;
    actor?: TranslationRevisionActor;
  }): Promise<(ProjectFileContentEditorTranslation & { updatedAt: Date }) | null> {
    const sourceFile = await this.translations.getRepositorySourceFileByPath({
      organizationId: input.organizationId,
      projectId: input.projectId,
      sourcePath: input.sourcePath,
    });

    if (!sourceFile) {
      return null;
    }

    const [key] = await this.database
      .select({
        id: schema.projectTranslationKeys.id,
        sourceText: schema.projectTranslationKeys.sourceText,
      })
      .from(schema.projectTranslationKeys)
      .where(
        and(
          eq(schema.projectTranslationKeys.id, input.translationKeyId),
          eq(schema.projectTranslationKeys.projectId, input.projectId),
          eq(schema.projectTranslationKeys.repositorySourceFileId, sourceFile.id),
        ),
      )
      .limit(1);

    if (!key) {
      return null;
    }

    const status = input.approve ? "approved" : (input.status ?? "draft");
    const provenance = input.provenance ?? "manual";
    const reviewedAt = input.approve ? new Date() : null;
    const reviewedByUserId = input.approve ? (input.actorUserId ?? null) : null;
    const revisionActor = input.actor ?? {
      actorKind: revisionActorForProvenance(provenance).actorKind,
      actorUserId: input.actorUserId ?? null,
    };

    const { saved, sourceJobId, kept } = await writeProjectTranslations(
      this.database,
      {
        organizationId: input.organizationId,
        translationKeyIds: [key.id],
        targetLocales: [input.targetLocale],
        actor: syncActorForRevisionActor(revisionActor),
      },
      async (tx, before) => {
        const [existing] = before.values();
        // Checked on the locked row, so an approval made since the caller read it counts too.
        if (input.keepApproved && existing?.status === "approved") {
          return { saved: existing, sourceJobId: undefined, kept: true };
        }
        const sourceJobId = input.sourceJobId ?? existing?.sourceJobId ?? undefined;
        const origin = nextTranslationOrigin(
          existing,
          translationOriginWriterForProvenance(provenance),
          input.text,
        );
        const [saved] = await tx
          .insert(schema.projectTranslations)
          .values({
            organizationId: input.organizationId,
            projectId: input.projectId,
            translationKeyId: key.id,
            targetLocale: input.targetLocale,
            text: input.text,
            status,
            provenance,
            origin,
            sourceJobId: sourceJobId ?? null,
            reviewedByUserId,
            reviewedAt,
          })
          .onConflictDoUpdate({
            target: [
              schema.projectTranslations.translationKeyId,
              schema.projectTranslations.targetLocale,
            ],
            set: {
              text: input.text,
              status,
              provenance,
              origin,
              sourceJobId: sourceJobId ?? existing?.sourceJobId ?? null,
              reviewedByUserId,
              reviewedAt,
              updatedAt: new Date(),
            },
          })
          .returning({
            ...projectTranslationRevisionColumns,
            updatedAt: schema.projectTranslations.updatedAt,
          });
        if (saved) {
          await recordProjectTranslationRevisions(tx, {
            before,
            saved: [saved],
            actor: revisionActor,
          });
          // HL-1158: an approved save goes into the project's writable memories.
          await writeApprovedTranslationsToProjectMemoriesSafely(tx, {
            organizationId: input.organizationId,
            projectId: input.projectId,
            translationIds: saved.status === "approved" ? [saved.id] : [],
          });
        }
        return { saved, sourceJobId, kept: false };
      },
    );

    if (!saved) {
      return null;
    }

    if (kept) {
      return { ...toCatTranslation(saved), updatedAt: saved.updatedAt };
    }

    // This path writes no activity event, so Reports is recorded here, after the translation
    // is stored. Go-service saves are recorded from their events by the reporting-capture cron.
    await captureNativeCatTranslationReporting({
      organizationId: input.organizationId,
      projectId: input.projectId,
      sourcePath: input.sourcePath,
      translationKeyId: key.id,
      targetLocale: input.targetLocale,
      text: input.text,
      approve: input.approve,
      provenance: input.provenance,
      sourceJobId,
      actorUserId: input.actorUserId,
    });

    this.log.debug(
      {
        organizationId: input.organizationId,
        projectId: input.projectId,
        translationKeyId: input.translationKeyId,
        status,
      },
      "saved native CAT translation",
    );

    return {
      ...toCatTranslation(saved),
      updatedAt: saved.updatedAt,
    };
  }

  async updateTranslationStatus(input: {
    organizationId: string;
    projectId: string;
    translationKeyId: string;
    targetLocale: string;
    status: "needs_review" | "approved" | "rejected";
    /** Leaves an approved translation as it is and returns it, for people who cannot approve. */
    keepApproved?: boolean;
    actorUserId?: string;
    actor?: TranslationRevisionActor;
  }) {
    const reviewedAt =
      input.status === "approved" || input.status === "rejected" ? new Date() : null;
    const reviewedByUserId =
      input.status === "approved" || input.status === "rejected"
        ? (input.actorUserId ?? null)
        : null;
    const revisionActor: TranslationRevisionActor = input.actor ?? {
      actorKind: input.actorUserId ? "user" : "system",
      actorUserId: input.actorUserId ?? null,
    };

    const updated = await writeProjectTranslations(
      this.database,
      {
        organizationId: input.organizationId,
        translationKeyIds: [input.translationKeyId],
        targetLocales: [input.targetLocale],
        actor: syncActorForRevisionActor(revisionActor),
      },
      async (tx, before) => {
        const [existing] = before.values();
        if (input.keepApproved && existing?.status === "approved") {
          return existing;
        }
        const [updated] = await tx
          .update(schema.projectTranslations)
          .set({
            status: input.status,
            reviewedAt,
            reviewedByUserId,
          })
          .where(
            and(
              eq(schema.projectTranslations.organizationId, input.organizationId),
              eq(schema.projectTranslations.projectId, input.projectId),
              eq(schema.projectTranslations.translationKeyId, input.translationKeyId),
              eq(schema.projectTranslations.targetLocale, input.targetLocale),
            ),
          )
          .returning(projectTranslationRevisionColumns);
        if (updated) {
          await recordProjectTranslationRevisions(tx, {
            before,
            saved: [updated],
            actor: revisionActor,
          });
          // HL-1158: approving goes into the project's writable memories.
          await writeApprovedTranslationsToProjectMemoriesSafely(tx, {
            organizationId: input.organizationId,
            projectId: input.projectId,
            translationIds: updated.status === "approved" ? [updated.id] : [],
          });
        }
        return updated;
      },
    );

    if (updated) {
      this.log.debug(
        {
          organizationId: input.organizationId,
          projectId: input.projectId,
          translationKeyId: input.translationKeyId,
          status: input.status,
        },
        "updated native CAT translation status",
      );
    }

    return updated ? toCatTranslation(updated) : null;
  }

  private async findTranslationKeyForSegment(input: {
    organizationId: string;
    projectId: string;
    sourcePath: string;
    externalStringId: string;
  }): Promise<{
    id: string;
    metadata: Record<string, unknown> | null;
  } | null> {
    // All-files CAT uses the sentinel sourcePath `*`. Keys are scoped to the
    // project only — callers may also send the real per-segment path.
    if (isContentEditorAllFilesSourcePath(input.sourcePath)) {
      const [key] = await this.database
        .select({
          id: schema.projectTranslationKeys.id,
          metadata: schema.projectTranslationKeys.metadata,
        })
        .from(schema.projectTranslationKeys)
        .where(
          and(
            eq(schema.projectTranslationKeys.id, input.externalStringId),
            eq(schema.projectTranslationKeys.organizationId, input.organizationId),
            eq(schema.projectTranslationKeys.projectId, input.projectId),
          ),
        )
        .limit(1);

      return key ?? null;
    }

    const sourceFile = await this.translations.getRepositorySourceFileByPath({
      organizationId: input.organizationId,
      projectId: input.projectId,
      sourcePath: input.sourcePath,
    });

    if (!sourceFile) {
      return null;
    }

    const [key] = await this.database
      .select({
        id: schema.projectTranslationKeys.id,
        metadata: schema.projectTranslationKeys.metadata,
      })
      .from(schema.projectTranslationKeys)
      .where(
        and(
          eq(schema.projectTranslationKeys.id, input.externalStringId),
          eq(schema.projectTranslationKeys.organizationId, input.organizationId),
          eq(schema.projectTranslationKeys.projectId, input.projectId),
          eq(schema.projectTranslationKeys.repositorySourceFileId, sourceFile.id),
        ),
      )
      .limit(1);

    return key ?? null;
  }

  async getSegmentTarget(input: {
    organizationId: string;
    projectId: string;
    sourcePath: string;
    targetLocale: string;
    externalStringId: string;
    organizationSlug: string;
  }): Promise<ProjectFileContentEditorTranslation | null | "not_found"> {
    if (
      !isContentEditorAllFilesSourcePath(input.sourcePath) &&
      inferSupportedWholeFileTranslationFileFormat(input.sourcePath)
    ) {
      const sourceFile = await this.translations.getRepositorySourceFileByPath({
        organizationId: input.organizationId,
        projectId: input.projectId,
        sourcePath: input.sourcePath,
      });

      if (!sourceFile) {
        return "not_found";
      }

      const isDocument = Boolean(inferSupportedDocumentTranslationFileFormat(input.sourcePath));
      const hasKeyedSegments =
        isDocument || Boolean(inferSupportedOfficeTranslationFileFormat(input.sourcePath));
      const fileBacked = isFileBackedCatSegmentId(
        input.externalStringId,
        sourceFile.id,
        input.sourcePath,
      );
      if (fileBacked || !hasKeyedSegments) {
        if (!fileBacked) {
          return "not_found";
        }

        const isVideo = Boolean(inferSupportedVideoTranslationFileFormat(input.sourcePath));
        const isOffice = Boolean(inferSupportedOfficeTranslationFileFormat(input.sourcePath));
        const contentKind = isVideo
          ? ("video_file" as const)
          : isOffice
            ? ("office_file" as const)
            : isDocument
              ? ("document" as const)
              : ("image_file" as const);

        const variant = isVideo
          ? await getVideoVariant({
              organizationId: input.organizationId,
              projectId: input.projectId,
              sourcePath: input.sourcePath,
              targetLocale: input.targetLocale,
              db: this.database,
            })
          : await getImageVariant({
              organizationId: input.organizationId,
              projectId: input.projectId,
              sourcePath: input.sourcePath,
              targetLocale: input.targetLocale,
              db: this.database,
            });

        const targetAssetUrl = variant?.storedFileId
          ? (isVideo ? projectVideoAssetPath : projectImageAssetPath)({
              organizationSlug: input.organizationSlug,
              projectId: input.projectId,
              fileId: variant.storedFileId,
            })
          : null;

        if (!variant) {
          return {
            text: "",
            externalTranslationId: null,
            isApproved: false,
            contentKind,
            targetAssetUrl: null,
            imageVariantId: null,
            status: "draft",
          };
        }

        return toCatTranslation({
          id: variant.id,
          text: targetAssetUrl ?? "",
          status: variant.status,
          contentKind,
          targetAssetUrl,
          imageVariantId: variant.id,
        });
      }
    }

    const key = await this.findTranslationKeyForSegment({
      organizationId: input.organizationId,
      projectId: input.projectId,
      sourcePath: input.sourcePath,
      externalStringId: input.externalStringId,
    });

    if (!key) {
      return "not_found";
    }

    const translation = (
      await this.translations.getTranslationsByKeyIds({
        organizationId: input.organizationId,
        projectId: input.projectId,
        translationKeyIds: [key.id],
        targetLocale: input.targetLocale,
      })
    )[0];

    if (!translation) {
      return null;
    }

    const contentKind = isVideoUrlContentKind(key.metadata)
      ? VIDEO_URL_CONTENT_KIND
      : isImageUrlContentKind(key.metadata)
        ? IMAGE_URL_CONTENT_KIND
        : undefined;

    return toCatTranslation({
      ...translation,
      ...(contentKind
        ? {
            contentKind,
            targetAssetUrl: translation.text,
          }
        : {}),
    });
  }

  async getSegmentDetail(input: {
    organizationId: string;
    projectId: string;
    translationKeyId: string;
    targetLocale: string;
  }) {
    const key = await this.translations.getVisibleKeyById({
      organizationId: input.organizationId,
      projectId: input.projectId,
      translationKeyId: input.translationKeyId,
    });

    if (!key) {
      return null;
    }

    const [translation] = await this.translations.getTranslationsByKeyIds({
      organizationId: input.organizationId,
      projectId: input.projectId,
      translationKeyIds: [key.id],
      targetLocale: input.targetLocale,
    });

    return {
      segment: {
        ...mapTextSegment(key),
        sourcePath: key.sourcePath,
      },
      target: translation ? toCatTranslation(translation) : null,
    };
  }

  async getSegmentComments(input: {
    organizationId: string;
    projectId: string;
    sourcePath: string;
    targetLocale: string;
    externalStringId: string;
  }): Promise<ProjectFileContentEditorComment[]> {
    if (
      !isContentEditorAllFilesSourcePath(input.sourcePath) &&
      inferSupportedWholeFileTranslationFileFormat(input.sourcePath)
    ) {
      const hasKeyedSegments =
        Boolean(inferSupportedDocumentTranslationFileFormat(input.sourcePath)) ||
        Boolean(inferSupportedOfficeTranslationFileFormat(input.sourcePath));
      if (!hasKeyedSegments) {
        return [];
      }

      const sourceFile = await this.translations.getRepositorySourceFileByPath({
        organizationId: input.organizationId,
        projectId: input.projectId,
        sourcePath: input.sourcePath,
      });
      if (
        sourceFile &&
        isFileBackedCatSegmentId(input.externalStringId, sourceFile.id, input.sourcePath)
      ) {
        return [];
      }
    }

    const key = await this.findTranslationKeyForSegment({
      organizationId: input.organizationId,
      projectId: input.projectId,
      sourcePath: input.sourcePath,
      externalStringId: input.externalStringId,
    });

    if (!key) {
      return [];
    }

    const commentsByKeyId = await this.comments.listByKeyIds({
      organizationId: input.organizationId,
      projectId: input.projectId,
      translationKeyIds: [key.id],
      targetLocale: input.targetLocale,
    });

    return commentsByKeyId.get(key.id) ?? [];
  }
}

export const nativeCatService = new NativeContentEditorService();

export const getNativeProjectContentEditorFile = (
  input: Parameters<NativeContentEditorService["getCatFile"]>[0],
) => nativeCatService.getCatFile(input);

export const getNativeProjectContentEditorSegmentTarget = (
  input: Parameters<NativeContentEditorService["getSegmentTarget"]>[0],
) => nativeCatService.getSegmentTarget(input);

export const getNativeProjectContentEditorSegmentComments = (
  input: Parameters<NativeContentEditorService["getSegmentComments"]>[0],
) => nativeCatService.getSegmentComments(input);

export const saveNativeProjectContentEditorTranslation = (
  input: Parameters<NativeContentEditorService["saveTranslation"]>[0],
) => nativeCatService.saveTranslation(input);

export const saveNativeProjectContentEditorComment = (
  input: Parameters<NativeContentEditorService["saveComment"]>[0],
) => nativeCatService.saveComment(input);

export const resolveNativeProjectContentEditorLegacyIssueComment = (
  input: Parameters<NativeContentEditorService["resolveLegacyIssueComment"]>[0],
) => nativeCatService.resolveLegacyIssueComment(input);

export const updateNativeProjectTranslationStatus = (
  input: Parameters<NativeContentEditorService["updateTranslationStatus"]>[0],
) => nativeCatService.updateTranslationStatus(input);

export const setNativeProjectContentEditorStringsHidden = (
  input: Parameters<NativeContentEditorService["setKeysHidden"]>[0],
) => nativeCatService.setKeysHidden(input);

export const setNativeProjectContentEditorKeyMaxLength = (
  input: Parameters<NativeContentEditorService["setKeyMaxLength"]>[0],
) => nativeCatService.setKeyMaxLength(input);

export const getNativeProjectContentEditorSegmentDetail = (
  input: Parameters<NativeContentEditorService["getSegmentDetail"]>[0],
) => nativeCatService.getSegmentDetail(input);
