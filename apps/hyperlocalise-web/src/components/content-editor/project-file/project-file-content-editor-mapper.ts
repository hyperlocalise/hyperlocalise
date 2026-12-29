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
import type {
  ProjectFileContentEditorComment,
  ProjectFileContentEditorQueueFile,
  ProjectFileContentEditorTranslation,
} from "@/api/routes/project/project.schema";
import { recoverMarkdownMarkupTokens } from "@/packages/strings/showing-messages/markdown-markup";
import { isMarkdownCalloutFenceEntry } from "@/lib/markdown/markdown-callout-fence";
import {
  analyzeCatMessageFormat,
  compareCatMessageFormats,
} from "@/packages/strings/showing-messages/message-format";
import type { ContentEditorMessageParityIssue } from "@/packages/strings/showing-messages/message-format";
import {
  localizeCatMessageParityIssue,
  type ContentEditorFormatMessageIntl,
} from "@/packages/strings/showing-messages/message-format-i18n";
import { glossaryFormatChecksForSegment } from "@/packages/content-editor/using-glossaries/glossary-checks";
import type {
  ContentEditorFileContext,
  ContentEditorFormatCheck,
  ContentEditorGlossaryTerm,
  ContentEditorQueueSegment,
  ContentEditorSegment,
  ContentEditorSegmentComment,
  ContentEditorSegmentIntelligence,
  ContentEditorWorkspaceState,
} from "@/packages/strings/describing-strings/string-types";

import { characterMeterMessages } from "@/packages/strings/describing-strings/character-meter.messages";
import { stringOverLimit } from "@/packages/strings/describing-strings/length-limit";
import { translationActionsMessages } from "@/packages/content-editor/writing-translations/translation-actions.messages";
import { projectFileCatMapperMessages } from "./project-file-content-editor-mapper.messages";

type ContentEditorFile = ProjectFileContentEditorQueueFile;

export function mapSegmentComments(
  comments: ProjectFileContentEditorComment[],
): ContentEditorSegmentComment[] {
  return comments.map((comment) => ({
    id: comment.externalCommentId,
    type: comment.type,
    status: comment.status,
    text: comment.text,
    createdAt: comment.createdAt,
    locale: comment.locale,
    author: comment.author ?? null,
    // Thread fields come only from native projects; leave them off otherwise.
    ...(comment.authorUserId != null ? { authorUserId: comment.authorUserId } : {}),
    ...(comment.parentCommentId != null ? { parentId: comment.parentCommentId } : {}),
    ...(comment.resolvedAt != null ? { resolvedAt: comment.resolvedAt } : {}),
    ...(comment.resolvedBy != null ? { resolvedBy: comment.resolvedBy } : {}),
    ...(comment.canResolve !== undefined ? { canResolve: comment.canResolve } : {}),
    ...(comment.editedAt != null ? { editedAt: comment.editedAt } : {}),
    ...(comment.canEdit !== undefined ? { canEdit: comment.canEdit } : {}),
    ...(comment.canDelete !== undefined ? { canDelete: comment.canDelete } : {}),
  }));
}

const GROUP_STATUS_RANK = { pending: 0, needs_review: 1, reviewed: 2 } as const;

export function segmentStatusFromTarget(
  segment: Pick<ContentEditorSegment, "hasOpenIssues"> & Pick<ContentEditorSegment, "groupStatus">,
  target: ProjectFileContentEditorTranslation | null,
): ContentEditorSegment["status"] {
  const own = ownSegmentStatusFromTarget(segment, target);
  // A grouped row is only as complete as its least complete occurrence.
  if (segment.groupStatus && GROUP_STATUS_RANK[segment.groupStatus] < GROUP_STATUS_RANK[own]) {
    return segment.groupStatus;
  }
  return own;
}

function ownSegmentStatusFromTarget(
  segment: Pick<ContentEditorSegment, "hasOpenIssues">,
  target: ProjectFileContentEditorTranslation | null,
): keyof typeof GROUP_STATUS_RANK {
  if (target?.isApproved) {
    return "reviewed";
  }

  if (segment.hasOpenIssues) {
    return "needs_review";
  }

  return target?.text.trim() ? "needs_review" : "pending";
}

