"use client";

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
import type { ContentEditorFailures } from "@/packages/content-editor/showing-failures/failures";
import type { ImageEditRequest } from "@/lib/projects/files/image-edit";
import type { ContentEditorSendBackInput } from "@/packages/content-editor/changing-strings/send-back";
import type { ContentEditorSegmentEditInput } from "@/packages/content-editor/changing-strings/split-and-join";
import { useCallback, useEffect, useEffectEvent, type MutableRefObject } from "react";
import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { ContentEditorBulkProgressListener } from "@/components/content-editor/shared/dependencies";
import { useIntl, type IntlShape } from "react-intl";
import { toast } from "sonner";

import {
  maxCatLockedStringBatch,
  maxNativeContentEditorHiddenStringBatch,
  type ProjectFileContentEditorComment,
  type ProjectFileContentEditorQueueFile,
  type ProjectFileContentEditorTranslation,
} from "@/api/routes/project/project.schema";
import { readApiError, readApiResponseError } from "@/lib/api-error";
import { fetchReportingSent, type SentBytes } from "@/lib/file-storage/fetch-reporting-sent";
import { apiClient } from "@/lib/api-client-instance";
import { withCatBranch } from "@/lib/go-svc/go-svc-cat-api";
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import { goSvcErrorMessage, isCatDeferredToApp } from "@/lib/go-svc/go-svc-error";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";

import type { ContentEditorProjectSource } from "@/components/content-editor/shared/content-editor-native-project";
import { canUseGoSvcCat } from "@/components/content-editor/shared/content-editor-native-project";
import {
  ContentEditorSessionExpiredError,
  isSessionExpiredError,
  signInAgainUrl,
} from "@/components/content-editor/shared/content-editor-session-expired-error";
import { ContentEditorStaleFileError } from "@/packages/content-editor/working-together/file-save";
import { contentEditorStaleFileNoticeMessages } from "@/packages/content-editor/working-together/stale-file-notice.messages";
import { ContentEditorStaleTranslationError } from "@/components/content-editor/shared/content-editor-stale-translation-error";
import type {
  ContentEditorIssueType,
  ContentEditorQueueSegment,
} from "@/packages/strings/describing-strings/string-types";

import { requireProviderExternalResourceId } from "./project-file-content-editor-mapper";
import { isContentEditorAllFilesSourcePath } from "@/lib/projects/content-editor-all-files";
import {
  useInvalidateCatSegmentComments,
  useInvalidateCommentsOfStrings,
} from "./use-content-editor-segment-comments";
import { projectFileCatSegmentCommentsQueryKey } from "./content-editor-segment-comments-key";
import type { ContentEditorRefusedSaves } from "@/packages/content-editor/working-together/refused-saves";
import { projectFileCatSegmentTargetQueryKey } from "./content-editor-segment-target-key";
import {
  loadedSegmentTargetText,
  loadedSegmentTargetVersion,
  useInvalidateCatSegmentTarget,
  useSyncCatSegmentTargetAfterSave,
} from "./use-content-editor-segment-target";
import {
  ContentEditorRejectedSaveError,
  ContentEditorUnansweredSaveError,
  type ContentEditorLiveSync,
} from "./live-sync/content-editor-live-sync";
import type { ContentEditorSettledEdit } from "./live-sync/content-editor-live-conflicts";
import { ContentEditorOtherTextError } from "@/packages/content-editor/translating-identical-strings/group-variants-controller";
import { invalidateContentEditorTargets } from "./live-sync/content-editor-live-registry";
import { rejectionMessage } from "./live-sync/content-editor-rejection-message";
import { RejectReason } from "@/lib/harmonia/gen/harmonia/v1/mutation_pb";
import type { TranslationSaveQaReport } from "@/lib/qa/revision-qa-check";
import { useContentEditorMutationsMessages } from "./use-content-editor-mutations.messages";
import { contentEditorSegmentSendBackMessages } from "@/packages/content-editor/changing-strings/send-back.messages";
import { segmentRevisionsQueryKeyRoot } from "../activity-log/content-editor-segment-revisions-query-key";
import { contentEditorSourceReviewMessages } from "@/packages/strings/describing-strings/source-review.messages";
import { projectSourceReviewQueryKey } from "@/lib/projects/source-review/source-review-query";
import { catGroupVariantsQueryKeyRoot } from "../groups/use-content-editor-group-variants";
import {
  qaHistoryQueryKey,
  qaHistoryQueryKeyRoot,
} from "../qa-history/content-editor-qa-history-query-key";
import {
  CONTENT_EDITOR_QUEUE_QUERY_ROOT,
  type ContentEditorPendingRowMutationHandle,
  type ContentEditorQueueRowSync,
} from "./queue-sync/content-editor-queue-sync";
import {
  groupStatusAfterGroupSave,
  type ContentEditorRowMutation,
} from "./queue-sync/content-editor-row-mutation";

/** A reviewer sending a translated string back to its translator, with the reason why. */
/** Live edits run without a network: Harmonia keeps them, and a REST request fails at once. */
const LIVE_EDIT_OPTIONS = { networkMode: "always" } as const;

/** Whether a request got no answer, so that it is not known whether the server saw it. */
function isUnreachable(error: unknown) {
  return (
    (error instanceof GoSvcClientError && error.code === "network_error") ||
    (typeof navigator !== "undefined" && navigator.onLine === false)
  );
}

/** The newer file a refused save names, or `undefined` when it was refused for another reason. */
async function readStaleFileSrc(response: Response): Promise<string | null | undefined> {
  const body = (await response
    .clone()
    .json()
    .catch(() => null)) as { error?: unknown; details?: { targetAssetUrl?: unknown } } | null;
  if (body?.error !== "stale_base") return undefined;
  const src = body.details?.targetAssetUrl;
  return typeof src === "string" ? src : null;
}

/** What a refused save says about the translation it would have replaced. */
type RefusedOver = {
  text?: string;
  status?: string;
  changedByName?: string;
  changedCopies?: number;
  copies?: number;
};

/** The code and details of a refusal that the person can act on, or undefined for another error. */
function staleRefusal(error: unknown) {
  if (!(error instanceof GoSvcClientError)) return undefined;
  if (error.code !== "stale_base" && error.code !== "source_changed") return undefined;
  const details = (error.details ?? {}) as RefusedOver & { sourceText?: string };
  return { code: error.code, details };
}

const SESSION_EXPIRED_TOAST_ID = "content-editor-session-expired";

type RowMutationContext = { handle: ContentEditorPendingRowMutationHandle } | undefined;

export type ContentEditorSegmentFileIdentity = Pick<
  ContentEditorQueueSegment,
  "sourcePath" | "externalResourceId" | "resourceType"
>;

/**
 * Reads identity for segments the workspace still holds after their queue page was
 * evicted from the bounded page window, so mutations on a retained selection resolve
 * a real source file instead of the aggregate "all files" path.
 */
export type ContentEditorSegmentFileIdentityLookupRef = MutableRefObject<
  ((externalStringId: string) => ContentEditorSegmentFileIdentity | undefined) | null
>;

function resolveCatMutationFileIdentity(
  input: {
    sourcePath: string;
    contentEditorFile: ProjectFileContentEditorQueueFile | null | undefined;
    retainedSegmentIdentityRef?: ContentEditorSegmentFileIdentityLookupRef;
  },
  externalStringId: string,
  intl: IntlShape,
) {
  const segment: ContentEditorSegmentFileIdentity | undefined =
    input.contentEditorFile?.segments.find(
      (entry) => entry.externalStringId === externalStringId,
    ) ?? input.retainedSegmentIdentityRef?.current?.(externalStringId);
  const sourcePath =
    segment?.sourcePath?.trim() ||
    (isContentEditorAllFilesSourcePath(input.sourcePath) ? "" : input.sourcePath);

  if (!sourcePath) {
    throw new Error(intl.formatMessage(useContentEditorMutationsMessages.missingSegmentSourceFile));
  }

  const externalResourceId = segment?.externalResourceId
    ? segment.externalResourceId
    : input.contentEditorFile?.provider
      ? requireProviderExternalResourceId(input.contentEditorFile, intl)
      : undefined;
  const resourceType = segment?.resourceType ?? input.contentEditorFile?.provider?.resourceType;

  return { sourcePath, externalResourceId, resourceType };
}

export type ContentEditorGroupSaveScope = { sourcePath: string; sourcePaths?: string[] };

function resolveGroupSave(
  scope: ContentEditorGroupSaveScope | null | undefined,
  segment: { occurrenceCount?: number } | undefined,
  variant: { occurrenceIds: string[] } | undefined,
) {
  if (!scope) return null;
  if (variant) return { ...scope, occurrenceIds: variant.occurrenceIds };
  return (segment?.occurrenceCount ?? 0) > 1 ? scope : null;
}

function chunkItems<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}

/** Strings one approval of source text changed, and its time, which taking it back has to name. */
export type SourceApproval = { externalStringIds: string[]; approvedAt: string };

/** go-svc takes 2 MB in a request, and a character is at most a few bytes of it. */
const MAX_SOURCE_TEXT_BATCH_LENGTH = 300_000;

/** Batches of strings sent with their source text, small enough for one request. */
function chunkBySourceText<T extends { sourceText: string }>(rows: T[]): T[][] {
  const chunks: T[][] = [];
  let length = 0;
  for (const row of rows) {
    const last = chunks.at(-1);
    length += row.sourceText.length;
    if (
      last &&
      last.length < maxNativeContentEditorHiddenStringBatch &&
      length <= MAX_SOURCE_TEXT_BATCH_LENGTH
    ) {
      last.push(row);
    } else {
      chunks.push([row]);
      length = row.sourceText.length;
    }
  }
  return chunks;
}

/** Counts rows as their batches are saved. One batch has no steps, so it reports nothing. */
function batchProgress(chunks: string[][], onProgress?: ContentEditorBulkProgressListener) {
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  let completed = 0;
  const report = () => {
    if (chunks.length > 1) onProgress?.(completed, total);
  };
  report();
  return (chunk: string[]) => {
    completed += chunk.length;
    report();
  };
}

/** File-tree `isHidden` and per-file progress both change when strings are hidden. */
function invalidateContentEditorFileMetadata(
  queryClient: QueryClient,
  organizationSlug: string,
  projectId: string,
) {
  return Promise.all([
    queryClient.invalidateQueries({
      queryKey: ["project-files", organizationSlug, projectId],
    }),
    queryClient.invalidateQueries({
      queryKey: ["project-file-progress", organizationSlug, projectId],
    }),
    queryClient.invalidateQueries({
      queryKey: ["project-hidden-files", organizationSlug, projectId],
    }),
  ]);
}

/** The job lists that show a task a send back opened again: My jobs, project, editor. */
function invalidateReopenedTaskLists(
  queryClient: QueryClient,
  organizationSlug: string,
  projectId: string,
) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ["jobs", organizationSlug] }),
    queryClient.invalidateQueries({
      queryKey: ["project-overview-jobs", organizationSlug, projectId],
    }),
    queryClient.invalidateQueries({
      queryKey: ["content-editor-open-key-jobs", organizationSlug, projectId],
    }),
    queryClient.invalidateQueries({
      queryKey: ["task-job-content-editor", organizationSlug, projectId],
    }),
  ]);
}

