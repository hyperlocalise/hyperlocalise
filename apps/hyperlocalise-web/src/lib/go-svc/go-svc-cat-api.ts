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
  ProjectGalleryListQuery,
  ProjectGalleryListResponse,
} from "@/lib/visual-context/project-gallery.types";
import type {
  EditorExportBody,
  GoSvcRecord,
  GoSvcRequestOptions,
  ValidateSegmentBody,
  ValidateSegmentResult,
} from "./go-svc-client.types";
import { catPath, orgPath, type GoSvcRequest } from "./go-svc-request";
import type { TranslationSaveQaReport } from "@/lib/qa/revision-qa-check";
import type {
  ProjectScreenshotDetailResponse,
  ProjectScreenshotListQuery,
  ProjectScreenshotListResponse,
  ProjectVisualContextCoverageResponse,
  ProjectScreenshotReplacementFinalizeResponse,
  ProjectScreenshotReplacementResponse,
} from "@/lib/visual-context/project-screenshots.types";
import type { ProjectScreenshotMarker } from "@/packages/screenshots/describing-screenshots/screenshot";
import type {
  ProjectCaptureBindingsResponse,
  ProjectCaptureFinalizeResponse,
  ProjectCaptureListQuery,
  ProjectCaptureListResponse,
  ProjectCapturePreviewResponse,
  ProjectCaptureRegisterBody,
  ProjectCaptureRegisterResponse,
  ProjectCaptureScanFrame,
  ProjectCaptureVideoDecisionResponse,
  ProjectCaptureVideoResponse,
  ProjectCaptureVideoScanCreateResponse,
} from "@/lib/visual-context/project-captures.types";
import type {
  ProjectCaptureAcceptedSuggestion,
  ProjectCaptureVideoRange,
  ProjectCaptureVideoScan,
  ProjectCaptureVideoSearch,
} from "@/packages/screenshots/describing-screenshots/capture";
import type { ActivityHistoryLimit } from "@/lib/activity-log/activity-history-limit";
import type { CatActivityLogItem } from "./go-svc-cat-activity.types";
import type {
  CatConcordanceSearchBody,
  CatConcordanceSearchResponse,
} from "./go-svc-cat-concordance-search.types";

export type FigmaVisualContextSyncBody = {
  organizationId: string;
  projectId: string;
  fileKey: string;
  nodeId: string;
  name: string | null;
  figmaUrl: string;
  contentType: "image/png" | "image/jpeg";
  imageBase64: string;
  bindings: Array<{
    translationKeyId: string;
    marker: { left: number; top: number; width: number; height: number } | null;
  }>;
};

export type FigmaVisualContextSyncResult = {
  screenshotId: string;
  boundCount: number;
  /** Linked keys that are no longer in the project and were left out. */
  skippedCount: number;
  replacedFrame: boolean;
};
import type {
  ProjectFileCatStatusBody,
  ProjectFileCatTargetsInput,
  ProjectFileCatTargetRow,
  ProjectFileContentEditorActivityLogQuery,
  ProjectFileContentEditorCommentBody,
  ProjectFileContentEditorCommentResolveBody,
  ProjectFileContentEditorCommentResolveResponse,
  ProjectFileContentEditorCommentResponse,
  ProjectFileCatTmSegmentResponse,
  ProjectFileContentEditorConcordanceBody,
  ProjectFileContentEditorConcordanceResponse,
  ProjectFileContentEditorHiddenStringsBody,
  ProjectFileContentEditorHiddenStringsResponse,
  ProjectFileContentEditorImageStatusBody,
  ProjectFileContentEditorLockedStringsBody,
  ProjectFileContentEditorLockedStringsResponse,
  ProjectFileContentEditorMaxLengthBody,
  ProjectFileContentEditorMaxLengthResponse,
  ProjectFileContentEditorQuery,
  ProjectFileContentEditorQueueResponse,
  ProjectFileContentEditorSegmentCommentsResponse,
  ProjectFileContentEditorSegmentQuery,
  ProjectFileContentEditorSegmentTargetResponse,
  ProjectFileContentEditorTranslationBody,
  ProjectFileContentEditorTranslationResponse,
  ProjectFileContentEditorTreatAsImageBody,
  ProjectFileContentEditorTreatAsVideoBody,
  ProjectFileContentEditorVisualContextBindBody,
  ProjectFileContentEditorVisualContextBindResponse,
  ProjectFileContentEditorVisualContextBody,
  ProjectFileContentEditorVisualContextFinalizeBody,
  ProjectFileContentEditorVisualContextFinalizeResponse,
  ProjectFileContentEditorVisualContextMatchBody,
  ProjectFileContentEditorVisualContextMatchResponse,
  ProjectFileContentEditorVisualContextResponse,
  ProjectFileContentEditorVisualContextUploadBody,
  ProjectFileContentEditorVisualContextUploadResponse,
  ProjectFileStringContextBody,
  ProjectFileStringContextResponse,
} from "@/api/routes/project/project.schema";