export function formatCheckFromParityIssue(
  issue: ContentEditorMessageParityIssue,
  index: number,
  intl: ContentEditorFormatMessageIntl,
): ContentEditorFormatCheck {
  const localized = localizeCatMessageParityIssue(issue, intl);

  return {
    id: `format-${issue.kind}-${index}`,
    label: localized.label,
    status: issue.kind === "extra-token" ? "warn" : "fail",
    message: localized.message,
    category:
      issue.kind === "parse-error"
        ? "syntax"
        : issue.kind === "icu-mismatch"
          ? "icu"
          : "placeholder",
    relatedTokens: issue.tokens,
  };
}

export function formatCheckForSegment(
  segment: ContentEditorSegment,
  value: string,
  intl: ContentEditorFormatMessageIntl,
  glossaryTerms: ContentEditorGlossaryTerm[] = [],
): ContentEditorFormatCheck[] {
  const checks: ContentEditorFormatCheck[] = [];
  const formatOptions = {
    messageFormat: segment.messageFormat,
    placeholderPatterns: segment.placeholderPatterns,
  };
  const sourceAnalysis = analyzeCatMessageFormat(segment.sourceText, formatOptions);
  const recoveredValue = recoverMarkdownMarkupTokens(segment.sourceText, value) ?? value;
  const targetAnalysis = analyzeCatMessageFormat(recoveredValue, formatOptions);
  const parityIssues = compareCatMessageFormats(sourceAnalysis, targetAnalysis);

  if (parityIssues.length === 0) {
    checks.push({
      id: "format-parity",
      label:
        sourceAnalysis.tokens.length > 0
          ? intl.formatMessage(projectFileCatMapperMessages.placeholdersAndIcuLabel)
          : intl.formatMessage(projectFileCatMapperMessages.formatLabel),
      status: "pass",
      message:
        sourceAnalysis.tokens.length > 0
          ? intl.formatMessage(projectFileCatMapperMessages.placeholdersPassMessage)
          : intl.formatMessage(projectFileCatMapperMessages.noPlaceholdersMessage),
      category: "placeholder",
    });
  } else {
    checks.push(
      ...parityIssues.map((issue, index) => formatCheckFromParityIssue(issue, index, intl)),
    );
  }

  const overLimit = stringOverLimit({ ...segment, targetText: value });
  if (segment.maxLength && overLimit > 0) {
    checks.unshift({
      id: "length",
      label: intl.formatMessage(projectFileCatMapperMessages.lengthLabel),
      status: "fail",
      message: intl.formatMessage(characterMeterMessages.charactersOverLimit, {
        count: overLimit,
        maxLength: segment.maxLength,
      }),
      category: "length",
    });
  }

  if (glossaryTerms.length > 0) {
    checks.push(...glossaryFormatChecksForSegment(segment.sourceText, value, glossaryTerms, intl));
  }

  return checks;
}

export async function validateSegmentFormat(
  segment: ContentEditorSegment,
  value: string,
  intl: ContentEditorFormatMessageIntl,
  glossaryTerms: ContentEditorGlossaryTerm[] = [],
) {
  return formatCheckForSegment(segment, value, intl, glossaryTerms);
}

function intelligenceFor(
  contentEditorFile: ContentEditorFile,
  intl: ContentEditorFormatMessageIntl,
): ContentEditorSegmentIntelligence {
  const providerKind = contentEditorFile.provider?.kind;

  return {
    intent: intl.formatMessage(projectFileCatMapperMessages.fileIntent, {
      filename: contentEditorFile.filename,
      targetLocale: contentEditorFile.targetLocale,
    }),
    locationBreadcrumb: contentEditorFile.sourcePath,
    filePath: contentEditorFile.sourcePath,
    componentName: contentEditorFile.provider?.format ?? providerKind ?? undefined,
    reviewerPreference: contentEditorFile.canEditTranslations
      ? providerKind
        ? intl.formatMessage(projectFileCatMapperMessages.approveWritesToProvider)
        : intl.formatMessage(projectFileCatMapperMessages.approveSavesTarget)
      : intl.formatMessage(projectFileCatMapperMessages.readOnlyRolePreference),
    constraints: contentEditorFile.truncated
      ? intl.formatMessage(projectFileCatMapperMessages.moreStringsAvailable)
      : undefined,
    glossaryTerms: [],
    translationMemoryMatches: [],
  };
}