function prefersGoSvcCat(input: {
  goSvcClient?: GoSvcClient;
  projectId: string;
  projectSource?: ContentEditorProjectSource | null;
  contentEditorFile: ProjectFileContentEditorQueueFile | null | undefined;
}) {
  return (
    Boolean(input.goSvcClient) &&
    canUseGoSvcCat({
      projectId: input.projectId,
      projectSource: input.projectSource,
    }) &&
    !input.contentEditorFile?.provider
  );
}

async function captureNativeCatTranslationSideEffectsViaApp(input: {
  organizationSlug: string;
  projectId: string;
  sourcePath: string;
  targetLocale: string;
  externalStringId: string;
  text: string;
  approve?: boolean;
}) {
  try {
    await apiClient.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.translations["reporting-capture"].$post({
      param: {
        organizationSlug: input.organizationSlug,
        projectId: input.projectId,
      },
      json: {
        sourcePath: input.sourcePath,
        targetLocale: input.targetLocale,
        externalStringId: input.externalStringId,
        text: input.text,
        approve: input.approve,
      },
    });
  } catch {
    // Reporting and product analytics capture are best-effort and must not block CAT saves.
  }
}

async function captureNativeCatCommentProductUsageViaApp(input: {
  organizationSlug: string;
  projectId: string;
  sourcePath: string;
  targetLocale: string;
  externalStringId: string;
  text: string;
  type?: "comment" | "issue";
}) {
  try {
    await apiClient.api.orgs[":organizationSlug"].projects[":projectId"].files.detail.cat.comments[
      "product-usage-capture"
    ].$post({
      param: {
        organizationSlug: input.organizationSlug,
        projectId: input.projectId,
      },
      json: {
        sourcePath: input.sourcePath,
        targetLocale: input.targetLocale,
        externalStringId: input.externalStringId,
        text: input.text,
        type: input.type,
      },
    });
  } catch {
    // Product analytics capture is best-effort and must not block CAT comments.
  }
}

async function runNativeCat<T>(
  preferGoSvc: boolean,
  goSvc: () => Promise<T>,
  app: () => Promise<T>,
  fallback: string,
): Promise<T> {
  if (!preferGoSvc) {
    return app();
  }

  try {
    return await goSvc();
  } catch (error) {
    if (isCatDeferredToApp(error)) {
      return app();
    }
    // The editor reloads the row on this one, so it must keep its type.
    if (error instanceof ContentEditorStaleTranslationError) throw error;
    // It carries the text that a variant's next save may replace.
    if (error instanceof ContentEditorOtherTextError) throw error;
    // The editor shows its own sign-in prompt for this one instead of a second error.
    if (error instanceof ContentEditorSessionExpiredError) throw error;
    // go-svc words an unexpected failure as "Internal server error", which says nothing useful.
    if (error instanceof GoSvcClientError && error.code === "internal_error") {
      throw new Error(fallback);
    }
    throw new Error(goSvcErrorMessage(error, fallback), { cause: error });
  }
}