import type {
  CatDocumentParseBackBody,
  CatDocumentParseBackResponse,
} from "./go-svc-cat-document.types";
import type { CatGroupVariant, CatGroupVariantsQuery } from "./go-svc-cat-groups.types";
import type {
  CatSegmentEditBody,
  CatSegmentEditResponse,
  CatSegmentSplitBody,
} from "./go-svc-cat-segment-edit.types";
import type {
  CatAskQuestionBody,
  CatAskQuestionResponse,
  CatSegmentQuestionsResponse,
} from "./go-svc-cat-questions.types";
import type { CatSendBackBody, CatSendBackResponse } from "./go-svc-cat-send-back.types";
import type {
  CatReplaceApplyBody,
  CatReplaceApplyResponse,
  CatReplaceBody,
  CatReplacePreviewResponse,
} from "./go-svc-cat-replace.types";
import type {
  CatRestoreRevisionBody,
  CatRestoreRevisionResponse,
  CatSegmentRevisionsQuery,
  CatSegmentRevisionsResponse,
  CatOperationResponse,
  CatUndoOperationResponse,
} from "./go-svc-cat-revisions.types";

import type {
  CatHowTranslatedListBody,
  CatHowTranslatedListResponse,
  CatHowTranslatedResponse,
} from "./go-svc-cat-how-translated.types";

export type CatTmBestMatchSegment = {
  externalStringId: string;
  sourceText: string;
};

export type CatTmBestMatchesBody = {
  sourceLocale: string;
  targetLocale: string;
  segments: CatTmBestMatchSegment[];
};

export type CatTmBestMatch = {
  externalStringId: string;
  matchPercent: number;
};

export type CatTmBestMatchesResponse = {
  matches: CatTmBestMatch[];
};

export type CatStringScreenshotsBody = {
  sourcePath: string;
  externalStringIds: string[];
};

/** The first picture of each string that has one, and the pictures they share. */
export type CatStringScreenshotsResponse = {
  screenshots: { id: string; name: string | null; imageUrl: string }[];
  strings: {
    externalStringId: string;
    screenshotId: string;
    marker: { left: number; top: number; width: number; height: number } | null;
    count: number;
  }[];
};

export type CatNearbyStringsBody = {
  sourcePath: string;
  targetLocale: string;
  externalStringIds: string[];
};

/** The strings just before and after each string in its file. A string near two others is sent once. */
export type CatNearbyStringsResponse = {
  nearby: {
    externalStringId: string;
    key: string;
    sourceText: string;
    targetText: string;
    targetStatus: "untranslated" | "translated" | "approved";
    isHidden?: boolean;
  }[];
  strings: { externalStringId: string; before: string[]; after: string[] }[];
};

/** Adds `?branch=` for native version-branch CAT calls. Empty means the default branch. */
export function withCatBranch(
  branch?: string | null,
  options: GoSvcRequestOptions = {},
): GoSvcRequestOptions {
  const name = branch?.trim();
  if (!name) {
    return options;
  }
  return { ...options, query: { ...options.query, branch: name } };
}

export class GoSvcCatApi {
  constructor(private readonly request: GoSvcRequest) {}