/** Only http and https links are shown, so a stored link can't run script when clicked. */
function safeDesignUrl(value: string | null | undefined) {
  if (!value) {
    return undefined;
  }
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

function segmentIntelligenceFor(
  contentEditorFile: ContentEditorFile,
  segment: ContentEditorFile["segments"][number],
  intl: ContentEditorFormatMessageIntl,
): ContentEditorSegmentIntelligence {
  const context = segment.context?.trim();
  const providerKind = contentEditorFile.provider?.kind;
  const segmentType = segment.type?.trim() || undefined;
  const maxLength =
    segment.maxLength != null && segment.maxLength > 0 ? segment.maxLength : undefined;

  const segmentFormat = segment.format?.trim() || undefined;
  const designUrl = safeDesignUrl(segment.designUrl);

  return {
    intent: intl.formatMessage(projectFileCatMapperMessages.segmentIntent, {
      key: segment.key,
      targetLocale: contentEditorFile.targetLocale,
    }),
    locationBreadcrumb: segment.key,
    filePath: segment.sourcePath ?? contentEditorFile.sourcePath,
    componentName:
      segmentType ??
      segmentFormat ??
      contentEditorFile.provider?.format ??
      providerKind ??
      undefined,
    productMeaning: context || undefined,
    ...(segmentType ? { segmentType } : {}),
    ...(maxLength != null ? { maxLength } : {}),
    ...(segment.tags && segment.tags.length > 0 ? { keyTags: segment.tags } : {}),
    ...(designUrl ? { designUrl } : {}),
    reviewerPreference: contentEditorFile.canEditTranslations
      ? providerKind
        ? intl.formatMessage(projectFileCatMapperMessages.approveWritesToProvider)
        : intl.formatMessage(projectFileCatMapperMessages.approveSavesTarget)
      : intl.formatMessage(projectFileCatMapperMessages.readOnlyRolePreference),
    constraints: contentEditorFile.truncated
      ? intl.formatMessage(projectFileCatMapperMessages.moreStringsAvailable)
      : undefined,
    glossaryTerms: [],
    translationMemoryMatches: [],
  };
}

function fileContextFor(
  contentEditorFile: ContentEditorFile,
  sourceLocale: string,
): ContentEditorFileContext {
  const providerKind = contentEditorFile.provider?.kind ?? null;

  return {
    sourcePath: contentEditorFile.sourcePath,
    filename: contentEditorFile.filename,
    sourceLocale,
    targetLocale: contentEditorFile.targetLocale,
    providerKind,
    canEditTranslations: contentEditorFile.canEditTranslations,
    ...(contentEditorFile.canApproveTranslations === false
      ? { canApproveTranslations: false }
      : {}),
    canAddComments: Boolean(contentEditorFile.canEditTranslations),
    truncated: contentEditorFile.truncated,
    teamGlossaries: contentEditorFile.teamGlossaries ?? [],
    contributorTeams: contentEditorFile.contributorTeams ?? [],
    ...(contentEditorFile.projectTeamId ? { projectTeamId: contentEditorFile.projectTeamId } : {}),
    canContributeTeamGlossary:
      Boolean(contentEditorFile.canContributeTeamGlossary) && providerKind == null,
    ...(contentEditorFile.teamName ? { teamName: contentEditorFile.teamName } : {}),
    ...(contentEditorFile.projectTeamSlug
      ? { projectTeamSlug: contentEditorFile.projectTeamSlug }
      : {}),
    ...(contentEditorFile.lottieSourceUrl
      ? { lottieSourceUrl: contentEditorFile.lottieSourceUrl }
      : {}),
    ...(contentEditorFile.documentView ? { documentView: contentEditorFile.documentView } : {}),
    ...(contentEditorFile.filePreview ? { filePreview: contentEditorFile.filePreview } : {}),
    ...(contentEditorFile.ingestState ? { ingestState: contentEditorFile.ingestState } : {}),
    ...(contentEditorFile.ingestError ? { ingestError: contentEditorFile.ingestError } : {}),
    ...(contentEditorFile.messageFormat ? { messageFormat: contentEditorFile.messageFormat } : {}),
    ...(contentEditorFile.placeholderPatterns?.length
      ? { placeholderPatterns: contentEditorFile.placeholderPatterns }
      : {}),
  };
}

function queueSegmentFor(
  segment: ContentEditorFile["segments"][number],
  index: number,
): ContentEditorQueueSegment {
  return {
    id: segment.externalStringId,
    index,
    key: segment.key,
    sourceText: segment.sourceText,
    ...(segment.contentKind ? { contentKind: segment.contentKind } : {}),
    ...(segment.sourceAssetUrl !== undefined ? { sourceAssetUrl: segment.sourceAssetUrl } : {}),
    ...(segment.targetAssetUrl !== undefined ? { targetAssetUrl: segment.targetAssetUrl } : {}),
    ...(segment.imageVariantId !== undefined ? { imageVariantId: segment.imageVariantId } : {}),
    ...(segment.looksLikeImageUrl !== undefined
      ? { looksLikeImageUrl: segment.looksLikeImageUrl }
      : {}),
    ...(segment.looksLikeVideoUrl !== undefined
      ? { looksLikeVideoUrl: segment.looksLikeVideoUrl }
      : {}),
    ...(segment.isHidden ? { isHidden: true } : {}),
    ...(segment.isLocked ? { isLocked: true } : {}),
    ...(segment.isLocked && segment.lockedBy ? { lockedBy: segment.lockedBy } : {}),
    ...(segment.outsideTask ? { outsideTask: true } : {}),
    ...(segment.sourceReviewPending ? { sourceReviewPending: true } : {}),
    ...(segment.sourceTextEditable ? { sourceTextEditable: true } : {}),
    ...(segment.sourcePath ? { sourcePath: segment.sourcePath } : {}),
    ...(segment.messageFormat ? { messageFormat: segment.messageFormat } : {}),
    ...(segment.placeholderPatterns?.length
      ? { placeholderPatterns: segment.placeholderPatterns }
      : {}),
    ...(segment.externalResourceId ? { externalResourceId: segment.externalResourceId } : {}),
    ...(segment.resourceType ? { resourceType: segment.resourceType } : {}),
    ...(segment.occurrenceCount ? { occurrenceCount: segment.occurrenceCount } : {}),
    ...(segment.otherCopiesMaxLength ? { otherCopiesMaxLength: segment.otherCopiesMaxLength } : {}),
    ...(segment.groupStatus ? { groupStatus: segment.groupStatus } : {}),
    ...(segment.targetStatus ? { targetStatus: segment.targetStatus } : {}),
    ...(segment.divergentLocales?.length ? { divergentLocales: segment.divergentLocales } : {}),
    ...(segment.repetitionCount ? { repetitionCount: segment.repetitionCount } : {}),
    ...(segment.pluralCategory && segment.pluralBase
      ? { pluralCategory: segment.pluralCategory, pluralBase: segment.pluralBase }
      : {}),
    ...(segment.otherLocalePluralForms?.length
      ? {
          otherLocalePluralForms: segment.otherLocalePluralForms.map((form) => ({
            id: form.externalStringId,
            key: form.key,
            pluralCategory: form.pluralCategory,
          })),
        }
      : {}),
  };
}

type MappedSegment = {
  signature: string;
  queueSegment: ContentEditorQueueSegment;
  intelligence: ContentEditorSegmentIntelligence;
};

/**
 * Rows already mapped, keyed by the page's own segment object. Loading another page
 * keeps the earlier pages' objects, so their rows keep the same queue and intelligence
 * objects too: the store sees nothing changed and does not re-render them.
 */
const mappedSegmentsByIntl = new WeakMap<object, WeakMap<object, MappedSegment>>();

function mapSegment(
  contentEditorFile: ContentEditorFile,
  segment: ContentEditorFile["segments"][number],
  index: number,
  intl: ContentEditorFormatMessageIntl,
): MappedSegment {
  const signature = [
    index,
    contentEditorFile.targetLocale,
    contentEditorFile.sourcePath,
    contentEditorFile.provider?.kind ?? "",
    contentEditorFile.provider?.format ?? "",
  ].join("\0");
  let mappedSegments = mappedSegmentsByIntl.get(intl);
  if (!mappedSegments) {
    mappedSegments = new WeakMap();
    mappedSegmentsByIntl.set(intl, mappedSegments);
  }
  const cached = mappedSegments.get(segment);
  if (cached?.signature === signature) {
    return cached;
  }
  const mapped = {
    signature,
    queueSegment: queueSegmentFor(segment, index),
    intelligence: segmentIntelligenceFor(contentEditorFile, segment, intl),
  };
  mappedSegments.set(segment, mapped);
  return mapped;
}

/**
 * The file with only the string a link names, by key or id, as a string link shows it. When no
 * loaded row is that string, the file is returned as it is.
 */
export function narrowToLinkedSegment(
  contentEditorFile: ContentEditorFile,
  keyOrId: string | null | undefined,
): ContentEditorFile {
  const wanted = keyOrId?.trim();
  if (!wanted) {
    return contentEditorFile;
  }
  const segments = contentEditorFile.segments.filter(
    (segment) => segment.key === wanted || segment.externalStringId === wanted,
  );
  return segments.length > 0 ? { ...contentEditorFile, segments } : contentEditorFile;
}

export function projectFileCatToWorkspaceState(
  contentEditorFile: ContentEditorFile,
  sourceLocale: string,
  intl: ContentEditorFormatMessageIntl,
): ContentEditorWorkspaceState {
  const fileContext = fileContextFor(contentEditorFile, sourceLocale);
  const segmentOffset = contentEditorFile.pagination?.offset ?? 0;
  const visibleFileSegments = contentEditorFile.segments.filter(
    (segment) => !isMarkdownCalloutFenceEntry(segment.key, segment.sourceText),
  );
  const mapped = visibleFileSegments.map((segment, index) =>
    mapSegment(contentEditorFile, segment, segmentOffset + index + 1, intl),
  );
  const segments = mapped.map((row) => row.queueSegment);

  return {
    fileContext,
    queueSegments: segments,
    selectedSegmentId: segments[0]?.id ?? "",
    formatChecks: [],
    segmentFormatChecks: {},
    intelligence: intelligenceFor(contentEditorFile, intl),
    segmentIntelligence: Object.fromEntries(
      mapped.map((row) => [row.queueSegment.id, row.intelligence]),
    ),
    breadcrumbs: [
      contentEditorFile.provider?.kind ?? "native",
      contentEditorFile.filename,
      contentEditorFile.targetLocale,
    ],
    primaryActionLabel: contentEditorFile.provider
      ? intl.formatMessage(projectFileCatMapperMessages.saveToProvider)
      : intl.formatMessage(translationActionsMessages.approve),
    canEditTranslations: contentEditorFile.canEditTranslations,
    canAddComments: Boolean(contentEditorFile.canEditTranslations),
    providerKind: fileContext.providerKind,
  };
}

export function requireProviderExternalResourceId(
  contentEditorFile: ContentEditorFile | null | undefined,
  intl: ContentEditorFormatMessageIntl,
) {
  const externalResourceId = contentEditorFile?.provider?.externalResourceId;
  if (!externalResourceId) {
    throw new Error(intl.formatMessage(projectFileCatMapperMessages.missingProviderFileId));
  }

  return externalResourceId;
}

export function resolveCatFileIdentity(input: {
  externalResourceId?: string | null;
  resourceType?: "file" | "key" | null;
  contentEditorFile?: ContentEditorFile | null;
}) {
  return {
    externalResourceId:
      input.externalResourceId ?? input.contentEditorFile?.provider?.externalResourceId ?? null,
    resourceType: input.resourceType ?? input.contentEditorFile?.provider?.resourceType,
  };
}

export function createContentEditorLoadingWorkspaceState(input: {
  sourcePath: string;
  sourceLocale: string;
  targetLocale: string;
}): ContentEditorWorkspaceState {
  const filename = input.sourcePath.split("/").pop() ?? input.sourcePath;

  return {
    fileContext: {
      sourcePath: input.sourcePath,
      filename,
      sourceLocale: input.sourceLocale,
      targetLocale: input.targetLocale,
      providerKind: null,
      canEditTranslations: true,
      canAddComments: true,
    },
    queueSegments: [],
    selectedSegmentId: "",
    formatChecks: [],
    intelligence: {
      glossaryTerms: [],
    },
  };
}