export function useContentEditorMutations(input: {
  organizationSlug: string;
  projectId: string;
  projectSource?: ContentEditorProjectSource | null;
  sourcePath: string;
  targetLocale: string;
  contentEditorFile: ProjectFileContentEditorQueueFile | null | undefined;
  retainedSegmentIdentityRef?: ContentEditorSegmentFileIdentityLookupRef;
  /**
   * The open queue. Edits show in it at once and are written to its loaded pages when the server
   * accepts them; it reads again only the rows whose server-made fields can change.
   */
  queueSync: ContentEditorQueueRowSync;
  onTranslationSaved?: (segmentId: string, targetText: string, isApproved: boolean) => void;
  goSvcClient?: GoSvcClient;
  /** Native version branch of the open queue; omitted on `main`. */
  branch?: string | null;
  /** Queue scope for grouped rows. Saves on rows with several occurrences write to all of them. */
  groupScope?: ContentEditorGroupSaveScope | null;
  /** Sends saves and comments through Harmonia for the strings it follows. */
  liveSync?: ContentEditorLiveSync | null;
  /** Shows a refused save where there is no live sync to do it. */
  refusedSaves?: ContentEditorRefusedSaves;
  /** Shows under its string what a save or comment was refused for. */
  failures: ContentEditorFailures;
  /** The server has approved a translation, which can be some time after it was sent. */
  onApprovalSynced?: () => void;
}) {
  const intl = useIntl();
  const catOptions = withCatBranch(input.branch);
  const queryClient = useQueryClient();
  const invalidateSegmentTarget = useInvalidateCatSegmentTarget();
  const syncSegmentTargetAfterSave = useSyncCatSegmentTargetAfterSave();
  const invalidateSegmentComments = useInvalidateCatSegmentComments();
  const invalidateCommentsOfStrings = useInvalidateCommentsOfStrings();

  /**
   * Asks the person to sign in again, and returns what it said. The sign-in page opens in a new
   * tab, so this one keeps its unsaved text; the message stays until they act on it.
   */
  const showSessionExpired = () => {
    const message = intl.formatMessage(useContentEditorMutationsMessages.sessionExpired);
    // One message however many saves the ended session refuses.
    toast.error(message, {
      id: SESSION_EXPIRED_TOAST_ID,
      duration: Number.POSITIVE_INFINITY,
      action: {
        label: intl.formatMessage(useContentEditorMutationsMessages.signInAgain),
        onClick: () => {
          window.open(signInAgainUrl(window.location), "_blank", "noopener");
        },
      },
    });
    return message;
  };

  const { queueSync } = input;
  /** Shows a row change at once; the mutation's callbacks confirm or drop it. */
  const beginRowMutation = (mutation: ContentEditorRowMutation): RowMutationContext => ({
    handle: queueSync.beginRowMutation(mutation),
  });
  /**
   * A batch that failed part way may have saved its first chunks. Stop showing the change and
   * read the rows again, so they show what the server kept.
   */
  const settleFailedBatch = (context: RowMutationContext, segmentIds: readonly string[]) => {
    context?.handle.reject();
    void queueSync.refreshRows([...new Set(segmentIds)]).catch(() => undefined);
  };
  /** The project overview says how many strings wait. */
  const refreshSourceReviewCount = () =>
    void queryClient.invalidateQueries({
      queryKey: projectSourceReviewQueryKey(input.organizationSlug, input.projectId),
    });
  /** The settled summary of a grouped row after a save that wrote all of its occurrences. */
  const groupSettleMutation = (
    variables: {
      externalStringId: string;
      targetLocale?: string;
      variant?: unknown;
    },
    saved: { text: string; isApproved: boolean },
  ): ContentEditorRowMutation | null => {
    if (variables.variant) {
      return null;
    }
    const segment = input.contentEditorFile?.segments.find(
      (entry) => entry.externalStringId === variables.externalStringId,
    );
    if (!resolveGroupSave(input.groupScope, segment, undefined)) {
      return null;
    }
    const locale = variables.targetLocale ?? input.targetLocale;
    return {
      kind: "settle_group",
      segmentIds: [variables.externalStringId],
      locale,
      ...(locale === input.targetLocale ? { groupStatus: groupStatusAfterGroupSave(saved) } : {}),
    };
  };

  // A save names its string's file when the queue does not hold the string.
  const saveFileIdentity = (variables: {
    externalStringId: string;
    fileIdentity?: ContentEditorSegmentFileIdentity;
  }) =>
    variables.fileIdentity?.sourcePath?.trim()
      ? {
          sourcePath: variables.fileIdentity.sourcePath,
          externalResourceId: variables.fileIdentity.externalResourceId ?? undefined,
          resourceType: variables.fileIdentity.resourceType,
        }
      : resolveCatMutationFileIdentity(input, variables.externalStringId, intl);

  const { liveSync } = input;
  // Without live sync, an edit made offline waits for the network.
  const editOptions = liveSync ? LIVE_EDIT_OPTIONS : undefined;

  /** A save adds to the string's history, and to what its translation is compared with. */
  const refreshRevisions = () => {
    const project = [input.organizationSlug, input.projectId] as const;
    for (const queryKey of [
      segmentRevisionsQueryKeyRoot(...project),
      ["content-editor-activity-logs", ...project],
    ]) {
      void queryClient.invalidateQueries({ queryKey }).catch(() => undefined);
    }
  };

  /**
   * Says under a string why its save was refused, unless its field already shows the newer text
   * next to the person's own.
   */
  const showChangedMeanwhile = (
    { externalStringId, targetLocale }: { externalStringId: string; targetLocale: string },
    reason: string,
  ) => {
    const conflicts = (liveSync ? liveSync.edits : input.refusedSaves)?.conflicts;
    if (conflicts?.needsChoice([externalStringId], targetLocale)) return;
    input.failures.showOnString(externalStringId, {
      title: intl.formatMessage(useContentEditorMutationsMessages.failedToSaveTranslation),
      reason,
    });
  };

  /** Finishes an edit once the server has answered, however long ago the editor sent it. */
  const settleLiveEdit = useEffectEvent((settled: ContentEditorSettledEdit) => {
    const { edit, segmentId, sourcePath, targetLocale } = settled;
    const { intent } = edit.mutation;
    const { organizationSlug, projectId } = input;
    if ("rejection" in settled) {
      if (settled.isAwaited) return;
      // The conflict notice in its field already says that someone else changed the text.
      if (liveSync?.edits.conflicts.needsChoice([segmentId], targetLocale)) return;
      input.failures.showOnString(segmentId, {
        title: intl.formatMessage(
          intent.case === "addComment"
            ? useContentEditorMutationsMessages.failedToPostComment
            : useContentEditorMutationsMessages.failedToSaveTranslation,
        ),
        reason: rejectionMessage(intl, settled.rejection),
      });
      return;
    }
    queueSync.noteRowsChanged([segmentId]);
    if (intent.case === "addComment") {
      void captureNativeCatCommentProductUsageViaApp({
        organizationSlug,
        projectId,
        sourcePath,
        targetLocale,
        externalStringId: segmentId,
        text: intent.value.text,
        type: "comment",
      });
    }
    if (intent.case !== "saveTranslation") return;
    const { text, approve, group } = intent.value;
    void captureNativeCatTranslationSideEffectsViaApp({
      organizationSlug,
      projectId,
      sourcePath,
      targetLocale,
      externalStringId: segmentId,
      text,
      approve,
    });
    void queryClient
      .invalidateQueries({
        queryKey: group
          ? qaHistoryQueryKeyRoot(organizationSlug, projectId)
          : qaHistoryQueryKey(organizationSlug, projectId, segmentId, targetLocale),
      })
      .catch(() => undefined);
    if (group) {
      void invalidateContentEditorTargets(queryClient, input).catch(() => undefined);
      void queryClient
        .invalidateQueries({ queryKey: catGroupVariantsQueryKeyRoot(organizationSlug, projectId) })
        .catch(() => undefined);
    }
    refreshRevisions();
    queueSync.dropInactiveLists();
    if (approve) input.onApprovalSynced?.();
  });
  useEffect(() => liveSync?.onSettled((settled) => settleLiveEdit(settled)), [liveSync]);

  const saveMutation = useMutation({
    ...editOptions,
    mutationFn: async (mutationInput: {
      externalStringId: string;
      text: string;
      approve?: boolean;
      /** Part of a bulk action: its QA gate may not be overridden one row at a time. */
      deferQueueRefresh?: boolean;
      targetLocale?: string;
      /** Saves one translation variant: only these occurrences, identified by one of them. */
      variant?: {
        sourcePath: string;
        occurrenceIds: string[];
        /** Every text the person was shown for these occurrences. */
        seenTexts: readonly string[];
        /** The row the occurrences belong to, whose source the person translated. */
        rowId: string;
      };
      /** The save gate's outcome, recorded by go-svc on the new revision. */
      qa?: TranslationSaveQaReport;
      /** The version the text was compared with, when that is not the one the editor loaded. */
      baseVersion?: number;
      /** Fails the save unless the server accepted it, also while live edits are on. */
      requireAnswer?: boolean;
      /**
       * The string's file, for a string the queue does not hold, such as a plural form only
       * another language uses that All languages shows.
       */
      fileIdentity?: ContentEditorSegmentFileIdentity;
    }) => {
      const segment = input.contentEditorFile?.segments.find(
        (entry) => entry.externalStringId === mutationInput.externalStringId,
      );
      const group = resolveGroupSave(input.groupScope, segment, mutationInput.variant);
      // Hidden is informational (hidden-string ADRs). Only an explicit lock blocks saves.
      // `isLocked` is for the queue's language: a string can be locked in that one only.
      // go-svc refuses a save to another language that is locked too.
      if (
        segment?.isLocked &&
        (mutationInput.targetLocale ?? input.targetLocale) === input.targetLocale
      ) {
        throw new Error(
          intl.formatMessage(useContentEditorMutationsMessages.cannotEditLockedStringTranslation),
        );
      }

      // A variant names its occurrence's file, which the queue may not hold: look the
      // string's file up only when it is needed.
      const { sourcePath, externalResourceId } = mutationInput.variant
        ? { sourcePath: mutationInput.variant.sourcePath, externalResourceId: undefined }
        : saveFileIdentity(mutationInput);
      const fallback = intl.formatMessage(
        useContentEditorMutationsMessages.failedToSaveTranslation,
      );

      // The version of the text this person saw, so a save over someone else's newer text is
      // refused. A save to some of a row's strings goes by their texts alone, below.
      const targetInput = mutationInput.variant
        ? undefined
        : {
            organizationSlug: input.organizationSlug,
            projectId: input.projectId,
            ...saveFileIdentity(mutationInput),
            targetLocale: mutationInput.targetLocale ?? input.targetLocale,
            externalStringId: mutationInput.externalStringId,
          };
      const baseVersion = targetInput
        ? (mutationInput.baseVersion ?? loadedSegmentTargetVersion(queryClient, targetInput))
        : undefined;

      const cell = {
        sourcePath,
        targetLocale: mutationInput.targetLocale ?? input.targetLocale,
        externalStringId: mutationInput.externalStringId,
      };
      const conflicts = (liveSync ? liveSync.edits : input.refusedSaves)?.conflicts;
      const noticeCell = {
        sourcePath,
        targetLocale: cell.targetLocale,
        segmentId: cell.externalStringId,
      };
      // The source this person translated: the list can show a newer one by now.
      const rowId = mutationInput.variant?.rowId ?? mutationInput.externalStringId;
      const row = input.contentEditorFile?.segments.find(
        (entry) => entry.externalStringId === rowId,
      );
      const baseSourceText =
        conflicts?.typedOver.sourceText(rowId, cell.targetLocale) ?? row?.sourceText;
      // A row that can be saved as one showed one text for all its strings, and after a refusal
      // the other text too.
      const refusedBefore = conflicts?.noticeOn([cell.externalStringId], cell.targetLocale);
      const loadedText = targetInput
        ? loadedSegmentTargetText(queryClient, targetInput)
        : undefined;
      // Without live sync a read can bring someone else's text under unsaved text. Its version is
      // then no longer the one this person typed over.
      const typedOverText =
        liveSync || refusedBefore ? undefined : conflicts?.typedOverText(noticeCell);
      const isReadSince =
        typedOverText !== undefined &&
        loadedText !== undefined &&
        typedOverText.trim() !== loadedText.trim();
      const shownText = isReadSince ? typedOverText : loadedText;
      const baseTexts =
        mutationInput.variant?.seenTexts ??
        (refusedBefore?.kind === "conflict" ? refusedBefore.seenTexts : undefined) ??
        (shownText === undefined ? undefined : [shownText].filter((text) => text.trim() !== ""));
      const groupSave = group && baseTexts ? { ...group, baseTexts: [...baseTexts] } : group;
      const route =
        prefersGoSvcCat(input) && (group || baseVersion !== undefined)
          ? (liveSync?.editRoute(cell) ?? "rest")
          : "rest";
      const refuseStaleSave = async (details: RefusedOver = {}) => {
        // Show the newer text, so the person decides with it in front of them. A failed
        // refresh still leaves the message saying why the save was refused.
        if (targetInput) {
          try {
            await invalidateSegmentTarget(targetInput, { evenIfLive: true });
          } catch {
            // Keep the refusal below.
          }
        }
        const loaded = targetInput ? loadedSegmentTargetText(queryClient, targetInput) : undefined;
        const theirs = details.text ?? loaded;
        const { changedByName = "", changedCopies = 0, copies = 0 } = details;
        const message = intl.formatMessage(
          useContentEditorMutationsMessages.translationChangedSinceLoaded,
        );
        if (mutationInput.variant && theirs) {
          return new ContentEditorOtherTextError(
            changedByName
              ? intl.formatMessage(useContentEditorMutationsMessages.otherTextSavedBy, {
                  name: changedByName,
                  text: theirs,
                })
              : intl.formatMessage(useContentEditorMutationsMessages.otherTextSaved, {
                  text: theirs,
                }),
            theirs,
          );
        }
        // Without a text from the server, the same one as before means that the refresh failed:
        // there is nothing newer to show.
        if (theirs !== undefined && (details.text !== undefined || theirs !== shownText)) {
          const conflict = {
            theirs,
            isApproved: details.status === "approved",
            changedBy: changedByName,
            approve: mutationInput.approve ?? false,
            ...(group
              ? { seenTexts: [...new Set([...(baseTexts ?? []), theirs])].filter(Boolean) }
              : {}),
            ...(copies > 1 ? { copies: { changed: changedCopies, total: copies } } : {}),
          };
          if (!liveSync) input.refusedSaves?.show(noticeCell, conflict);
          else if (route !== "rest") {
            liveSync.showConflict(
              cell,
              conflict,
              group ? { ...group, baseTexts: conflict.seenTexts ?? [] } : undefined,
            );
          }
        }
        showChangedMeanwhile(cell, message);
        return new ContentEditorStaleTranslationError(message);
      };
      const refuseChangedSource = async (newerSource: string | undefined) => {
        const hasUnsavedText = conflicts?.unsavedText(noticeCell) !== undefined;
        if (hasUnsavedText) {
          conflicts?.typedOver.refuse(noticeCell, {
            sourceText: baseSourceText,
            newerSource,
            approve: mutationInput.approve ?? false,
          });
        }
        // A failed read still leaves the note, which has the new source from the refusal.
        await Promise.allSettled([
          queueSync.refreshRows([rowId]),
          // The new source also gave the translation a new version, which is no one's new text.
          targetInput ? invalidateSegmentTarget(targetInput, { evenIfLive: true }) : undefined,
        ]);
        const theirs = targetInput ? loadedSegmentTargetText(queryClient, targetInput) : undefined;
        if (hasUnsavedText && theirs !== undefined && theirs !== shownText) {
          const approve = mutationInput.approve ?? false;
          if (liveSync) liveSync.showConflict(cell, { changedBy: "", approve });
          else input.refusedSaves?.show(noticeCell, { theirs, changedBy: "", approve });
        }
        const message = intl.formatMessage(
          useContentEditorMutationsMessages.sourceChangedSinceLoaded,
        );
        showChangedMeanwhile(cell, message);
        return new ContentEditorStaleTranslationError(message);
      };
      const saveLive = async () => {
        const shown = queryClient.getQueryData<ProjectFileContentEditorTranslation | null>(
          projectFileCatSegmentTargetQueryKey({
            organizationSlug: input.organizationSlug,
            projectId: input.projectId,
            ...saveFileIdentity(mutationInput),
            ...cell,
          }),
        );
        try {
          return await liveSync?.save(
            {
              ...cell,
              text: mutationInput.text,
              approve: mutationInput.approve ?? false,
              // The texts seen in a variant's strings stand for their versions.
              baseVersion: mutationInput.variant
                ? (liveSync?.syncedVersion(cell) ?? 0)
                : (baseVersion ?? shown?.version ?? 0),
              baseText: shown?.text,
              baseSourceText,
              group: group && { ...group, baseTexts: baseTexts ?? [] },
              qa: mutationInput.qa,
            },
            // A group's other strings are only known once it is saved, and a bulk approval counts
            // what the server refused.
            {
              waitForAnswer: Boolean(group || mutationInput.deferQueueRefresh),
              ...(mutationInput.requireAnswer ? { requireAnswer: true } : {}),
            },
          );
        } catch (error) {
          if (error instanceof ContentEditorUnansweredSaveError) throw new Error(fallback);
          if (!(error instanceof ContentEditorRejectedSaveError)) throw error;
          const message = rejectionMessage(intl, error.rejection);
          const { reason, current, changedByName } = error.rejection;
          if (reason === RejectReason.CONFLICT && mutationInput.variant) {
            const theirs =
              current?.entity.case === "translation" ? current.entity.value.text : undefined;
            throw await refuseStaleSave({ text: theirs, changedByName });
          }
          if (reason !== RejectReason.CONFLICT && reason !== RejectReason.SOURCE_CHANGED) {
            throw new Error(message);
          }
          showChangedMeanwhile(cell, message);
          throw new ContentEditorStaleTranslationError(message);
        }
      };

      if (isReadSince) throw await refuseStaleSave();

      return runNativeCat<{
        translation: ProjectFileContentEditorTranslation;
        isLive: boolean;
      }>(
        prefersGoSvcCat(input),
        async () => {
          if (route === "live") {
            const translation = await saveLive();
            if (translation) return { translation, isLive: true };
          }
          const saved = await input
            .goSvcClient!.cat.saveTranslation(
              input.organizationSlug,
              input.projectId,
              {
                sourcePath,
                targetLocale: mutationInput.targetLocale ?? input.targetLocale,
                externalStringId: mutationInput.externalStringId,
                text: mutationInput.text,
                approve: mutationInput.approve,
                ...(groupSave ? { group: groupSave } : {}),
                ...(baseSourceText !== undefined ? { baseSourceText } : {}),
                ...(mutationInput.qa ? { qa: mutationInput.qa } : {}),
                ...(baseVersion !== undefined ? { baseVersion } : {}),
              },
              catOptions,
            )
            .catch(async (error: unknown) => {
              if (route !== "rest" && isUnreachable(error)) {
                const translation = await saveLive();
                if (translation) return { translation, isLive: true };
              }
              if (isSessionExpiredError(error)) {
                throw new ContentEditorSessionExpiredError(showSessionExpired());
              }
              const refusal = staleRefusal(error);
              if (!refusal) throw error;
              throw refusal.code === "source_changed"
                ? await refuseChangedSource(refusal.details.sourceText)
                : await refuseStaleSave(refusal.details);
            });
          if ("isLive" in saved) return saved;
          // Product analytics only; Reports learns of the save from the Go service's activity
          // event through the reporting-capture cron, so the save does not wait on this.
          void captureNativeCatTranslationSideEffectsViaApp({
            organizationSlug: input.organizationSlug,
            projectId: input.projectId,
            sourcePath,
            targetLocale: mutationInput.targetLocale ?? input.targetLocale,
            externalStringId: mutationInput.externalStringId,
            text: mutationInput.text,
            approve: mutationInput.approve,
          });
          return { translation: saved.translation, isLive: false };
        },
        async () => {
          const baseText = shownText;
          const response = await apiClient.api.orgs[":organizationSlug"].projects[
            ":projectId"
          ].files.detail.cat.translations.$post({
            param: {
              organizationSlug: input.organizationSlug,
              projectId: input.projectId,
            },
            json: {
              sourcePath,
              targetLocale: mutationInput.targetLocale ?? input.targetLocale,
              externalStringId: mutationInput.externalStringId,
              externalResourceId,
              text: mutationInput.text,
              approve: mutationInput.approve,
              ...(baseText !== undefined ? { baseText } : {}),
            },
          });

          if (response.status !== 200) {
            const refusal = await readApiResponseError(response, fallback);
            if (refusal.code === "stale_base") throw await refuseStaleSave();
            throw new Error(refusal.message);
          }

          const body = await response.json();
          return { translation: body.translation, isLive: false };
        },
        fallback,
      );
    },
    // A save that writes every occurrence of a grouped row settles the row's summary: show that
    // at once, so Approve is not held back by a divergence the save just resolved.
    onMutate: (variables): RowMutationContext => {
      input.failures.clearString(variables.externalStringId);
      const mutation = groupSettleMutation(variables, {
        text: variables.text,
        isApproved: Boolean(variables.approve),
      });
      return mutation ? beginRowMutation(mutation) : undefined;
    },
    onError: (_error, _variables, context) => {
      context?.handle.reject();
    },
    onSuccess: async ({ translation, isLive }, variables, context) => {
      // The server decides whether the save approved: show what it says.
      const settled = groupSettleMutation(variables, {
        text: variables.text,
        isApproved: translation.isApproved,
      });
      if (context) {
        context.handle.confirm(settled ?? undefined);
      }
      input.onTranslationSaved?.(
        variables.externalStringId,
        variables.text,
        translation.isApproved,
      );
      const segment = input.contentEditorFile?.segments.find(
        (entry) => entry.externalStringId === variables.externalStringId,
      );
      const groupSave = resolveGroupSave(input.groupScope, segment, variables.variant);
      // The save is in the cache already, and `settleLiveEdit` does the rest once it is confirmed.
      if (isLive && !groupSave) return;
      refreshRevisions();
      // The new revision and its save check belong in the QA history; a group save writes
      // several strings, so it refreshes every history in the project.
      void queryClient
        .invalidateQueries({
          queryKey: groupSave
            ? qaHistoryQueryKeyRoot(input.organizationSlug, input.projectId)
            : qaHistoryQueryKey(
                input.organizationSlug,
                input.projectId,
                variables.externalStringId,
                variables.targetLocale ?? input.targetLocale,
              ),
        })
        .catch(() => undefined);
      if (groupSave) {
        queueSync.noteRowsChanged([variables.externalStringId]);
        // Other occurrences may be open in any layout; refresh every cached target and variant list.
        // A variant save writes only some occurrences, so only the server knows the row's summary
        // now: wait for its page, because `divergentLocales` gates single-target saves and a stale
        // row would block Approve right after the copies were made to agree.
        await Promise.all([
          variables.variant
            ? queueSync.refreshRows([variables.externalStringId]).catch(() => undefined)
            : undefined,
          invalidateContentEditorTargets(queryClient, input),
          queryClient.invalidateQueries({
            queryKey: catGroupVariantsQueryKeyRoot(input.organizationSlug, input.projectId),
          }),
        ]);
        return;
      }
      const { sourcePath, externalResourceId, resourceType } = saveFileIdentity(variables);

      const segmentTargetInput = {
        organizationSlug: input.organizationSlug,
        projectId: input.projectId,
        sourcePath,
        externalResourceId,
        resourceType,
        targetLocale: variables.targetLocale ?? input.targetLocale,
        externalStringId: variables.externalStringId,
      };

      // Reconcile the saved target before releasing the mutation, but never wait for
      // unrelated reads. The row's text and status come from that target; the queue only
      // records that the row changed, which a filtered list needs to page correctly.
      await syncSegmentTargetAfterSave(segmentTargetInput, translation);
      queueSync.noteRowsChanged([variables.externalStringId]);
      // A cached list nothing shows can't take the row in or out: one the save makes it match,
      // such as Approved after an approval, would miss it for 30 seconds. Drop them, as a grouped
      // save's confirm does, so going back to one reads it again.
      queueSync.dropInactiveLists();
    },
  });

  /** Sends a comment edit through Harmonia, or over REST when that cannot take it. */
  const sendCommentEdit = async <T>(
    variables: { externalStringId: string; targetLocale?: string },
    live: (cell: {
      sourcePath: string;
      targetLocale: string;
      externalStringId: string;
    }) => Promise<boolean> | undefined,
    rest: () => Promise<T>,
  ): Promise<T | undefined> => {
    if (!liveSync) return rest();
    const cell = {
      sourcePath: resolveCatMutationFileIdentity(input, variables.externalStringId, intl)
        .sourcePath,
      targetLocale: variables.targetLocale ?? input.targetLocale,
      externalStringId: variables.externalStringId,
    };
    const route = prefersGoSvcCat(input) ? liveSync.editRoute(cell) : "rest";
    if (route === "live" && (await live(cell))) return undefined;
    try {
      return await rest();
    } catch (error) {
      const cause = error instanceof Error && error.cause ? error.cause : error;
      if (route === "rest" || !isUnreachable(cause) || !(await live(cell))) throw error;
      return undefined;
    }
  };

  const commentMutation = useMutation({
    ...editOptions,
    mutationFn: async (mutationInput: {
      externalStringId: string;
      text: string;
      type?: "comment" | "issue";
      issueType?: ContentEditorIssueType;
      parentCommentId?: string;
      mentionedUserIds?: string[];
      /** The language the comment belongs to; the file's language when unset. */
      targetLocale?: string;
    }) => {
      const { sourcePath, externalResourceId } = resolveCatMutationFileIdentity(
        input,
        mutationInput.externalStringId,
        intl,
      );
      const fallback = intl.formatMessage(useContentEditorMutationsMessages.failedToPostComment);

      return runNativeCat(
        prefersGoSvcCat(input),
        async () => {
          const body = await input.goSvcClient!.cat.saveComment(
            input.organizationSlug,
            input.projectId,
            {
              sourcePath,
              targetLocale: mutationInput.targetLocale ?? input.targetLocale,
              externalStringId: mutationInput.externalStringId,
              text: mutationInput.text,
              type: mutationInput.type,
              issueType: mutationInput.issueType,
              ...(mutationInput.parentCommentId
                ? { parentCommentId: mutationInput.parentCommentId }
                : {}),
              ...(mutationInput.mentionedUserIds?.length
                ? { mentionedUserIds: mutationInput.mentionedUserIds }
                : {}),
            },
            catOptions,
          );
          await captureNativeCatCommentProductUsageViaApp({
            organizationSlug: input.organizationSlug,
            projectId: input.projectId,
            sourcePath,
            targetLocale: mutationInput.targetLocale ?? input.targetLocale,
            externalStringId: mutationInput.externalStringId,
            text: mutationInput.text,
            type: mutationInput.type,
          });
          return body.comment;
        },
        async () => {
          const response = await apiClient.api.orgs[":organizationSlug"].projects[
            ":projectId"
          ].files.detail.cat.comments.$post({
            param: {
              organizationSlug: input.organizationSlug,
              projectId: input.projectId,
            },
            json: {
              sourcePath,
              targetLocale: mutationInput.targetLocale ?? input.targetLocale,
              externalStringId: mutationInput.externalStringId,
              externalResourceId,
              text: mutationInput.text,
              type: mutationInput.type,
              issueType: mutationInput.issueType,
            },
          });

          if (response.status !== 200) {
            throw new Error(await readApiError(response, fallback));
          }

          const body = await response.json();
          return body.comment;
        },
        fallback,
      );
    },
    onSuccess: async (comment, variables) => {
      const { sourcePath, externalResourceId, resourceType } = resolveCatMutationFileIdentity(
        input,
        variables.externalStringId,
        intl,
      );

      const commentKey = projectFileCatSegmentCommentsQueryKey({
        organizationSlug: input.organizationSlug,
        projectId: input.projectId,
        sourcePath,
        externalResourceId,
        resourceType,
        targetLocale: variables.targetLocale ?? input.targetLocale,
        externalStringId: variables.externalStringId,
      });
      await queryClient.cancelQueries({ queryKey: commentKey });
      // Do not fabricate a complete collection when the comments have not loaded.
      queryClient.setQueryData<Array<typeof comment>>(commentKey, (previous) =>
        previous
          ? previous.some((entry) => entry.externalCommentId === comment.externalCommentId)
            ? previous.map((entry) =>
                entry.externalCommentId === comment.externalCommentId ? comment : entry,
              )
            : [...previous, comment]
          : previous,
      );
      // A comment changes no queue row, but issue and comment filters depend on it.
      queueSync.noteRowsChanged([variables.externalStringId]);
      void Promise.allSettled([
        invalidateSegmentTarget({
          organizationSlug: input.organizationSlug,
          projectId: input.projectId,
          sourcePath,
          externalResourceId,
          resourceType,
          targetLocale: variables.targetLocale ?? input.targetLocale,
          externalStringId: variables.externalStringId,
        }),
        invalidateSegmentComments({
          organizationSlug: input.organizationSlug,
          projectId: input.projectId,
          sourcePath,
          externalResourceId,
          resourceType,
          targetLocale: variables.targetLocale ?? input.targetLocale,
          externalStringId: variables.externalStringId,
        }),
      ]);
    },
  });

  /**
   * Stores a picture for a comment on the string, with the file and language the comment will be
   * in. Fails with the codes that the markdown editor explains.
   */
  const uploadCommentImage = async (
    image: File,
    target: { externalStringId: string; targetLocale?: string },
  ) => {
    const { sourcePath } = resolveCatMutationFileIdentity(input, target.externalStringId, intl);
    if (!input.goSvcClient) {
      throw new Error("image_upload_failed");
    }
    try {
      return await input.goSvcClient.cat.uploadCommentImage(
        input.organizationSlug,
        input.projectId,
        image,
        { sourcePath, targetLocale: target.targetLocale ?? input.targetLocale },
        catOptions,
      );
    } catch (error) {
      if (error instanceof GoSvcClientError && error.code === "file_upload_too_large") {
        throw new Error("image_too_large", { cause: error });
      }
      if (error instanceof GoSvcClientError && error.code === "unsupported_image_type") {
        throw new Error("unsupported_image_type", { cause: error });
      }
      throw error;
    }
  };

  /** Following is per person, so it is not in the comments that everyone on the file shares. */
  const listFollowedThreads = async (externalStringId: string, targetLocale?: string) => {
    if (!input.goSvcClient) {
      return [];
    }
    const { sourcePath } = resolveCatMutationFileIdentity(input, externalStringId, intl);
    return input.goSvcClient.cat.followedThreads(
      input.organizationSlug,
      input.projectId,
      externalStringId,
      { sourcePath, targetLocale: targetLocale ?? input.targetLocale },
      catOptions,
    );
  };

  const setThreadFollowed = async (target: {
    externalStringId: string;
    externalCommentId: string;
    following: boolean;
    targetLocale?: string;
  }) => {
    if (!input.goSvcClient) {
      throw new Error("thread_follow_failed");
    }
    const { sourcePath } = resolveCatMutationFileIdentity(input, target.externalStringId, intl);
    await input.goSvcClient.cat.setThreadFollowed(
      input.organizationSlug,
      input.projectId,
      target.externalCommentId,
      target.following,
      { sourcePath, targetLocale: target.targetLocale ?? input.targetLocale },
      catOptions,
    );
  };

  type CommentTarget = {
    externalStringId: string;
    externalCommentId: string;
    /** The language of the comment's thread; the file's language when unset. */
    targetLocale?: string;
  };

  /** Shows a comment that go-svc changed, then reads the string's comments again. */
  const applyCommentChange = async (
    target: CommentTarget,
    change: (comments: ProjectFileContentEditorComment[]) => ProjectFileContentEditorComment[],
  ) => {
    const segment = {
      organizationSlug: input.organizationSlug,
      projectId: input.projectId,
      ...resolveCatMutationFileIdentity(input, target.externalStringId, intl),
      targetLocale: target.targetLocale ?? input.targetLocale,
      externalStringId: target.externalStringId,
    };
    const queryKey = projectFileCatSegmentCommentsQueryKey(segment);
    await queryClient.cancelQueries({ queryKey });
    queryClient.setQueryData<ProjectFileContentEditorComment[]>(
      queryKey,
      (previous) => previous && change(previous),
    );
    // A comment changes no queue row, but comment filters depend on it.
    queueSync.noteRowsChanged([target.externalStringId]);
    void invalidateSegmentComments(segment);
  };

  /** Gives a person's own comment new words. Only go-svc can, so it does not work offline. */
  const editComment = async (
    target: CommentTarget & { text: string; mentionedUserIds: string[] },
  ) => {
    if (!input.goSvcClient) {
      throw new Error("comment_edit_failed");
    }
    const { sourcePath } = resolveCatMutationFileIdentity(input, target.externalStringId, intl);
    const comment = await input.goSvcClient.cat.editComment(
      input.organizationSlug,
      input.projectId,
      target.externalCommentId,
      { text: target.text, mentionedUserIds: target.mentionedUserIds },
      { sourcePath, targetLocale: target.targetLocale ?? input.targetLocale },
      catOptions,
    );
    await applyCommentChange(target, (comments) =>
      comments.map((entry) =>
        entry.externalCommentId === comment.externalCommentId ? comment : entry,
      ),
    );
  };

  /** Deletes a comment for good. The replies to a thread's first comment go with it. */
  const deleteComment = async (target: CommentTarget & { onDeleted: () => void }) => {
    if (!input.goSvcClient) {
      throw new Error("comment_delete_failed");
    }
    const { sourcePath } = resolveCatMutationFileIdentity(input, target.externalStringId, intl);
    await input.goSvcClient.cat.deleteComment(
      input.organizationSlug,
      input.projectId,
      target.externalCommentId,
      { sourcePath, targetLocale: target.targetLocale ?? input.targetLocale },
      catOptions,
    );
    target.onDeleted();
    await applyCommentChange(target, (comments) =>
      comments.filter(
        (entry) =>
          entry.externalCommentId !== target.externalCommentId &&
          entry.parentCommentId !== target.externalCommentId,
      ),
    );
  };

  const resolveCommentMutation = useMutation({
    ...editOptions,
    mutationFn: async (mutationInput: {
      externalStringId: string;
      externalCommentId: string;
      /** Reopen a resolved string comment thread instead (native projects only). */
      reopen?: boolean;
      /** The language of the comment's thread; the file's language when unset. */
      targetLocale?: string;
    }) => {
      const { sourcePath, externalResourceId } = resolveCatMutationFileIdentity(
        input,
        mutationInput.externalStringId,
        intl,
      );
      const fallback = intl.formatMessage(useContentEditorMutationsMessages.failedToResolveIssue);

      return runNativeCat(
        prefersGoSvcCat(input),
        async () => {
          const body = mutationInput.reopen
            ? await input.goSvcClient!.cat.reopenComment(
                input.organizationSlug,
                input.projectId,
                mutationInput.externalCommentId,
                catOptions,
              )
            : await input.goSvcClient!.cat.resolveComment(
                input.organizationSlug,
                input.projectId,
                mutationInput.externalCommentId,
                { sourcePath, externalResourceId },
                catOptions,
              );
          return body.comment;
        },
        async () => {
          const response = await apiClient.api.orgs[":organizationSlug"].projects[
            ":projectId"
          ].files.detail.cat.comments[":commentId"].resolve.$patch({
            param: {
              organizationSlug: input.organizationSlug,
              projectId: input.projectId,
              commentId: mutationInput.externalCommentId,
            },
            json: {
              sourcePath,
              externalResourceId,
            },
          });

          if (response.status !== 200) {
            throw new Error(await readApiError(response, fallback));
          }

          const body = await response.json();
          return body.comment;
        },
        fallback,
      );
    },
    onSuccess: async (comment, variables) => {
      const { sourcePath, externalResourceId, resourceType } = resolveCatMutationFileIdentity(
        input,
        variables.externalStringId,
        intl,
      );

      const commentKey = projectFileCatSegmentCommentsQueryKey({
        organizationSlug: input.organizationSlug,
        projectId: input.projectId,
        sourcePath,
        externalResourceId,
        resourceType,
        targetLocale: variables.targetLocale ?? input.targetLocale,
        externalStringId: variables.externalStringId,
      });
      await queryClient.cancelQueries({ queryKey: commentKey });
      // Do not fabricate a complete collection when the comments have not loaded.
      queryClient.setQueryData<Array<typeof comment>>(commentKey, (previous) =>
        previous
          ? previous.some((entry) => entry.externalCommentId === comment.externalCommentId)
            ? previous.map((entry) =>
                entry.externalCommentId === comment.externalCommentId ? comment : entry,
              )
            : [...previous, comment]
          : previous,
      );
      // A comment changes no queue row, but issue and comment filters depend on it.
      queueSync.noteRowsChanged([variables.externalStringId]);
      void Promise.allSettled([
        invalidateSegmentTarget({
          organizationSlug: input.organizationSlug,
          projectId: input.projectId,
          sourcePath,
          externalResourceId,
          resourceType,
          targetLocale: variables.targetLocale ?? input.targetLocale,
          externalStringId: variables.externalStringId,
        }),
        invalidateSegmentComments({
          organizationSlug: input.organizationSlug,
          projectId: input.projectId,
          sourcePath,
          externalResourceId,
          resourceType,
          targetLocale: variables.targetLocale ?? input.targetLocale,
          externalStringId: variables.externalStringId,
        }),
      ]);
    },
  });

  const { mutateAsync: save } = saveMutation;
  const saveTranslation = useCallback(
    async (variables: Parameters<typeof save>[0]) => (await save(variables)).translation,
    [save],
  );

  const postComment = (variables: Parameters<typeof commentMutation.mutateAsync>[0]) =>
    sendCommentEdit(
      variables,
      (cell) =>
        // An issue is more than a comment, and only REST can raise one.
        variables.type === "issue" || variables.issueType
          ? undefined
          : liveSync?.addComment(cell, {
              text: variables.text,
              parentId: variables.parentCommentId,
              mentionedUserIds: variables.mentionedUserIds,
            }),
      () => commentMutation.mutateAsync(variables),
    );

  const resolveComment = (variables: Parameters<typeof resolveCommentMutation.mutateAsync>[0]) =>
    sendCommentEdit(
      variables,
      (cell) => liveSync?.resolveComment(cell, variables.externalCommentId, !variables.reopen),
      () => resolveCommentMutation.mutateAsync(variables),
    );

  async function invalidateAfterImageChange(
    externalStringId: string,
    targetLocale = input.targetLocale,
  ) {
    const { sourcePath, externalResourceId, resourceType } = resolveCatMutationFileIdentity(
      input,
      externalStringId,
      intl,
    );

    // The server makes the row's image fields: read only the page that holds it.
    await Promise.all([
      queueSync.refreshRows([externalStringId]),
      invalidateSegmentTarget({
        organizationSlug: input.organizationSlug,
        projectId: input.projectId,
        sourcePath,
        externalResourceId,
        resourceType,
        targetLocale,
        externalStringId,
      }),
    ]);
  }

  const regenerateImageMutation = useMutation({
    mutationFn: async (mutationInput: {
      externalStringId: string;
      instructions?: string;
      force?: boolean;
      /** Defaults to the workspace locale; the multilingual gallery generates per locale. */
      targetLocale?: string;
      signal?: AbortSignal;
    }) => {
      const { sourcePath } = resolveCatMutationFileIdentity(
        input,
        mutationInput.externalStringId,
        intl,
      );
      const response = await apiClient.api.orgs[":organizationSlug"].projects[
        ":projectId"
      ].files.detail.cat.images.regenerate.$post(
        {
          param: {
            organizationSlug: input.organizationSlug,
            projectId: input.projectId,
          },
          query: catOptions.query ?? {},
          json: {
            sourcePath,
            targetLocale: mutationInput.targetLocale ?? input.targetLocale,
            externalStringId: mutationInput.externalStringId,
            instructions: mutationInput.instructions,
            force: mutationInput.force,
          },
        },
        { init: { signal: mutationInput.signal } },
      );

      if (response.status !== 200) {
        throw await readApiResponseError(
          response,
          intl.formatMessage(useContentEditorMutationsMessages.failedToRegenerateImage),
        );
      }

      return response.json();
    },
    onSuccess: async (_data, variables) => {
      await invalidateAfterImageChange(variables.externalStringId, variables.targetLocale);
    },
  });

  const editImageMutation = useMutation({
    mutationFn: async (mutationInput: {
      externalStringId: string;
      targetLocale: string;
      request: ImageEditRequest;
      image: Blob;
      mask: Blob | null;
      references?: Blob[];
      force?: boolean;
      /** The image the person drew on. See `storedFileIdFromAssetSrc`. */
      baseFileId?: string;
      signal?: AbortSignal;
    }) => {
      const { sourcePath } = resolveCatMutationFileIdentity(
        input,
        mutationInput.externalStringId,
        intl,
      );
      const { request } = mutationInput;
      const response = await apiClient.api.orgs[":organizationSlug"].projects[
        ":projectId"
      ].files.detail.cat.images.edit.$post(
        {
          param: {
            organizationSlug: input.organizationSlug,
            projectId: input.projectId,
          },
          query: catOptions.query ?? {},
          form: {
            sourcePath,
            targetLocale: mutationInput.targetLocale,
            externalStringId: mutationInput.externalStringId,
            kind: request.kind,
            image: new File([mutationInput.image], "image.png", { type: "image/png" }),
            ...(mutationInput.mask
              ? { mask: new File([mutationInput.mask], "mask.png", { type: "image/png" }) }
              : {}),
            ...(request.instruction ? { instruction: request.instruction } : {}),
            ...(request.notes ? { notes: request.notes } : {}),
            ...(request.noteReferences
              ? { noteReferences: request.noteReferences.map(String) }
              : {}),
            ...(mutationInput.references?.length
              ? {
                  references: mutationInput.references.map(
                    (reference, index) =>
                      new File([reference], `reference-${index + 1}.webp`, {
                        type: reference.type || "image/webp",
                      }),
                  ),
                }
              : {}),
            ...(mutationInput.force ? { force: "true" } : {}),
            ...(mutationInput.baseFileId !== undefined
              ? { baseFileId: mutationInput.baseFileId }
              : {}),
          },
        } as never,
        { init: { signal: mutationInput.signal } },
      );

      if (response.status === 409) {
        const theirsSrc = await readStaleFileSrc(response);
        if (theirsSrc !== undefined) {
          try {
            await invalidateAfterImageChange(
              mutationInput.externalStringId,
              mutationInput.targetLocale,
            );
          } catch {
            // The refusal below matters more than a failed refresh.
          }
          throw new ContentEditorStaleFileError(
            intl.formatMessage(contentEditorStaleFileNoticeMessages.imageEditRefused),
            { theirsSrc },
          );
        }
      }
      if (response.status !== 200) {
        throw await readApiResponseError(
          response,
          intl.formatMessage(useContentEditorMutationsMessages.failedToEditImage),
        );
      }

      return response.json();
    },
    onSuccess: async (_data, variables) => {
      await invalidateAfterImageChange(variables.externalStringId, variables.targetLocale);
    },
  });

  const uploadImageMutation = useMutation({
    mutationFn: async (mutationInput: {
      externalStringId: string;
      file: File;
      force?: boolean;
      /** The file the person started from. See `storedFileIdFromAssetSrc`. */
      baseFileId?: string;
      onSent?: SentBytes;
    }) => {
      const { sourcePath, externalResourceId } = resolveCatMutationFileIdentity(
        input,
        mutationInput.externalStringId,
        intl,
      );
      const response = await apiClient.api.orgs[":organizationSlug"].projects[
        ":projectId"
      ].files.detail.cat.images.upload.$post(
        {
          param: {
            organizationSlug: input.organizationSlug,
            projectId: input.projectId,
          },
          query: catOptions.query ?? {},
          form: {
            sourcePath,
            targetLocale: input.targetLocale,
            externalStringId: mutationInput.externalStringId,
            file: mutationInput.file,
            ...(mutationInput.force ? { force: "true" } : {}),
            ...(mutationInput.baseFileId !== undefined
              ? { baseFileId: mutationInput.baseFileId }
              : {}),
            ...(externalResourceId ? { externalResourceId } : {}),
          },
        } as never,
        mutationInput.onSent && { fetch: fetchReportingSent(mutationInput.onSent) },
      );

      if (response.status === 409) {
        const theirsSrc = await readStaleFileSrc(response);
        if (theirsSrc !== undefined) {
          try {
            await invalidateAfterImageChange(mutationInput.externalStringId);
          } catch {
            // The refusal below matters more than a failed refresh.
          }
          throw new ContentEditorStaleFileError(
            intl.formatMessage(contentEditorStaleFileNoticeMessages.uploadRefused),
            { theirsSrc },
          );
        }
      }
      if (response.status !== 200) {
        throw new Error(
          await readApiError(
            response,
            intl.formatMessage(useContentEditorMutationsMessages.failedToUploadImage),
          ),
        );
      }

      return (await response.json()) as {
        imageVariant?: { targetAssetUrl?: string | null };
      };
    },
    onSuccess: async (_data, variables) => {
      await invalidateAfterImageChange(variables.externalStringId);
    },
  });

  const treatAsImageMutation = useMutation({
    mutationFn: async (mutationInput: { externalStringId: string; treatAsImage: boolean }) => {
      const { sourcePath, externalResourceId } = resolveCatMutationFileIdentity(
        input,
        mutationInput.externalStringId,
        intl,
      );
      const fallback = intl.formatMessage(
        useContentEditorMutationsMessages.failedToUpdateImageMode,
      );

      return runNativeCat(
        prefersGoSvcCat(input),
        () =>
          input.goSvcClient!.cat.treatAsImage(
            input.organizationSlug,
            input.projectId,
            mutationInput.externalStringId,
            {
              sourcePath,
              targetLocale: input.targetLocale,
              externalStringId: mutationInput.externalStringId,
              externalResourceId,
              treatAsImage: mutationInput.treatAsImage,
            },
            catOptions,
          ),
        async () => {
          const response = await apiClient.api.orgs[":organizationSlug"].projects[
            ":projectId"
          ].files.detail.cat.segments[":externalStringId"]["treat-as-image"].$post({
            param: {
              organizationSlug: input.organizationSlug,
              projectId: input.projectId,
              externalStringId: mutationInput.externalStringId,
            },
            json: {
              sourcePath,
              targetLocale: input.targetLocale,
              externalStringId: mutationInput.externalStringId,
              externalResourceId,
              treatAsImage: mutationInput.treatAsImage,
            },
          });

          if (response.status !== 200) {
            throw new Error(await readApiError(response, fallback));
          }

          return response.json();
        },
        fallback,
      );
    },
    onSuccess: async (_data, variables) => {
      await invalidateAfterImageChange(variables.externalStringId);
    },
  });

  const treatAsVideoMutation = useMutation({
    mutationFn: async (mutationInput: { externalStringId: string; treatAsVideo: boolean }) => {
      const { sourcePath } = resolveCatMutationFileIdentity(
        input,
        mutationInput.externalStringId,
        intl,
      );
      const fallback = intl.formatMessage(
        useContentEditorMutationsMessages.failedToUpdateVideoMode,
      );

      return runNativeCat(
        prefersGoSvcCat(input),
        () =>
          input.goSvcClient!.cat.treatAsVideo(
            input.organizationSlug,
            input.projectId,
            mutationInput.externalStringId,
            {
              sourcePath,
              targetLocale: input.targetLocale,
              externalStringId: mutationInput.externalStringId,
              treatAsVideo: mutationInput.treatAsVideo,
            },
            catOptions,
          ),
        async () => {
          const response = await apiClient.api.orgs[":organizationSlug"].projects[
            ":projectId"
          ].files.detail.cat.segments[":externalStringId"]["treat-as-video"].$post({
            param: {
              organizationSlug: input.organizationSlug,
              projectId: input.projectId,
              externalStringId: mutationInput.externalStringId,
            },
            json: {
              sourcePath,
              targetLocale: input.targetLocale,
              externalStringId: mutationInput.externalStringId,
              treatAsVideo: mutationInput.treatAsVideo,
            },
          });

          if (response.status !== 200) {
            throw new Error(await readApiError(response, fallback));
          }

          return response.json();
        },
        fallback,
      );
    },
    onSuccess: async (_data, variables) => {
      await invalidateAfterImageChange(variables.externalStringId);
    },
  });

  const hiddenStringsMutation = useMutation({
    mutationFn: async (mutationInput: {
      externalStringIds: string[];
      isHidden: boolean;
      onProgress?: ContentEditorBulkProgressListener;
    }) => {
      const uniqueIds = [...new Set(mutationInput.externalStringIds)];
      const chunks = chunkItems(uniqueIds, maxNativeContentEditorHiddenStringBatch);
      let updatedCount = 0;
      const fallback = intl.formatMessage(
        useContentEditorMutationsMessages.failedToUpdateHiddenStrings,
      );

      const recordBatch = batchProgress(chunks, mutationInput.onProgress);
      for (const externalStringIds of chunks) {
        const body = {
          sourcePath: input.sourcePath,
          externalStringIds,
          isHidden: mutationInput.isHidden,
        };
        const saved = await runNativeCat(
          prefersGoSvcCat(input),
          () =>
            input.goSvcClient!.cat.setHidden(
              input.organizationSlug,
              input.projectId,
              body,
              catOptions,
            ),
          async () => {
            const response = await apiClient.api.orgs[":organizationSlug"].projects[
              ":projectId"
            ].files.detail.cat.strings.hidden.$post({
              param: {
                organizationSlug: input.organizationSlug,
                projectId: input.projectId,
              },
              json: body,
            });

            if (response.status !== 200) {
              throw new Error(await readApiError(response, fallback));
            }

            return response.json();
          },
          fallback,
        );
        updatedCount += saved.updatedCount;
        recordBatch(externalStringIds);
      }

      return { updatedCount, isHidden: mutationInput.isHidden };
    },
    onMutate: (variables): RowMutationContext =>
      beginRowMutation({
        kind: "set_hidden",
        segmentIds: [...new Set(variables.externalStringIds)],
        isHidden: variables.isHidden,
      }),
    onError: (_error, variables, context) => {
      settleFailedBatch(context, variables.externalStringIds);
    },
    onSuccess: async (_result, _variables, context) => {
      context?.handle.confirm();
      await invalidateContentEditorFileMetadata(
        queryClient,
        input.organizationSlug,
        input.projectId,
      );
    },
  });

  const lockedStringsMutation = useMutation({
    mutationFn: async (mutationInput: {
      externalStringIds: string[];
      isLocked: boolean;
      onProgress?: ContentEditorBulkProgressListener;
    }) => {
      const uniqueIds = [...new Set(mutationInput.externalStringIds)];
      const chunks = chunkItems(uniqueIds, maxCatLockedStringBatch);
      let updatedCount = 0;
      const fallback = intl.formatMessage(
        useContentEditorMutationsMessages.failedToUpdateLockedStrings,
      );

      const recordBatch = batchProgress(chunks, mutationInput.onProgress);
      for (const externalStringIds of chunks) {
        const body = {
          sourcePath: input.sourcePath,
          targetLocale: input.targetLocale,
          externalStringIds,
          isLocked: mutationInput.isLocked,
        };
        const saved = await runNativeCat(
          prefersGoSvcCat(input),
          () =>
            input.goSvcClient!.cat.setLocked(
              input.organizationSlug,
              input.projectId,
              body,
              catOptions,
            ),
          async () => {
            const response = await apiClient.api.orgs[":organizationSlug"].projects[
              ":projectId"
            ].files.detail.cat.strings.locked.$post({
              param: {
                organizationSlug: input.organizationSlug,
                projectId: input.projectId,
              },
              json: body,
            });

            if (response.status !== 200) {
              throw new Error(await readApiError(response, fallback));
            }

            return response.json();
          },
          fallback,
        );
        updatedCount += saved.contentEditorSegmentLock.updatedCount;
        recordBatch(externalStringIds);
      }

      return { updatedCount, isLocked: mutationInput.isLocked };
    },
    onMutate: (variables): RowMutationContext =>
      beginRowMutation({
        kind: "set_locked",
        segmentIds: [...new Set(variables.externalStringIds)],
        isLocked: variables.isLocked,
      }),
    onError: (_error, variables, context) => {
      settleFailedBatch(context, variables.externalStringIds);
    },
    onSuccess: (_result, _variables, context) => {
      context?.handle.confirm();
    },
  });

  // Approving source text goes to go-svc, for native projects only. A merged row stands for
  // several strings, so it is sent on its own and covers all of its copies.
  const approveSourceMutation = useMutation({
    mutationFn: async (mutationInput: {
      externalStringIds: string[];
      onProgress?: ContentEditorBulkProgressListener;
    }) => {
      const fallback = intl.formatMessage(contentEditorSourceReviewMessages.failed);
      const cat = input.goSvcClient?.cat;
      if (!cat) {
        throw new Error(fallback);
      }
      const rows = new Map(
        input.contentEditorFile?.segments.map((segment) => [segment.externalStringId, segment]),
      );
      // An approval is of the text on screen, so a string that is not there cannot be approved.
      const read = [...new Set(mutationInput.externalStringIds)].flatMap((id) => {
        const row = rows.get(id);
        return row
          ? [
              {
                id,
                sourceText: row.sourceText,
                group: resolveGroupSave(input.groupScope, row, undefined),
              },
            ]
          : [];
      });
      const chunks = [
        ...chunkBySourceText(read.filter((row) => !row.group)),
        ...read.filter((row) => row.group).map((row) => [row]),
      ];
      const recordBatch = batchProgress(
        chunks.map((chunk) => chunk.map((row) => row.id)),
        mutationInput.onProgress,
      );
      const approvals: SourceApproval[] = [];
      const changedIds: string[] = [];
      for (const chunk of chunks) {
        const externalStringIds = chunk.map((row) => row.id);
        const group = chunk[0]!.group;
        try {
          const saved = await cat.setSourceApproved(
            input.organizationSlug,
            input.projectId,
            {
              sourcePath: input.sourcePath,
              externalStringIds,
              sourceTexts: chunk.map((row) => row.sourceText),
              isApproved: true,
              ...(group ? { group } : {}),
            },
            catOptions,
          );
          if (saved.approvedAt) {
            approvals.push({ externalStringIds: saved.updatedIds, approvedAt: saved.approvedAt });
          }
          changedIds.push(...saved.changedIds);
        } catch (error) {
          throw new Error(goSvcErrorMessage(error, fallback), { cause: error });
        }
        recordBatch(externalStringIds);
      }
      return { approvals, changedIds };
    },
    onMutate: (variables): RowMutationContext =>
      beginRowMutation({
        kind: "set_source_review",
        segmentIds: [...new Set(variables.externalStringIds)],
        isPending: false,
      }),
    onError: (_error, variables, context) => {
      settleFailedBatch(context, variables.externalStringIds);
    },
    onSuccess: ({ changedIds }, variables, context) => {
      if (changedIds.length > 0) {
        // Some rows show a text that is no longer there: read them again, still waiting.
        settleFailedBatch(context, variables.externalStringIds);
      } else {
        context?.handle.confirm();
      }
      refreshSourceReviewCount();
    },
  });

  const undoSourceApprovalMutation = useMutation({
    mutationFn: async (mutationInput: { rowIds: string[]; approvals: SourceApproval[] }) => {
      const fallback = intl.formatMessage(contentEditorSourceReviewMessages.failed);
      const cat = input.goSvcClient?.cat;
      if (!cat) {
        throw new Error(fallback);
      }
      for (const approval of mutationInput.approvals) {
        for (const externalStringIds of chunkItems(
          approval.externalStringIds,
          maxNativeContentEditorHiddenStringBatch,
        )) {
          try {
            await cat.setSourceApproved(
              input.organizationSlug,
              input.projectId,
              {
                sourcePath: input.sourcePath,
                externalStringIds,
                isApproved: false,
                approvedAt: approval.approvedAt,
              },
              catOptions,
            );
          } catch (error) {
            throw new Error(goSvcErrorMessage(error, fallback), { cause: error });
          }
        }
      }
    },
    // Someone else may have approved a string since, so the server says which wait again.
    onSettled: async (_result, _error, { rowIds }) => {
      refreshSourceReviewCount();
      await queueSync.refreshRows(rowIds).catch(() => undefined);
    },
  });

  const maxLengthMutation = useMutation({
    mutationFn: async (mutationInput: { externalStringId: string; maxLength: number | null }) => {
      const { sourcePath } = resolveCatMutationFileIdentity(
        input,
        mutationInput.externalStringId,
        intl,
      );
      const fallback = intl.formatMessage(
        useContentEditorMutationsMessages.failedToUpdateMaxLength,
      );

      return runNativeCat(
        prefersGoSvcCat(input),
        () =>
          input.goSvcClient!.cat.setMaxLength(
            input.organizationSlug,
            input.projectId,
            mutationInput.externalStringId,
            {
              sourcePath,
              externalStringId: mutationInput.externalStringId,
              maxLength: mutationInput.maxLength,
            },
            catOptions,
          ),
        async () => {
          const response = await apiClient.api.orgs[":organizationSlug"].projects[
            ":projectId"
          ].files.detail.cat.segments[":externalStringId"]["max-length"].$post({
            param: {
              organizationSlug: input.organizationSlug,
              projectId: input.projectId,
              externalStringId: mutationInput.externalStringId,
            },
            json: {
              sourcePath,
              externalStringId: mutationInput.externalStringId,
              maxLength: mutationInput.maxLength,
            },
          });

          if (response.status !== 200) {
            throw new Error(await readApiError(response, fallback));
          }

          return response.json();
        },
        fallback,
      );
    },
    onMutate: (variables): RowMutationContext =>
      beginRowMutation({
        kind: "set_max_length",
        segmentIds: [variables.externalStringId],
        maxLength: variables.maxLength,
      }),
    onError: (_error, _variables, context) => {
      context?.handle.reject();
    },
    onSuccess: (_result, _variables, context) => {
      context?.handle.confirm();
    },
  });

  // Deleting comments goes to go-svc. A merged row is one string here: the Comments panel shows the
  // comments of that string only, so those of its other copies stay.
  const deleteCommentsMutation = useMutation({
    mutationFn: async (mutationInput: {
      externalStringIds: string[];
      onlyResolved: boolean;
      onProgress?: ContentEditorBulkProgressListener;
    }) => {
      const fallback = intl.formatMessage(useContentEditorMutationsMessages.failedToDeleteComments);
      const cat = input.goSvcClient?.cat;
      if (!cat) {
        throw new Error(fallback);
      }
      const chunks = chunkItems(
        [...new Set(mutationInput.externalStringIds)],
        maxNativeContentEditorHiddenStringBatch,
      );
      const recordBatch = batchProgress(chunks, mutationInput.onProgress);
      let deletedCount = 0;
      for (const externalStringIds of chunks) {
        try {
          const deleted = await cat.deleteComments(
            input.organizationSlug,
            input.projectId,
            {
              sourcePath: input.sourcePath,
              targetLocale: input.targetLocale,
              externalStringIds,
              onlyResolved: mutationInput.onlyResolved,
            },
            catOptions,
          );
          deletedCount += deleted.deletedCount;
        } catch (error) {
          throw new Error(goSvcErrorMessage(error, fallback), { cause: error });
        }
        recordBatch(externalStringIds);
      }
      return { deletedCount };
    },
    // Also after a failure, because the batches before it are deleted.
    onSettled: (_result, _error, variables) => {
      // Comments change no queue row, but the comment filters depend on them.
      queueSync.noteRowsChanged([...new Set(variables.externalStringIds)]);
      void invalidateCommentsOfStrings({
        organizationSlug: input.organizationSlug,
        projectId: input.projectId,
        targetLocale: input.targetLocale,
        externalStringIds: variables.externalStringIds,
      });
    },
  });

  // One limit on several strings goes to go-svc. A merged row stands for several strings, so it is
  // sent on its own and covers all of its copies.
  const maxLengthsMutation = useMutation({
    mutationFn: async (mutationInput: {
      externalStringIds: string[];
      maxLength: number | null;
      onProgress?: ContentEditorBulkProgressListener;
    }) => {
      const fallback = intl.formatMessage(
        useContentEditorMutationsMessages.failedToUpdateMaxLength,
      );
      const cat = input.goSvcClient?.cat;
      if (!cat) {
        throw new Error(fallback);
      }
      const rows = new Map(
        input.contentEditorFile?.segments.map((segment) => [segment.externalStringId, segment]),
      );
      const strings = [...new Set(mutationInput.externalStringIds)].map((id) => ({
        id,
        group: resolveGroupSave(input.groupScope, rows.get(id), undefined),
      }));
      const chunks = [
        ...chunkItems(
          strings.filter((string) => !string.group),
          maxNativeContentEditorHiddenStringBatch,
        ),
        ...strings.filter((string) => string.group).map((string) => [string]),
      ];
      const recordBatch = batchProgress(
        chunks.map((chunk) => chunk.map((string) => string.id)),
        mutationInput.onProgress,
      );
      for (const chunk of chunks) {
        const externalStringIds = chunk.map((string) => string.id);
        const group = chunk[0]!.group;
        try {
          await cat.setMaxLengths(
            input.organizationSlug,
            input.projectId,
            {
              sourcePath: input.sourcePath,
              externalStringIds,
              maxLength: mutationInput.maxLength,
              ...(group ? { group } : {}),
            },
            catOptions,
          );
        } catch (error) {
          throw new Error(goSvcErrorMessage(error, fallback), { cause: error });
        }
        recordBatch(externalStringIds);
      }
      return { mergedIds: strings.flatMap((string) => (string.group ? [string.id] : [])) };
    },
    onMutate: (variables): RowMutationContext =>
      beginRowMutation({
        kind: "set_max_length",
        segmentIds: [...new Set(variables.externalStringIds)],
        maxLength: variables.maxLength,
      }),
    onError: (_error, variables, context) => {
      settleFailedBatch(context, variables.externalStringIds);
    },
    onSuccess: ({ mergedIds }, _variables, context) => {
      context?.handle.confirm();
      // A merged row also holds the limit of its other copies, which only the server knows.
      if (mergedIds.length > 0) void queueSync.refreshRows(mergedIds).catch(() => undefined);
    },
  });

  // Tags and design links exist only on native strings, which go-svc serves.
  const tagsMutation = useMutation({
    mutationFn: async (mutationInput: {
      externalStringIds: string[];
      addTags: string[];
      removeTags: string[];
      onProgress?: ContentEditorBulkProgressListener;
    }) => {
      const fallback = intl.formatMessage(useContentEditorMutationsMessages.failedToUpdateTags);
      if (!input.goSvcClient) {
        throw new Error(fallback);
      }
      const chunks = chunkItems(
        [...new Set(mutationInput.externalStringIds)],
        maxNativeContentEditorHiddenStringBatch,
      );
      let updatedCount = 0;
      const recordBatch = batchProgress(chunks, mutationInput.onProgress);
      try {
        for (const externalStringIds of chunks) {
          const saved = await input.goSvcClient.cat.setTags(
            input.organizationSlug,
            input.projectId,
            {
              sourcePath: input.sourcePath,
              externalStringIds,
              addTags: mutationInput.addTags,
              removeTags: mutationInput.removeTags,
            },
            catOptions,
          );
          updatedCount += saved.updatedCount;
          recordBatch(externalStringIds);
        }
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, fallback), { cause: error });
      }
      return { updatedCount };
    },
    onMutate: (variables): RowMutationContext =>
      beginRowMutation({
        kind: "set_tags",
        segmentIds: [...new Set(variables.externalStringIds)],
        addTags: variables.addTags,
        removeTags: variables.removeTags,
      }),
    onError: (_error, variables, context) => {
      settleFailedBatch(context, variables.externalStringIds);
    },
    // A new tag must show in the tag suggestions and the advanced filter's list straight away.
    // Lists cached for other filters are dropped, not just patched: a list already loaded for a
    // tag filter would otherwise come back without the strings just tagged.
    onSuccess: async (_result, _variables, context) => {
      context?.handle.confirm();
      queueSync.dropInactiveLists();
      await queryClient.invalidateQueries({
        queryKey: ["content-editor-cat-labels", input.organizationSlug, input.projectId],
      });
    },
  });

  const designUrlMutation = useMutation({
    mutationFn: async (mutationInput: { externalStringId: string; designUrl: string | null }) => {
      const { sourcePath } = resolveCatMutationFileIdentity(
        input,
        mutationInput.externalStringId,
        intl,
      );
      const fallback = intl.formatMessage(
        useContentEditorMutationsMessages.failedToUpdateDesignUrl,
      );
      if (!input.goSvcClient) {
        throw new Error(fallback);
      }
      try {
        return await input.goSvcClient.cat.setDesignUrl(
          input.organizationSlug,
          input.projectId,
          mutationInput.externalStringId,
          {
            sourcePath,
            externalStringId: mutationInput.externalStringId,
            designUrl: mutationInput.designUrl,
          },
          catOptions,
        );
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, fallback), { cause: error });
      }
    },
    onMutate: (variables): RowMutationContext =>
      beginRowMutation({
        kind: "set_design_url",
        segmentIds: [variables.externalStringId],
        designUrl: variables.designUrl,
      }),
    onError: (_error, _variables, context) => {
      context?.handle.reject();
    },
    onSuccess: (_result, _variables, context) => {
      context?.handle.confirm();
    },
  });

  const contextMutation = useMutation({
    mutationFn: async (mutationInput: { externalStringId: string; context: string | null }) => {
      const { sourcePath } = resolveCatMutationFileIdentity(
        input,
        mutationInput.externalStringId,
        intl,
      );
      const fallback = intl.formatMessage(useContentEditorMutationsMessages.failedToUpdateContext);
      if (!input.goSvcClient) {
        throw new Error(fallback);
      }
      try {
        return await input.goSvcClient.cat.setKeyContext(
          input.organizationSlug,
          input.projectId,
          mutationInput.externalStringId,
          {
            sourcePath,
            externalStringId: mutationInput.externalStringId,
            context: mutationInput.context,
          },
          catOptions,
        );
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, fallback), { cause: error });
      }
    },
    onMutate: (variables): RowMutationContext =>
      beginRowMutation({
        kind: "set_context",
        segmentIds: [variables.externalStringId],
        context: variables.context,
      }),
    onError: (_error, _variables, context) => {
      context?.handle.reject();
    },
    onSuccess: (_result, _variables, context) => {
      context?.handle.confirm();
    },
  });

  // Source text is edited only where go-svc serves the editor: native projects.
  const sourceTextMutation = useMutation({
    mutationFn: async (mutationInput: {
      externalStringId: string;
      sourceText: string;
      keepApproved: boolean;
    }) => {
      const { sourcePath } = resolveCatMutationFileIdentity(
        input,
        mutationInput.externalStringId,
        intl,
      );
      const fallback = intl.formatMessage(
        useContentEditorMutationsMessages.failedToUpdateSourceText,
      );
      if (!input.goSvcClient) {
        throw new Error(fallback);
      }
      try {
        return await input.goSvcClient.cat.setSourceText(
          input.organizationSlug,
          input.projectId,
          mutationInput.externalStringId,
          {
            sourcePath,
            externalStringId: mutationInput.externalStringId,
            sourceText: mutationInput.sourceText,
            keepApproved: mutationInput.keepApproved,
          },
          catOptions,
        );
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, fallback), { cause: error });
      }
    },
    onMutate: (variables): RowMutationContext =>
      beginRowMutation({
        kind: "set_source_text",
        segmentIds: [variables.externalStringId],
        sourceText: variables.sourceText,
      }),
    onError: (_error, _variables, context) => {
      context?.handle.reject();
    },
    // A source change can send the open string's approved translations to review, and the server
    // decides what else follows from the new text (how often it repeats, which group it is in).
    onSuccess: async (_result, variables, context) => {
      context?.handle.confirm();
      await Promise.all([
        queueSync.refreshRows([variables.externalStringId]),
        invalidateContentEditorTargets(queryClient, input),
      ]);
    },
  });

  // A reviewer sends a translated string back to its translator (go-svc, native projects only).
  const sendBackMutation = useMutation({
    mutationFn: async (mutationInput: ContentEditorSendBackInput) => {
      const identity = resolveCatMutationFileIdentity(input, mutationInput.externalStringId, intl);
      const fallback = intl.formatMessage(contentEditorSegmentSendBackMessages.failedToSendBack);
      if (!input.goSvcClient) {
        throw new Error(fallback);
      }
      // The version of the text the reviewer saw, so a newer text is not sent back unseen.
      const baseVersion = loadedSegmentTargetVersion(queryClient, {
        organizationSlug: input.organizationSlug,
        projectId: input.projectId,
        ...identity,
        targetLocale: input.targetLocale,
        externalStringId: mutationInput.externalStringId,
      });
      try {
        return await input.goSvcClient.cat.sendBackTranslation(
          input.organizationSlug,
          input.projectId,
          mutationInput.externalStringId,
          {
            sourcePath: identity.sourcePath,
            targetLocale: input.targetLocale,
            reason: mutationInput.reason,
            ...(baseVersion !== undefined ? { baseVersion } : {}),
          },
          catOptions,
        );
      } catch (error) {
        if (!(error instanceof GoSvcClientError) || error.code !== "stale_base") {
          throw new Error(goSvcErrorMessage(error, fallback), { cause: error });
        }
        // Read the newer text, so the reviewer decides with it in front of them and the next try is
        // about that text. A failed read still leaves the message saying why.
        await Promise.allSettled([
          queueSync.refreshRows([mutationInput.externalStringId]),
          invalidateSegmentTarget(
            {
              organizationSlug: input.organizationSlug,
              projectId: input.projectId,
              ...identity,
              targetLocale: input.targetLocale,
              externalStringId: mutationInput.externalStringId,
            },
            { evenIfLive: true },
          ),
        ]);
        throw new Error(
          intl.formatMessage(contentEditorSegmentSendBackMessages.changedSinceLoaded),
          { cause: error },
        );
      }
    },
    // The row's status changed and a comment was added: read the row, its target and comments.
    // A translator's done task that held the string may have opened again: read the job lists.
    onSuccess: async (result, variables) => {
      const { sourcePath, externalResourceId, resourceType } = resolveCatMutationFileIdentity(
        input,
        variables.externalStringId,
        intl,
      );
      const target = {
        organizationSlug: input.organizationSlug,
        projectId: input.projectId,
        sourcePath,
        externalResourceId,
        resourceType,
        targetLocale: input.targetLocale,
        externalStringId: variables.externalStringId,
      };
      await Promise.allSettled([
        queueSync.refreshRows([variables.externalStringId]),
        invalidateSegmentTarget(target),
        invalidateSegmentComments(target),
        ...(result.reopenedJobId
          ? [invalidateReopenedTaskLists(queryClient, input.organizationSlug, input.projectId)]
          : []),
      ]);
    },
  });

  // Splitting and joining go to go-svc for every language: native projects only. The error keeps
  // go-svc's as its cause, so the caller can ask before work is discarded and try again.
  const segmentEditMutation = useMutation({
    mutationFn: async (mutationInput: ContentEditorSegmentEditInput) => {
      const { sourcePath } = resolveCatMutationFileIdentity(
        input,
        mutationInput.externalStringId,
        intl,
      );
      const fallback = intl.formatMessage(
        mutationInput.kind === "split"
          ? useContentEditorMutationsMessages.failedToSplitSegment
          : useContentEditorMutationsMessages.failedToJoinSegments,
      );
      if (!input.goSvcClient) {
        throw new Error(fallback);
      }
      const body = {
        sourcePath,
        externalStringId: mutationInput.externalStringId,
      };
      try {
        return mutationInput.kind === "split"
          ? await input.goSvcClient.cat.splitSegment(
              input.organizationSlug,
              input.projectId,
              mutationInput.externalStringId,
              { ...body, offset: mutationInput.offset },
              catOptions,
            )
          : await input.goSvcClient.cat.joinSegmentWithNext(
              input.organizationSlug,
              input.projectId,
              mutationInput.externalStringId,
              body,
              catOptions,
            );
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, fallback), { cause: error });
      }
    },
    // The file now has other strings, so every list of it reads again, as do its counts.
    onSuccess: async () => {
      queueSync.dropInactiveLists();
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: [CONTENT_EDITOR_QUEUE_QUERY_ROOT, input.organizationSlug, input.projectId],
        }),
        invalidateContentEditorFileMetadata(queryClient, input.organizationSlug, input.projectId),
      ]);
    },
  });

  return {
    saveMutation,
    saveTranslation,
    commentMutation,
    postComment,
    uploadCommentImage,
    listFollowedThreads,
    setThreadFollowed,
    editComment,
    deleteComment,
    resolveCommentMutation,
    resolveComment,
    regenerateImageMutation,
    regenerateImage: regenerateImageMutation.mutateAsync,
    editImageMutation,
    editImage: editImageMutation.mutateAsync,
    uploadImageMutation,
    uploadImage: uploadImageMutation.mutateAsync,
    treatAsImageMutation,
    treatAsImage: treatAsImageMutation.mutateAsync,
    treatAsVideoMutation,
    treatAsVideo: treatAsVideoMutation.mutateAsync,
    setStringsHidden: hiddenStringsMutation.mutateAsync,
    setStringsLocked: lockedStringsMutation.mutateAsync,
    approveSourceText: approveSourceMutation.mutateAsync,
    undoSourceApproval: undoSourceApprovalMutation.mutateAsync,
    isSavingSourceReview: approveSourceMutation.isPending || undoSourceApprovalMutation.isPending,
    setMaxLength: maxLengthMutation.mutateAsync,
    isSavingMaxLength: maxLengthMutation.isPending,
    setSourceText: sourceTextMutation.mutateAsync,
    setMaxLengths: maxLengthsMutation.mutateAsync,
    deleteComments: deleteCommentsMutation.mutateAsync,
    setTags: tagsMutation.mutateAsync,
    setDesignUrl: designUrlMutation.mutateAsync,
    setKeyContext: contextMutation.mutateAsync,
    isSavingKeyDetails:
      tagsMutation.isPending || designUrlMutation.isPending || contextMutation.isPending,
    isSavingSourceText: sourceTextMutation.isPending,
    editSegments: segmentEditMutation.mutateAsync,
    sendBack: sendBackMutation.mutateAsync,
    isSendingBack: sendBackMutation.isPending,
    isEditingSegments: segmentEditMutation.isPending,
    isSaving: saveMutation.isPending,
    isPostingComment: commentMutation.isPending,
    isResolvingComment: resolveCommentMutation.isPending,
    generatingImageSegmentId: regenerateImageMutation.isPending
      ? regenerateImageMutation.variables?.externalStringId
      : undefined,
    isImageGenerating:
      regenerateImageMutation.isPending &&
      Boolean(regenerateImageMutation.variables?.externalStringId) &&
      (regenerateImageMutation.variables?.targetLocale ?? input.targetLocale) ===
        input.targetLocale,
    isImageBusy:
      regenerateImageMutation.isPending ||
      editImageMutation.isPending ||
      uploadImageMutation.isPending ||
      treatAsImageMutation.isPending ||
      treatAsVideoMutation.isPending,
  };
}