  groupVariants(
    organizationSlug: string,
    projectId: string,
    externalStringId: string,
    query: CatGroupVariantsQuery,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ variants: CatGroupVariant[] }>(
      catPath(organizationSlug, projectId, "segments", externalStringId, "variants"),
      { ...options, query: { ...query, ...options.query } },
    );
  }

  targets(
    organizationSlug: string,
    projectId: string,
    body: ProjectFileCatTargetsInput,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ targets: ProjectFileCatTargetRow[] }>(
      catPath(organizationSlug, projectId, "targets"),
      {
        method: "POST",
        body: {
          segments: body.segments.map(({ externalStringId, sourcePath }) => ({
            externalStringId,
            sourcePath,
          })),
          targetLocales: body.targetLocales,
        },
        ...options,
      },
    );
  }

  queue(
    organizationSlug: string,
    projectId: string,
    query: ProjectFileContentEditorQuery,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<ProjectFileContentEditorQueueResponse>(
      catPath(organizationSlug, projectId, "queue"),
      { query, ...options },
    );
  }

  /** Where the first untranslated string from `query.offset` on is, in the queue `query` names. */
  nextUntranslated(
    organizationSlug: string,
    projectId: string,
    query: ProjectFileContentEditorQuery,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{
      nextUntranslated: { externalStringId: string; position: number } | null;
    }>(catPath(organizationSlug, projectId, "queue", "next-untranslated"), { query, ...options });
  }

  activityLogs(
    organizationSlug: string,
    projectId: string,
    query: ProjectFileContentEditorActivityLogQuery & { include?: "details" },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<
      {
        activityLogs: CatActivityLogItem[];
        nextCursor?: string | null;
      } & ActivityHistoryLimit
    >(catPath(organizationSlug, projectId, "activity-logs"), { query, ...options });
  }

  segmentTarget(
    organizationSlug: string,
    projectId: string,
    externalStringId: string,
    query: ProjectFileContentEditorSegmentQuery,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<ProjectFileContentEditorSegmentTargetResponse>(
      catPath(organizationSlug, projectId, "segments", externalStringId, "target"),
      { query, ...options },
    );
  }

  segmentRevisions(
    organizationSlug: string,
    projectId: string,
    externalStringId: string,
    query: CatSegmentRevisionsQuery,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<CatSegmentRevisionsResponse>(
      catPath(organizationSlug, projectId, "segments", externalStringId, "revisions"),
      { query, ...options },
    );
  }

  /** How the string's translation was made: what AI was given, and what to check. */
  howTranslated(
    organizationSlug: string,
    projectId: string,
    externalStringId: string,
    query: { sourcePath: string; targetLocale: string },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<CatHowTranslatedResponse>(
      catPath(organizationSlug, projectId, "segments", externalStringId, "how-translated"),
      { query, ...options },
    );
  }

  /** What to check in each string on a page of the editor's list (up to 50 strings). */
  howTranslatedList(
    organizationSlug: string,
    projectId: string,
    body: CatHowTranslatedListBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<CatHowTranslatedListResponse>(
      catPath(organizationSlug, projectId, "how-translated"),
      { method: "POST", body, ...options },
    );
  }

  restoreSegmentRevision(
    organizationSlug: string,
    projectId: string,
    externalStringId: string,
    revisionId: string,
    body: CatRestoreRevisionBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<CatRestoreRevisionResponse>(
      catPath(
        organizationSlug,
        projectId,
        "segments",
        externalStringId,
        "revisions",
        revisionId,
        "restore",
      ),
      { method: "POST", body, ...options },
    );
  }

  /** What an operation wrote and how much of it can still be undone. */
  operation(
    organizationSlug: string,
    projectId: string,
    operationId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<CatOperationResponse>(
      catPath(organizationSlug, projectId, "operations", operationId),
      options,
    );
  }

  /** Puts back every string an operation changed, skipping strings edited or locked since. */
  undoOperation(
    organizationSlug: string,
    projectId: string,
    operationId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<CatUndoOperationResponse>(
      catPath(organizationSlug, projectId, "operations", operationId, "undo"),
      { method: "POST", ...options },
    );
  }

  segmentComments(
    organizationSlug: string,
    projectId: string,
    externalStringId: string,
    query: ProjectFileContentEditorSegmentQuery,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<ProjectFileContentEditorSegmentCommentsResponse>(
      catPath(organizationSlug, projectId, "segments", externalStringId, "comments"),
      { query, ...options },
    );
  }

  /** Turns a recording of a spoken translation into text. Saves neither. */
  dictate(
    organizationSlug: string,
    projectId: string,
    body: {
      sourcePath: string;
      targetLocale: string;
      /** 16-bit mono WAV at 16 kHz, up to 2 minutes, in base64. */
      audio: string;
      /** Words to expect, such as glossary terms. */
      phrases: string[];
    },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ text: string }>(catPath(organizationSlug, projectId, "dictation"), {
      method: "POST",
      body,
      ...options,
    });
  }

  saveTranslation(
    organizationSlug: string,
    projectId: string,
    body: ProjectFileContentEditorTranslationBody & {
      qa?: TranslationSaveQaReport;
      /** The source text the person translated. The server refuses the save once it has changed. */
      baseSourceText?: string;
      /** The version of the translation the person saw; 0 for none. See `loadedSegmentTargetVersion`. */
      baseVersion?: number;
    },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<ProjectFileContentEditorTranslationResponse>(
      catPath(organizationSlug, projectId, "translations"),
      { method: "POST", body, ...options },
    );
  }

  /** Lists the strings a find matches in a queue scope and what a replace would write. */
  previewReplace(
    organizationSlug: string,
    projectId: string,
    body: CatReplaceBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<CatReplacePreviewResponse>(
      catPath(organizationSlug, projectId, "replace", "preview"),
      { method: "POST", body, ...options },
    );
  }

  /** Replaces the find in the target text of strings a preview listed, as one operation. */
  applyReplace(
    organizationSlug: string,
    projectId: string,
    body: CatReplaceApplyBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<CatReplaceApplyResponse>(
      catPath(organizationSlug, projectId, "replace"),
      { method: "POST", body, ...options },
    );
  }

  /** Maps an edited Markdown or HTML target onto the file's segments without saving it. */
  parseBackDocument(
    organizationSlug: string,
    projectId: string,
    body: CatDocumentParseBackBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<CatDocumentParseBackResponse>(
      catPath(organizationSlug, projectId, "document", "parse-back"),
      { method: "POST", body, ...options },
    );
  }

  saveComment(
    organizationSlug: string,
    projectId: string,
    body: ProjectFileContentEditorCommentBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<ProjectFileContentEditorCommentResponse>(
      catPath(organizationSlug, projectId, "comments"),
      { method: "POST", body, ...options },
    );
  }

  /**
   * Stores a picture for a string comment and returns its address. Whoever may read the file's
   * comments in the language may open it. The language can differ from the file's own, as in the
   * All languages table.
   */
  async uploadCommentImage(
    organizationSlug: string,
    projectId: string,
    image: File,
    query: { sourcePath: string; targetLocale: string },
    options: GoSvcRequestOptions = {},
  ) {
    const form = new FormData();
    form.set("file", image, image.name || "image.png");
    const { file } = await this.request.json<{ file: { id: string; url: string } }>(
      catPath(organizationSlug, projectId, "comments", "images"),
      { method: "POST", body: form, ...options, query: { ...options.query, ...query } },
    );
    return file;
  }

  resolveComment(
    organizationSlug: string,
    projectId: string,
    commentId: string,
    body: ProjectFileContentEditorCommentResolveBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<ProjectFileContentEditorCommentResolveResponse>(
      catPath(organizationSlug, projectId, "comments", commentId, "resolve"),
      { method: "PATCH", body, ...options },
    );
  }

  /** Reopens a resolved string comment thread (native projects). */
  reopenComment(
    organizationSlug: string,
    projectId: string,
    commentId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<ProjectFileContentEditorCommentResolveResponse>(
      catPath(organizationSlug, projectId, "comments", commentId, "reopen"),
      { method: "PATCH", ...options },
    );
  }

  /** Gives a string comment new words. Only its author may (native projects). */
  async editComment(
    organizationSlug: string,
    projectId: string,
    commentId: string,
    body: { text: string; mentionedUserIds: string[] },
    query: { sourcePath: string; targetLocale: string },
    options: GoSvcRequestOptions = {},
  ) {
    const { comment } = await this.request.json<ProjectFileContentEditorCommentResolveResponse>(
      catPath(organizationSlug, projectId, "comments", commentId),
      { method: "PATCH", body, ...options, query: { ...options.query, ...query } },
    );
    return comment;
  }

  /** Deletes a string comment for good, and with a thread's first comment its replies. */
  async deleteComment(
    organizationSlug: string,
    projectId: string,
    commentId: string,
    query: { sourcePath: string; targetLocale: string },
    options: GoSvcRequestOptions = {},
  ) {
    await this.request.json<{ deletedCount: number }>(
      catPath(organizationSlug, projectId, "comments", commentId),
      { method: "DELETE", ...options, query: { ...options.query, ...query } },
    );
  }

  /** The first comments of a string's threads that this person follows. */
  async followedThreads(
    organizationSlug: string,
    projectId: string,
    externalStringId: string,
    query: { sourcePath: string; targetLocale: string },
    options: GoSvcRequestOptions = {},
  ) {
    const { followedCommentIds } = await this.request.json<{ followedCommentIds: string[] }>(
      catPath(organizationSlug, projectId, "segments", externalStringId, "comments", "following"),
      { ...options, query: { ...options.query, ...query } },
    );
    return followedCommentIds;
  }

  /** Follows or leaves a string comment thread, named by its first comment. */
  async setThreadFollowed(
    organizationSlug: string,
    projectId: string,
    commentId: string,
    following: boolean,
    query: { sourcePath: string; targetLocale: string },
    options: GoSvcRequestOptions = {},
  ) {
    await this.request.json<{ following: boolean }>(
      catPath(organizationSlug, projectId, "comments", commentId, "follow"),
      { method: following ? "PUT" : "DELETE", ...options, query: { ...options.query, ...query } },
    );
  }

  concordance(
    organizationSlug: string,
    projectId: string,
    body: ProjectFileContentEditorConcordanceBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<ProjectFileContentEditorConcordanceResponse>(
      catPath(organizationSlug, projectId, "concordance"),
      { method: "POST", body, ...options },
    );
  }

  /** Free-text concordance search of the project's translation memories, glossaries and strings. */
  concordanceSearch(
    organizationSlug: string,
    projectId: string,
    body: CatConcordanceSearchBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<CatConcordanceSearchResponse>(
      catPath(organizationSlug, projectId, "concordance-search"),
      { method: "POST", body, ...options },
    );
  }

  /** Best TM match % for each string on a page of the editor grid (up to 50 strings). */
  tmBestMatches(
    organizationSlug: string,
    projectId: string,
    body: CatTmBestMatchesBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<CatTmBestMatchesResponse>(
      catPath(organizationSlug, projectId, "tm-best-matches"),
      { method: "POST", body, ...options },
    );
  }

  tmSegment(
    organizationSlug: string,
    projectId: string,
    entryId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<ProjectFileCatTmSegmentResponse>(
      catPath(organizationSlug, projectId, "tm-segments", entryId),
      options,
    );
  }

  updateTmSegment(
    organizationSlug: string,
    projectId: string,
    entryId: string,
    body: {
      sourceText: string;
      records: Array<{ id: string; text: string; expectedVersion: number }>;
    },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<ProjectFileCatTmSegmentResponse>(
      catPath(organizationSlug, projectId, "tm-segments", entryId),
      { method: "PATCH", body, ...options },
    );
  }

  deleteTmSegmentRecord(
    organizationSlug: string,
    projectId: string,
    entryId: string,
    recordId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<void>(
      catPath(organizationSlug, projectId, "tm-segments", entryId, "records", recordId),
      { method: "DELETE", ...options },
    );
  }

  visualContext(
    organizationSlug: string,
    projectId: string,
    body: ProjectFileContentEditorVisualContextBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<ProjectFileContentEditorVisualContextResponse>(
      catPath(organizationSlug, projectId, "visual-context"),
      { method: "POST", body, ...options },
    );
  }

  /** A small screenshot for each string on a page of the editor grid (up to 50 strings). */
  stringScreenshots(
    organizationSlug: string,
    projectId: string,
    body: CatStringScreenshotsBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<CatStringScreenshotsResponse>(
      catPath(organizationSlug, projectId, "visual-context", "strings"),
      { method: "POST", body, ...options },
    );
  }

  /** The strings around each string on a page of a filtered list (up to 50 strings). */
  nearbyStrings(
    organizationSlug: string,
    projectId: string,
    body: CatNearbyStringsBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<CatNearbyStringsResponse>(
      catPath(organizationSlug, projectId, "queue", "nearby"),
      { method: "POST", body, ...options },
    );
  }

  /**
   * Server-only: requires a client created with service authentication. The caller must
   * authorize the Figma connection and project first. Replaces any earlier screenshot of
   * the same Figma frame.
   */
  syncFigmaVisualContext(body: FigmaVisualContextSyncBody, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ visualContext: FigmaVisualContextSyncResult }>(
      "/internal/figma/visual-context/sync",
      { method: "POST", body, ...options },
    );
  }

  createVisualContextScreenshot(
    organizationSlug: string,
    projectId: string,
    body: ProjectFileContentEditorVisualContextUploadBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<ProjectFileContentEditorVisualContextUploadResponse>(
      catPath(organizationSlug, projectId, "visual-context", "screenshots"),
      { method: "POST", body, ...options },
    );
  }

  finalizeVisualContextScreenshot(
    organizationSlug: string,
    projectId: string,
    screenshotId: string,
    body: ProjectFileContentEditorVisualContextFinalizeBody = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<ProjectFileContentEditorVisualContextFinalizeResponse>(
      catPath(
        organizationSlug,
        projectId,
        "visual-context",
        "screenshots",
        screenshotId,
        "finalize",
      ),
      { method: "POST", body, ...options },
    );
  }

  matchVisualContextScreenshot(
    organizationSlug: string,
    projectId: string,
    screenshotId: string,
    body: ProjectFileContentEditorVisualContextMatchBody = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<ProjectFileContentEditorVisualContextMatchResponse>(
      catPath(organizationSlug, projectId, "visual-context", "screenshots", screenshotId, "match"),
      { method: "POST", body, ...options },
    );
  }

  visualContextMatchProcess(
    organizationSlug: string,
    projectId: string,
    processId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<ProjectFileContentEditorVisualContextMatchResponse>(
      catPath(organizationSlug, projectId, "visual-context", "processes", processId),
      options,
    );
  }

  bindVisualContextScreenshot(
    organizationSlug: string,
    projectId: string,
    screenshotId: string,
    body: ProjectFileContentEditorVisualContextBindBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<ProjectFileContentEditorVisualContextBindResponse>(
      catPath(
        organizationSlug,
        projectId,
        "visual-context",
        "screenshots",
        screenshotId,
        "bindings",
      ),
      { method: "POST", body, ...options },
    );
  }

  unbindVisualContextScreenshot(
    organizationSlug: string,
    projectId: string,
    screenshotId: string,
    bindingId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<void>(
      catPath(
        organizationSlug,
        projectId,
        "visual-context",
        "screenshots",
        screenshotId,
        "bindings",
        bindingId,
      ),
      { method: "DELETE", ...options },
    );
  }

  /** How many of a branch's strings have a screenshot, overall and per source file. */
  visualContextCoverage(
    organizationSlug: string,
    projectId: string,
    query: { branch?: string } = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<ProjectVisualContextCoverageResponse>(
      catPath(organizationSlug, projectId, "visual-context", "coverage"),
      { ...options, query },
    );
  }

  /** Every ready screenshot of a native project, for the project Screenshots page. */
  listProjectScreenshots(
    organizationSlug: string,
    projectId: string,
    query: ProjectScreenshotListQuery = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<ProjectScreenshotListResponse>(
      catPath(organizationSlug, projectId, "visual-context", "screenshots"),
      { ...options, query },
    );
  }

  /** Screenshots, HTML previews and videos in one list, sorted and paged together. */
  listVisualContextGallery(
    organizationSlug: string,
    projectId: string,
    query: ProjectGalleryListQuery = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<ProjectGalleryListResponse>(
      catPath(organizationSlug, projectId, "visual-context", "library"),
      { ...options, query },
    );
  }

  /** One screenshot with every string bound to it, for edit mode. */
  visualContextScreenshot(
    organizationSlug: string,
    projectId: string,
    screenshotId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<ProjectScreenshotDetailResponse>(
      catPath(organizationSlug, projectId, "visual-context", "screenshots", screenshotId),
      options,
    );
  }

  /** Moves or resizes a binding's box. The binding becomes manual. */
  updateVisualContextBinding(
    organizationSlug: string,
    projectId: string,
    screenshotId: string,
    bindingId: string,
    marker: ProjectScreenshotMarker,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<ProjectFileContentEditorVisualContextBindResponse>(
      catPath(
        organizationSlug,
        projectId,
        "visual-context",
        "screenshots",
        screenshotId,
        "bindings",
        bindingId,
      ),
      { method: "PATCH", body: { marker }, ...options },
    );
  }

  /** Keeps an automatic match by making it manual. */
  acceptVisualContextBinding(
    organizationSlug: string,
    projectId: string,
    screenshotId: string,
    bindingId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<ProjectFileContentEditorVisualContextBindResponse>(
      catPath(
        organizationSlug,
        projectId,
        "visual-context",
        "screenshots",
        screenshotId,
        "bindings",
        bindingId,
        "accept",
      ),
      { method: "POST", ...options },
    );
  }

  /** Signs an upload for a new version of a screenshot's image. */
  createVisualContextReplacement(
    organizationSlug: string,
    projectId: string,
    screenshotId: string,
    body: {
      filename: string;
      contentType: string;
      byteSize: number;
      width?: number;
      height?: number;
    },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<ProjectScreenshotReplacementResponse>(
      catPath(
        organizationSlug,
        projectId,
        "visual-context",
        "screenshots",
        screenshotId,
        "replacement",
      ),
      { method: "POST", body, ...options },
    );
  }

  /** Swaps in the uploaded image, keeps the bindings and queues their relocation. */
  finalizeVisualContextReplacement(
    organizationSlug: string,
    projectId: string,
    screenshotId: string,
    replacementId: string,
    body: { filename: string; width?: number; height?: number },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<ProjectScreenshotReplacementFinalizeResponse>(
      catPath(
        organizationSlug,
        projectId,
        "visual-context",
        "screenshots",
        screenshotId,
        "replacement",
        replacementId,
        "finalize",
      ),
      { method: "POST", body, ...options },
    );
  }

  renameVisualContextScreenshot(
    organizationSlug: string,
    projectId: string,
    screenshotId: string,
    name: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ screenshot: { id: string; name: string } }>(
      catPath(organizationSlug, projectId, "visual-context", "screenshots", screenshotId),
      { method: "PATCH", body: { name }, ...options },
    );
  }

  /** go-svc streams the zip from object storage. */
  downloadVisualContextScreenshots(
    organizationSlug: string,
    projectId: string,
    screenshotIds: string[],
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.download(
      catPath(organizationSlug, projectId, "visual-context", "screenshots", "download"),
      { method: "POST", body: { screenshotIds }, ...options },
    );
  }

  /** Versioned captures (HTML previews and others) for the Screenshots library. */
  listVisualContextCaptures(
    organizationSlug: string,
    projectId: string,
    query: ProjectCaptureListQuery = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<ProjectCaptureListResponse>(
      catPath(organizationSlug, projectId, "visual-context", "captures"),
      { ...options, query },
    );
  }

  /** Registers a capture revision and signs the upload of its bytes. */
  registerVisualContextRevision(
    organizationSlug: string,
    projectId: string,
    body: ProjectCaptureRegisterBody,
    query: { branch?: string } = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<ProjectCaptureRegisterResponse>(
      catPath(organizationSlug, projectId, "visual-context", "captures", "revisions"),
      { method: "POST", body, ...options, query },
    );
  }

  /**
   * Validates the uploaded bytes. An invalid bundle fails with `visual_context_bundle_invalid`,
   * an invalid video with `visual_context_video_invalid`. `poster` is a video's still image, a
   * base64 JPEG of at most 1 MB.
   */
  finalizeVisualContextRevision(
    organizationSlug: string,
    projectId: string,
    revisionId: string,
    options: GoSvcRequestOptions = {},
    body: { poster?: string } = {},
  ) {
    return this.request.json<ProjectCaptureFinalizeResponse>(
      catPath(
        organizationSlug,
        projectId,
        "visual-context",
        "captures",
        "revisions",
        revisionId,
        "finalize",
      ),
      { method: "POST", body, ...options },
    );
  }

  /** A ready video revision: signed URLs, string ranges and caption cues in `targetLocale`. */
  visualContextVideo(
    organizationSlug: string,
    projectId: string,
    revisionId: string,
    query: { targetLocale?: string } = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<ProjectCaptureVideoResponse>(
      catPath(
        organizationSlug,
        projectId,
        "visual-context",
        "captures",
        "revisions",
        revisionId,
        "video",
      ),
      { ...options, query },
    );
  }

  /** Records that a string is on screen between two times of a video revision. */
  addVisualContextVideoRange(
    organizationSlug: string,
    projectId: string,
    revisionId: string,
    body: { translationKeyId: string; startMs: number; endMs: number },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ ranges: ProjectCaptureVideoRange[] }>(
      catPath(
        organizationSlug,
        projectId,
        "visual-context",
        "captures",
        "revisions",
        revisionId,
        "ranges",
      ),
      { method: "POST", body, ...options },
    );
  }

  deleteVisualContextVideoRange(
    organizationSlug: string,
    projectId: string,
    revisionId: string,
    rangeId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ ranges: ProjectCaptureVideoRange[] }>(
      catPath(
        organizationSlug,
        projectId,
        "visual-context",
        "captures",
        "revisions",
        revisionId,
        "ranges",
        rangeId,
      ),
      { method: "DELETE", ...options },
    );
  }

  /** Starts a search of a recording for strings: returns where to upload its frames. */
  createVisualContextVideoScan(
    organizationSlug: string,
    projectId: string,
    revisionId: string,
    body: { frames: ProjectCaptureScanFrame[] },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<ProjectCaptureVideoScanCreateResponse>(
      catPath(
        organizationSlug,
        projectId,
        "visual-context",
        "captures",
        "revisions",
        revisionId,
        "scans",
      ),
      { method: "POST", body, ...options },
    );
  }

  /** Queues a search whose frames are uploaded. */
  startVisualContextVideoScan(
    organizationSlug: string,
    projectId: string,
    revisionId: string,
    scanId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ scan: ProjectCaptureVideoScan }>(
      catPath(
        organizationSlug,
        projectId,
        "visual-context",
        "captures",
        "revisions",
        revisionId,
        "scans",
        scanId,
        "start",
      ),
      { method: "POST", ...options },
    );
  }

  /** The latest search of a recording and the suggestions nobody decided on yet. */
  visualContextVideoSuggestions(
    organizationSlug: string,
    projectId: string,
    revisionId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<ProjectCaptureVideoSearch>(
      catPath(
        organizationSlug,
        projectId,
        "visual-context",
        "captures",
        "revisions",
        revisionId,
        "suggestions",
      ),
      options,
    );
  }

  /** Saves suggestions as string ranges. Saves all of them or none. */
  acceptVisualContextVideoSuggestions(
    organizationSlug: string,
    projectId: string,
    revisionId: string,
    body: { suggestions: ProjectCaptureAcceptedSuggestion[] },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<ProjectCaptureVideoDecisionResponse>(
      catPath(
        organizationSlug,
        projectId,
        "visual-context",
        "captures",
        "revisions",
        revisionId,
        "suggestions",
        "accept",
      ),
      { method: "POST", body, ...options },
    );
  }

  /** Dismisses a suggestion. Later searches do not suggest it again. */
  dismissVisualContextVideoSuggestion(
    organizationSlug: string,
    projectId: string,
    revisionId: string,
    suggestionId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<ProjectCaptureVideoDecisionResponse>(
      catPath(
        organizationSlug,
        projectId,
        "visual-context",
        "captures",
        "revisions",
        revisionId,
        "suggestions",
        suggestionId,
      ),
      { method: "DELETE", ...options },
    );
  }

  /** Chooses the subtitle file that captions a video capture; null removes it. */
  setVisualContextCaptions(
    organizationSlug: string,
    projectId: string,
    captureId: string,
    body: { sourcePath: string | null },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ captureId: string; sourcePath: string | null }>(
      catPath(organizationSlug, projectId, "visual-context", "captures", captureId, "captions"),
      { method: "PUT", body, ...options },
    );
  }

  /** A ready HTML revision's manifest and a short-lived signed URL to its sanitized bundle. */
  visualContextPreview(
    organizationSlug: string,
    projectId: string,
    revisionId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<ProjectCapturePreviewResponse>(
      catPath(
        organizationSlug,
        projectId,
        "visual-context",
        "captures",
        "revisions",
        revisionId,
        "preview",
      ),
      options,
    );
  }

  /** Every node of an HTML revision with the string bound to it, or its candidates. */
  visualContextRevisionBindings(
    organizationSlug: string,
    projectId: string,
    revisionId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<ProjectCaptureBindingsResponse>(
      catPath(
        organizationSlug,
        projectId,
        "visual-context",
        "captures",
        "revisions",
        revisionId,
        "bindings",
      ),
      options,
    );
  }

  /** Binds one node to a string, or removes its binding with `translationKeyId: null`. */
  setVisualContextNodeBinding(
    organizationSlug: string,
    projectId: string,
    revisionId: string,
    body: { nodeId: string; translationKeyId: string | null },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<ProjectCaptureBindingsResponse>(
      catPath(
        organizationSlug,
        projectId,
        "visual-context",
        "captures",
        "revisions",
        revisionId,
        "bindings",
      ),
      { method: "PUT", body, ...options },
    );
  }

  /** Removes a capture with every revision and stored bytes. */
  deleteVisualContextCapture(
    organizationSlug: string,
    projectId: string,
    captureId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<void>(
      catPath(organizationSlug, projectId, "visual-context", "captures", captureId),
      { method: "DELETE", ...options },
    );
  }

  deleteVisualContextScreenshot(
    organizationSlug: string,
    projectId: string,
    screenshotId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<void>(
      catPath(organizationSlug, projectId, "visual-context", "screenshots", screenshotId),
      { method: "DELETE", ...options },
    );
  }

  setHidden(
    organizationSlug: string,
    projectId: string,
    body: ProjectFileContentEditorHiddenStringsBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<ProjectFileContentEditorHiddenStringsResponse>(
      catPath(organizationSlug, projectId, "strings", "hidden"),
      { method: "POST", body, ...options },
    );
  }

  setLocked(
    organizationSlug: string,
    projectId: string,
    body: ProjectFileContentEditorLockedStringsBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<ProjectFileContentEditorLockedStringsResponse>(
      catPath(organizationSlug, projectId, "strings", "locked"),
      { method: "POST", body, ...options },
    );
  }

  /**
   * Approves strings' source text, or sends it back to review, in projects that review source text
   * before translation. An approval names the text that was read for each string, and strings whose
   * text has changed since are left out and answered in `changedIds`. `group` covers every copy of
   * the one merged row given. Taking approvals back names them by the `approvedAt` they were
   * answered with, so any other approval stays.
   */
  setSourceApproved(
    organizationSlug: string,
    projectId: string,
    body: { sourcePath: string; externalStringIds: string[] } & (
      | {
          isApproved: true;
          sourceTexts: string[];
          group?: { sourcePath: string; sourcePaths?: string[] };
        }
      | { isApproved: false; approvedAt: string }
    ),
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{
      updatedCount: number;
      updatedIds: string[];
      changedIds: string[];
      isApproved: boolean;
      approvedAt: string | null;
    }>(catPath(organizationSlug, projectId, "strings", "source-approved"), {
      method: "POST",
      body,
      ...options,
    });
  }

  setMaxLength(
    organizationSlug: string,
    projectId: string,
    externalStringId: string,
    body: ProjectFileContentEditorMaxLengthBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<ProjectFileContentEditorMaxLengthResponse>(
      catPath(organizationSlug, projectId, "segments", externalStringId, "max-length"),
      { method: "POST", body, ...options },
    );
  }

  /**
   * Gives several native strings one character limit, or removes it (null). With `group`, the one
   * string's identical copies in that scope get it too.
   */
  setMaxLengths(
    organizationSlug: string,
    projectId: string,
    body: {
      sourcePath: string;
      externalStringIds: string[];
      maxLength: number | null;
      group?: { sourcePath: string; sourcePaths?: string[] };
    },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ updatedCount: number; maxLength: number | null }>(
      catPath(organizationSlug, projectId, "strings", "max-length"),
      { method: "POST", body, ...options },
    );
  }

  /**
   * Deletes the comments on several native strings in one language for good, or only the resolved
   * threads. The count has the replies in it. Queries stay.
   */
  deleteComments(
    organizationSlug: string,
    projectId: string,
    body: {
      sourcePath: string;
      targetLocale: string;
      externalStringIds: string[];
      onlyResolved: boolean;
    },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ deletedCount: number }>(
      catPath(organizationSlug, projectId, "strings", "comments", "delete"),
      { method: "POST", body, ...options },
    );
  }

  /** Adds and removes tags on native strings; answers each string's tags after the change. */
  setTags(
    organizationSlug: string,
    projectId: string,
    body: {
      sourcePath: string;
      externalStringIds: string[];
      addTags: string[];
      removeTags: string[];
    },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{
      updatedCount: number;
      segments: { externalStringId: string; tags: string[] }[];
    }>(catPath(organizationSlug, projectId, "strings", "tags"), {
      method: "POST",
      body,
      ...options,
    });
  }

  /** Sets or clears (null) a native string's design link. */
  setDesignUrl(
    organizationSlug: string,
    projectId: string,
    externalStringId: string,
    body: { sourcePath: string; externalStringId: string; designUrl: string | null },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ segment: { externalStringId: string; designUrl: string | null } }>(
      catPath(organizationSlug, projectId, "segments", externalStringId, "design-url"),
      { method: "POST", body, ...options },
    );
  }

  /** Sets or clears (null or blank) a native string's context note for translators. */
  setKeyContext(
    organizationSlug: string,
    projectId: string,
    externalStringId: string,
    body: { sourcePath: string; externalStringId: string; context: string | null },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ segment: { externalStringId: string; context: string | null } }>(
      catPath(organizationSlug, projectId, "segments", externalStringId, "context"),
      { method: "POST", body, ...options },
    );
  }

  /** Changes a string's source text; refused unless the project allows editing it here. */
  setSourceText(
    organizationSlug: string,
    projectId: string,
    externalStringId: string,
    body: {
      sourcePath: string;
      externalStringId: string;
      sourceText: string;
      /** A small fix: leave approved translations approved. */
      keepApproved: boolean;
    },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ segment: { externalStringId: string; sourceText: string } }>(
      catPath(organizationSlug, projectId, "segments", externalStringId, "source-text"),
      { method: "POST", body, ...options },
    );
  }

  /**
   * Splits a segment in two at a cursor offset of its source text, for every language, preserving
   * the leading segment's ID, translations, comments, and revision history.
   */
  splitSegment(
    organizationSlug: string,
    projectId: string,
    externalStringId: string,
    body: CatSegmentSplitBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<CatSegmentEditResponse>(
      catPath(organizationSlug, projectId, "segments", externalStringId, "split"),
      { method: "POST", body, ...options },
    );
  }

  /**
   * Joins a segment with the file's next one, for every language, preserving the leading segment's
   * ID and merging translations, comments, and revision history.
   */
  joinSegmentWithNext(
    organizationSlug: string,
    projectId: string,
    externalStringId: string,
    body: CatSegmentEditBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<CatSegmentEditResponse>(
      catPath(organizationSlug, projectId, "segments", externalStringId, "join-next"),
      { method: "POST", body, ...options },
    );
  }

  treatAsImage(
    organizationSlug: string,
    projectId: string,
    externalStringId: string,
    body: ProjectFileContentEditorTreatAsImageBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<GoSvcRecord>(
      catPath(organizationSlug, projectId, "segments", externalStringId, "treat-as-image"),
      { method: "POST", body, ...options },
    );
  }

  treatAsVideo(
    organizationSlug: string,
    projectId: string,
    externalStringId: string,
    body: ProjectFileContentEditorTreatAsVideoBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<GoSvcRecord>(
      catPath(organizationSlug, projectId, "segments", externalStringId, "treat-as-video"),
      { method: "POST", body, ...options },
    );
  }

  /** The queries this person asked about a string, with their answers. */
  segmentQuestions(
    organizationSlug: string,
    projectId: string,
    externalStringId: string,
    query: ProjectFileContentEditorSegmentQuery,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<CatSegmentQuestionsResponse>(
      catPath(organizationSlug, projectId, "segments", externalStringId, "questions"),
      { ...options, query: { ...query, ...options.query } },
    );
  }

  /** Asks the project's team about a string, as a query with the Context request template. */
  askQuestion(
    organizationSlug: string,
    projectId: string,
    externalStringId: string,
    body: CatAskQuestionBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<CatAskQuestionResponse>(
      catPath(organizationSlug, projectId, "segments", externalStringId, "questions"),
      { method: "POST", body, ...options },
    );
  }

  /**
   * A reviewer sends a translated string back to its translator: the translation becomes
   * `rejected` with its text kept, the reason is posted as a comment, and the last human
   * translator gets a `sent_back` notification.
   */
  sendBackTranslation(
    organizationSlug: string,
    projectId: string,
    externalStringId: string,
    body: CatSendBackBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<CatSendBackResponse>(
      catPath(organizationSlug, projectId, "segments", externalStringId, "send-back"),
      { method: "POST", body, ...options },
    );
  }

  /** Sets a translation's review state without changing its text. */
  updateStatus(
    organizationSlug: string,
    projectId: string,
    body: ProjectFileCatStatusBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<GoSvcRecord>(
      catPath(organizationSlug, projectId, "translations", "status"),
      { method: "PATCH", body, ...options },
    );
  }

  updateImageStatus(
    organizationSlug: string,
    projectId: string,
    body: ProjectFileContentEditorImageStatusBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<GoSvcRecord>(
      catPath(organizationSlug, projectId, "images", "status"),
      { method: "PATCH", body, ...options },
    );
  }

  stringContext(
    organizationSlug: string,
    projectId: string,
    body: ProjectFileStringContextBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<ProjectFileStringContextResponse>(
      orgPath(organizationSlug, "projects", projectId, "files", "string-context"),
      { method: "POST", body, ...options },
    );
  }

  validateSegment(body: ValidateSegmentBody, options: GoSvcRequestOptions = {}) {
    return this.request.json<ValidateSegmentResult>("/v1/validate/segment", {
      method: "POST",
      body,
      ...options,
    });
  }

  exportFilteredEditorRows(body: EditorExportBody, options: GoSvcRequestOptions = {}) {
    return this.request.download("/v1/editor-export/filtered/serialize", {
      method: "POST",
      body,
      ...options,
    });
  }
}
