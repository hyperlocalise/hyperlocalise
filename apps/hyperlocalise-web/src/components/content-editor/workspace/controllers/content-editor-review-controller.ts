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
import { isSaveFailureCheck } from "@/packages/strings/describing-strings/string-types";
import type { ContentEditorFailures } from "@/packages/content-editor/showing-failures/failures";
import { isContentEditorSegmentReadOnly } from "@/packages/strings/describing-strings/read-only";
import { reaction, type IReactionDisposer } from "mobx";
import type { IntlShape } from "react-intl";

import {
  contentEditorEditorPanelMessages,
  contentEditorWorkspaceContainerMessages,
} from "@/components/content-editor/shared/content-editor.messages";
import { saveFailureMessages } from "@/packages/content-editor/showing-failures/failures.messages";
import type {
  ContentEditorAiRecommendationResult,
  ContentEditorBulkApproveResult,
  ContentEditorBulkProgressListener,
  ContentEditorSegmentConcordanceResult,
  ContentEditorWorkspaceReview,
  ContentEditorWorkspaceServices,
} from "@/components/content-editor/shared/dependencies";
import type {
  ContentEditorFormatCheck,
  ContentEditorGlossaryTerm,
  ContentEditorSegment,
  ContentEditorSegmentCommentInput,
  ContentEditorSegmentStatus,
} from "@/packages/strings/describing-strings/string-types";
import { aiCreditExhaustedMessages } from "@/components/billing/ai-credit-exhausted.messages";
import { isAiCreditExhaustedError } from "@/lib/billing/ai-credit-refusal";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import {
  EDITOR_GUIDELINE_CHECK_DEBOUNCE_MS,
  mergeGuidelineFormatChecks,
  replaceGuidelineFormatCheck,
} from "@/packages/content-editor/showing-checks/guideline-check-rules";
import {
  EDITOR_GRAMMAR_CHECK_DEBOUNCE_MS,
  mergeGrammarFormatChecks,
} from "@/packages/content-editor/showing-checks/grammar-check-rules";
import { isGuidelineFormatCheck } from "@/packages/content-editor/showing-checks/guideline-check-rules";
import { ContentEditorSessionExpiredError } from "@/components/content-editor/shared/content-editor-session-expired-error";
import { ContentEditorStaleTranslationError } from "@/components/content-editor/shared/content-editor-stale-translation-error";
import { mergeLiveAndScanFormatChecks } from "@/lib/qa/merge-format-checks";
import { UNEDITED_MATCH_CHECK_ID } from "@/lib/qa/unedited-match";

import type { ContentEditorWorkspaceOrchestrator } from "../content-editor-workspace-orchestrator";
import { isLookupFailureCheck } from "./content-editor-lookup-failure-checks";
import { glossaryTermsForSegment } from "../store/content-editor-workspace-store-utils";

const SEGMENT_VALIDATION_DEBOUNCE_MS = 300;

export interface ContentEditorReviewControllerPorts {
  intl: IntlShape;
  failures: Pick<ContentEditorFailures, "hasPlace" | "showOnPage">;
  services?: ContentEditorWorkspaceServices;
  review?: Partial<ContentEditorWorkspaceReview>;
  loadConcordance?: (
    segmentId: string,
  ) => Promise<ContentEditorSegmentConcordanceResult | undefined>;
  /** The string was approved, so the memory has its translation now. */
  onMemoryLearned?: (segmentId: string, sourceText: string) => void;
}

/** Workspace surface the review controller may read and change. */
export type ContentEditorReviewWorkspace = Pick<
  ContentEditorWorkspaceOrchestrator,
  | "addSaveFailureCheck"
  | "beginCommentPost"
  | "beginCommentResolve"
  | "beginReview"
  | "beginValidation"
  | "beginWrite"
  | "bulk"
  | "clearChecked"
  | "clearFormatCheckLoading"
  | "completeReview"
  | "completeValidation"
  | "endCommentPost"
  | "endCommentResolve"
  | "endWrite"
  | "failComment"
  | "fileScopeGeneration"
  | "filteredQueueSegments"
  | "firstStrings"
  | "getSegmentView"
  | "hasHydratedTarget"
  | "intelligenceState"
  | "isFileScopeCurrent"
  | "isReviewCurrent"
  | "isValidationCurrent"
  | "loadingSegmentIds"
  | "markSegmentSaved"
  | "matchesQueueFilter"
  | "mergeSegmentIntelligence"
  | "queue"
  | "releaseDraft"
  | "rememberLocalStatusOverride"
  | "removeQueueSegmentIfClean"
  | "segmentQueries"
  | "segments"
  | "setFormatCheckLoading"
  | "setFormatChecks"
  | "setSegmentStatus"
  | "setSegmentsHidden"
  | "setSegmentsLocked"
  | "setSegmentsSourceApproved"
  | "setSelectedSegmentId"
  | "setTargetText"
  | "shellState"
  | "showsGrid"
  | "targetState"
  | "toggleSegmentChecked"
> & {
  getServerTarget?: ContentEditorWorkspaceOrchestrator["getServerTarget"];
  readonly ui: Pick<
    ContentEditorWorkspaceOrchestrator["ui"],
    "visibleSideBySideSegmentIds" | "explainingGuidelineCheckId" | "setExplainingGuidelineCheckId"
  > & {
    readonly loadSideBySideSegmentIds?: string[];
  };
};

export class ContentEditorReviewController {
  private ports: ContentEditorReviewControllerPorts;
  private selectedSegmentDisposer?: IReactionDisposer;
  private visibleSegmentsDisposer?: IReactionDisposer;
  private memoryMatchesDisposer?: IReactionDisposer;
  private disposed = false;
  private validationTimeout: ReturnType<typeof setTimeout> | null = null;
  private validationAbortController: AbortController | null = null;
  private guidelineTimeout: ReturnType<typeof setTimeout> | null = null;
  private guidelineAbortController: AbortController | null = null;
  private guidelineExplainAbortController: AbortController | null = null;
  private grammarTimeout: ReturnType<typeof setTimeout> | null = null;
  private grammarAbortController: AbortController | null = null;
  /** The last live grammar answer of each string. It holds for exactly this text. */
  private grammarAnswers = new Map<string, { text: string; checks: ContentEditorFormatCheck[] }>();
  /** Strings whose unedited match row comes from the matches the editor has, not from a scan. */
  private liveUneditedMatches = new Set<string>();
  private segmentValidationControllers = new Map<string, AbortController>();
  private lastVisibleCheckFingerprint = new Map<string, string>();
  /** How many problems the checks found in each string's saved text. */
  private savedTextProblems = new Map<string, number>();
  /** Rows whose checks were committed, so a later wipe (row evicted and back) re-runs them. */
  private committedCheckSegmentIds = new Set<string>();

  constructor(
    private readonly workspace: ContentEditorReviewWorkspace,
    ports: ContentEditorReviewControllerPorts,
  ) {
    this.ports = ports;
  }

  configure(ports: ContentEditorReviewControllerPorts) {
    const previousValidateFormat = this.ports.services?.validateFormat;
    const previousResolveServerTargetQaChecks = this.ports.services?.resolveServerTargetQaChecks;
    const previousRunGuidelineCheck = this.ports.services?.runGuidelineCheck;
    const previousRunGrammarCheck = this.ports.services?.runGrammarCheck;
    const previousCheckUneditedMatch = this.ports.services?.checkUneditedMatch;
    const wasStarted = Boolean(this.selectedSegmentDisposer);
    this.ports = ports;
    if (!wasStarted) return;
    if (
      previousValidateFormat !== ports.services?.validateFormat ||
      previousResolveServerTargetQaChecks !== ports.services?.resolveServerTargetQaChecks
    ) {
      this.revalidateOpenChecks();
      return;
    }
    const selectedId = this.workspace.queue.selectedSegmentId;
    const selected = selectedId ? this.workspace.getSegmentView(selectedId) : undefined;
    if (!selected) return;
    if (previousRunGuidelineCheck !== ports.services?.runGuidelineCheck) {
      this.scheduleGuidelineCheck(selected, selected.targetText);
    }
    if (previousRunGrammarCheck !== ports.services?.runGrammarCheck) {
      this.scheduleGrammarCheck(selected, selected.targetText);
    }
    if (previousCheckUneditedMatch !== ports.services?.checkUneditedMatch) {
      this.refreshUneditedMatch(selected.id);
    }
  }

  revalidateOpenChecks() {
    if (!this.canRunChecks) {
      return;
    }

    this.lastVisibleCheckFingerprint.clear();
    this.committedCheckSegmentIds.clear();
    const selectedId = this.workspace.queue.selectedSegmentId;
    if (selectedId) {
      const selected = this.workspace.getSegmentView(selectedId);
      if (selected && this.canValidateSegmentTarget(selectedId)) {
        void this.runChecks(selected, selected.targetText);
        this.scheduleGuidelineCheck(selected, selected.targetText);
        this.scheduleGrammarCheck(selected, selected.targetText);
      }
    }

    if (!this.workspace.showsGrid) {
      return;
    }

    const visibleSet = new Set(this.workspace.ui.visibleSideBySideSegmentIds);
    const candidateIds =
      this.workspace.ui.loadSideBySideSegmentIds &&
      this.workspace.ui.loadSideBySideSegmentIds.length > 0
        ? this.workspace.ui.loadSideBySideSegmentIds
        : this.workspace.ui.visibleSideBySideSegmentIds;
    for (const segmentId of candidateIds) {
      if (segmentId === selectedId) {
        continue;
      }
      const segment = this.workspace.getSegmentView(segmentId);
      if (!segment || !this.shouldRunVisibleSideBySideChecks(segment)) {
        continue;
      }
      if (
        !visibleSet.has(segmentId) &&
        !this.hasServerTargetQaChecks(segment, segment.targetText)
      ) {
        continue;
      }
      this.lastVisibleCheckFingerprint.set(segmentId, `${segmentId}:${segment.targetText}`);
      void this.runChecks(segment, segment.targetText, undefined, { quiet: true });
    }
  }

  start() {
    this.disposed = false;
    this.selectedSegmentDisposer?.();
    this.selectedSegmentDisposer = reaction(
      () => {
        const segmentId = this.workspace.queue.selectedSegmentId;
        if (!segmentId || !this.canRunChecks || !this.canValidateSegmentTarget(segmentId)) {
          return null;
        }
        return segmentId;
      },
      (segmentId) => {
        if (!segmentId) {
          this.abortGuidelineCheck();
          this.abortGrammarCheck();
          return;
        }
        const segment = this.workspace.getSegmentView(segmentId);
        if (segment) {
          void this.runChecks(segment, segment.targetText);
          this.scheduleGuidelineCheck(segment, segment.targetText);
          this.scheduleGrammarCheck(segment, segment.targetText);
        }
      },
      { fireImmediately: true },
    );

    // Matches load after the other checks have run, and are forgotten when a string is approved.
    this.memoryMatchesDisposer?.();
    this.memoryMatchesDisposer = reaction(
      () => {
        const segmentId = this.workspace.queue.selectedSegmentId;
        return { segmentId, matches: this.memoryMatchesFor(segmentId) };
      },
      ({ segmentId }) => this.refreshUneditedMatch(segmentId),
      {
        equals: (before, after) =>
          before.segmentId === after.segmentId && before.matches === after.matches,
      },
    );

    this.visibleSegmentsDisposer?.();
    this.visibleSegmentsDisposer = reaction(
      () => {
        if (!this.workspace.showsGrid || !this.canRunChecks) {
          return [] as Array<{ id: string; fingerprint: string; checksDropped: boolean }>;
        }

        const visibleSet = new Set(this.workspace.ui.visibleSideBySideSegmentIds);
        const candidateIds =
          this.workspace.ui.loadSideBySideSegmentIds &&
          this.workspace.ui.loadSideBySideSegmentIds.length > 0
            ? this.workspace.ui.loadSideBySideSegmentIds
            : this.workspace.ui.visibleSideBySideSegmentIds;

        return candidateIds.flatMap((segmentId) => {
          if (segmentId === this.workspace.queue.selectedSegmentId) {
            return [];
          }
          const segment = this.workspace.getSegmentView(segmentId);
          if (!segment || !this.shouldRunVisibleSideBySideChecks(segment)) {
            return [];
          }
          const hasServerQa = this.hasServerTargetQaChecks(segment, segment.targetText);
          if (!hasServerQa && !visibleSet.has(segmentId)) {
            return [];
          }
          return [
            {
              id: segmentId,
              fingerprint: `${segmentId}:${segment.targetText}`,
              // Re-run when committed results were dropped (the row left the queue and came
              // back). A run that failed never committed, so it does not retry in a loop.
              checksDropped:
                this.committedCheckSegmentIds.has(segmentId) &&
                this.workspace.intelligenceState.segmentFormatChecks[segmentId] === undefined,
            },
          ];
        });
      },
      (segments) => {
        for (const entry of segments) {
          if (
            !entry.checksDropped &&
            this.lastVisibleCheckFingerprint.get(entry.id) === entry.fingerprint
          ) {
            continue;
          }
          this.lastVisibleCheckFingerprint.set(entry.id, entry.fingerprint);
          this.committedCheckSegmentIds.delete(entry.id);
          const segment = this.workspace.getSegmentView(entry.id);
          if (segment) {
            void this.runChecks(segment, segment.targetText, undefined, { quiet: true });
          }
        }
      },
      { fireImmediately: true },
    );
  }

  dispose() {
    this.disposed = true;
    this.abortPendingValidation();
    this.lastVisibleCheckFingerprint.clear();
    this.committedCheckSegmentIds.clear();
    this.savedTextProblems.clear();
    this.workspace.clearFormatCheckLoading();
    this.selectedSegmentDisposer?.();
    this.selectedSegmentDisposer = undefined;
    this.visibleSegmentsDisposer?.();
    this.visibleSegmentsDisposer = undefined;
    this.memoryMatchesDisposer?.();
    this.memoryMatchesDisposer = undefined;
  }

  invalidateFileScope() {
    this.abortPendingValidation();
    this.lastVisibleCheckFingerprint.clear();
    this.committedCheckSegmentIds.clear();
    this.savedTextProblems.clear();
    this.workspace.clearFormatCheckLoading();
  }

  private abortPendingValidation() {
    if (this.validationTimeout) {
      clearTimeout(this.validationTimeout);
      this.validationTimeout = null;
    }
    this.validationAbortController?.abort();
    this.validationAbortController = null;
    this.abortGuidelineCheck();
    this.abortGrammarCheck();
    for (const controller of this.segmentValidationControllers.values()) {
      controller.abort();
    }
    this.segmentValidationControllers.clear();
  }

  get canRunChecks() {
    return Boolean(
      this.ports.services?.validateFormat ||
      this.ports.services?.runQaChecks ||
      this.ports.services?.resolveServerTargetQaChecks,
    );
  }

  private hasServerTargetQaChecks(segment: ContentEditorSegment, value: string) {
    if (!this.ports.services?.resolveServerTargetQaChecks) {
      return false;
    }
    const serverTarget = this.workspace.getServerTarget?.(segment.id);
    return Boolean(serverTarget?.qaChecks && serverTarget.text === value);
  }

  private tryResolveServerTargetChecks(
    segment: ContentEditorSegment,
    value: string,
    glossaryTermsOverride?: ContentEditorGlossaryTerm[],
  ): ContentEditorFormatCheck[] | null {
    const resolver = this.ports.services?.resolveServerTargetQaChecks;
    if (!resolver) {
      return null;
    }
    const serverTarget = this.workspace.getServerTarget?.(segment.id);
    if (!serverTarget?.qaChecks || serverTarget.text !== value) {
      return null;
    }
    const glossaryTerms =
      glossaryTermsOverride ?? glossaryTermsForSegment(this.workspace.shellState, segment.id);
    return resolver(segment, serverTarget, glossaryTerms);
  }

  private canValidateSegmentTarget(segmentId: string) {
    if (this.workspace.loadingSegmentIds.has(segmentId)) {
      return false;
    }

    return this.workspace.hasHydratedTarget(segmentId);
  }

  private isAssetSegment(segment: ContentEditorSegment) {
    return (
      segment.contentKind === "image_file" ||
      segment.contentKind === "video_file" ||
      segment.contentKind === "office_file" ||
      segment.contentKind === "document" ||
      segment.contentKind === "image_url" ||
      segment.contentKind === "video_url"
    );
  }

  private shouldRunVisibleSideBySideChecks(segment: ContentEditorSegment) {
    if (this.isAssetSegment(segment) || !this.canValidateSegmentTarget(segment.id)) {
      return false;
    }

    // Empty translations are only flagged on the focused row. Visible rows still
    // get QA after hydration once they have text the reviewer can actually see.
    return segment.targetText.trim().length > 0;
  }

  private isCurrentFileScope(generation: number) {
    return !this.disposed && this.workspace.isFileScopeCurrent(generation);
  }

  async runChecks(
    segment: ContentEditorSegment,
    value: string,
    glossaryTermsOverride?: ContentEditorGlossaryTerm[],
    options?: { quiet?: boolean },
  ) {
    if (!options?.quiet && this.validationTimeout) {
      clearTimeout(this.validationTimeout);
      this.validationTimeout = null;
    }

    const { validateFormat, runQaChecks } = this.ports.services ?? {};
    if (!this.canRunChecks) {
      return;
    }

    const quiet = options?.quiet === true;
    const serverChecks = this.tryResolveServerTargetChecks(segment, value, glossaryTermsOverride);
    if (serverChecks !== null) {
      if (!quiet) {
        this.validationAbortController?.abort();
        this.validationAbortController = null;
      }
      this.segmentValidationControllers.get(segment.id)?.abort();
      this.segmentValidationControllers.delete(segment.id);
      this.workspace.setFormatCheckLoading(segment.id, false);
      this.commitFormatChecks(segment.id, serverChecks);
      this.noteFixedCheck(segment.id, value, serverChecks);
      return;
    }

    if (!validateFormat && !runQaChecks) {
      return;
    }

    if (!quiet) {
      this.validationAbortController?.abort();
    }
    this.segmentValidationControllers.get(segment.id)?.abort();
    const abortController = new AbortController();
    this.segmentValidationControllers.set(segment.id, abortController);
    if (!quiet) {
      this.validationAbortController = abortController;
    }

    const isSelected = this.workspace.queue.selectedSegmentId === segment.id;
    const sequence = quiet || !isSelected ? null : this.workspace.beginValidation();
    const fileScopeGeneration = this.workspace.fileScopeGeneration;
    this.workspace.setFormatCheckLoading(segment.id, true);
    try {
      const glossaryTerms =
        glossaryTermsOverride ?? glossaryTermsForSegment(this.workspace.shellState, segment.id);
      const scanChecks = runQaChecks ? await runQaChecks(segment, value) : [];
      if (
        scanChecks.length > 0 &&
        !this.disposed &&
        !abortController.signal.aborted &&
        this.isCurrentFileScope(fileScopeGeneration)
      ) {
        this.commitFormatChecks(segment.id, scanChecks);
      }
      const formatChecks = validateFormat
        ? await validateFormat(segment, value, glossaryTerms, { signal: abortController.signal })
        : [];
      if (
        this.disposed ||
        abortController.signal.aborted ||
        (sequence !== null && !this.workspace.isValidationCurrent(sequence)) ||
        !this.isCurrentFileScope(fileScopeGeneration)
      ) {
        return;
      }
      const checks = mergeLiveAndScanFormatChecks(formatChecks, scanChecks);
      this.commitFormatChecks(segment.id, checks);
      this.noteFixedCheck(segment.id, value, checks);
    } catch (error) {
      if (!abortController.signal.aborted && (error as Error)?.name !== "AbortError") {
        throw error;
      }
    } finally {
      if (this.segmentValidationControllers.get(segment.id) === abortController) {
        this.segmentValidationControllers.delete(segment.id);
      }
      if (!quiet && this.validationAbortController === abortController) {
        this.validationAbortController = null;
      }
      if (sequence !== null) {
        this.workspace.completeValidation(sequence);
      }
      if (this.segmentValidationControllers.get(segment.id) === undefined) {
        this.workspace.setFormatCheckLoading(segment.id, false);
      }
    }
  }

  scheduleChecks(segment: ContentEditorSegment, value: string) {
    if (this.validationTimeout) {
      clearTimeout(this.validationTimeout);
    }
    this.validationAbortController?.abort();
    this.validationTimeout = setTimeout(() => {
      this.validationTimeout = null;
      void this.runChecks(segment, value);
    }, SEGMENT_VALIDATION_DEBOUNCE_MS);
    this.scheduleGuidelineCheck(segment, value);
    this.scheduleGrammarCheck(segment, value);
  }

  private abortGuidelineCheck() {
    if (this.guidelineTimeout) {
      clearTimeout(this.guidelineTimeout);
      this.guidelineTimeout = null;
    }
    this.guidelineAbortController?.abort();
    this.guidelineAbortController = null;
    this.abortGuidelineExplain();
  }

  private abortGuidelineExplain() {
    this.guidelineExplainAbortController?.abort();
    this.guidelineExplainAbortController = null;
    this.workspace.ui.setExplainingGuidelineCheckId(null);
  }

  private scheduleGuidelineCheck(segment: ContentEditorSegment, value: string) {
    if (segment.id !== this.workspace.queue.selectedSegmentId) {
      return;
    }
    this.abortGuidelineCheck();
    if (
      !this.ports.services?.runGuidelineCheck ||
      !value.trim() ||
      this.isAssetSegment(segment) ||
      !this.canValidateSegmentTarget(segment.id)
    ) {
      this.commitGuidelineChecks(segment.id, []);
      return;
    }
    this.guidelineTimeout = setTimeout(() => {
      this.guidelineTimeout = null;
      void this.runGuidelineCheck(segment, value);
    }, EDITOR_GUIDELINE_CHECK_DEBOUNCE_MS);
  }

  private async runGuidelineCheck(segment: ContentEditorSegment, value: string) {
    const runGuidelineCheck = this.ports.services?.runGuidelineCheck;
    if (!runGuidelineCheck || this.workspace.queue.selectedSegmentId !== segment.id) {
      return;
    }
    const abortController = new AbortController();
    this.guidelineAbortController = abortController;
    try {
      const checks = await runGuidelineCheck(segment, value, { signal: abortController.signal });
      if (
        this.disposed ||
        abortController.signal.aborted ||
        this.workspace.queue.selectedSegmentId !== segment.id ||
        this.workspace.getSegmentView(segment.id)?.targetText !== value
      ) {
        return;
      }
      this.commitGuidelineChecks(segment.id, checks);
    } catch (error) {
      if (abortController.signal.aborted || (error as Error)?.name === "AbortError") {
        return;
      }
    } finally {
      if (this.guidelineAbortController === abortController) {
        this.guidelineAbortController = null;
      }
    }
  }

  private abortGrammarCheck() {
    if (this.grammarTimeout) {
      clearTimeout(this.grammarTimeout);
      this.grammarTimeout = null;
    }
    this.grammarAbortController?.abort();
    this.grammarAbortController = null;
  }

  private scheduleGrammarCheck(segment: ContentEditorSegment, value: string) {
    if (segment.id !== this.workspace.queue.selectedSegmentId) {
      return;
    }
    this.abortGrammarCheck();
    if (
      !this.ports.services?.runGrammarCheck ||
      !value.trim() ||
      this.isAssetSegment(segment) ||
      !this.canValidateSegmentTarget(segment.id)
    ) {
      if (this.grammarAnswers.delete(segment.id)) {
        this.commitGrammarChecks(segment.id, []);
      }
      return;
    }
    // A text that has its answer is only shown again, by the settings and dictionaries of now.
    const isAnswered = this.grammarAnswers.get(segment.id)?.text === value;
    this.grammarTimeout = setTimeout(
      () => {
        this.grammarTimeout = null;
        void this.runGrammarCheck(segment, value);
      },
      isAnswered ? 0 : EDITOR_GRAMMAR_CHECK_DEBOUNCE_MS,
    );
  }

  private async runGrammarCheck(segment: ContentEditorSegment, value: string) {
    const runGrammarCheck = this.ports.services?.runGrammarCheck;
    if (!runGrammarCheck || this.workspace.queue.selectedSegmentId !== segment.id) {
      return;
    }
    const abortController = new AbortController();
    this.grammarAbortController = abortController;
    try {
      const checks = await runGrammarCheck(segment, value, { signal: abortController.signal });
      if (
        checks === null ||
        this.disposed ||
        abortController.signal.aborted ||
        this.workspace.queue.selectedSegmentId !== segment.id ||
        this.workspace.getSegmentView(segment.id)?.targetText !== value
      ) {
        return;
      }
      this.grammarAnswers.set(segment.id, { text: value, checks });
      this.commitGrammarChecks(segment.id, checks);
    } catch {
      // Typing goes on without it, and the next change asks again.
    } finally {
      if (this.grammarAbortController === abortController) {
        this.grammarAbortController = null;
      }
    }
  }

  private formatChecksFor(segmentId: string) {
    return this.workspace.intelligenceState.segmentFormatChecks[segmentId] ?? [];
  }

  /**
   * Reports a fixed QA check: the saved text had more problems than the text someone has now
   * written. Problems that come and go while a new translation is typed don't count.
   */
  private noteFixedCheck(segmentId: string, value: string, checks: ContentEditorFormatCheck[]) {
    const problems = checks.filter((check) => check.status !== "pass").length;
    const isDirty = this.workspace.segments.drafts.get(segmentId)?.isDirty ?? false;
    if (value.trim() === "") {
      return;
    }
    if (!isDirty) {
      this.savedTextProblems.set(segmentId, problems);
    } else if (problems < (this.savedTextProblems.get(segmentId) ?? 0)) {
      this.workspace.firstStrings.complete("qa-check");
    }
  }

  private commitFormatChecks(segmentId: string, checks: ContentEditorFormatCheck[]) {
    this.committedCheckSegmentIds.add(segmentId);
    const current = this.workspace.intelligenceState.segmentFormatChecks[segmentId] ?? [];
    // A QA run checks the text only: a failed save or lookup stays reported until it succeeds.
    const isOtherFailure = (check: ContentEditorFormatCheck) =>
      isSaveFailureCheck(check) || isLookupFailureCheck(check);
    this.workspace.setFormatChecks(
      segmentId,
      [
        ...current.filter(isOtherFailure),
        ...mergeGuidelineFormatChecks(
          this.withLiveUneditedMatch(
            segmentId,
            this.withLiveGrammar(
              segmentId,
              checks.filter((check) => !isOtherFailure(check)),
            ),
          ),
          current.filter((check) => isGuidelineFormatCheck(check)),
        ),
      ],
      this.workspace.queue.selectedSegmentId === segmentId,
    );
  }

  /** The live answer is newer than what a scan found in the same text. */
  private withLiveGrammar(segmentId: string, checks: ContentEditorFormatCheck[]) {
    const answer = this.grammarAnswers.get(segmentId);
    return answer && answer.text === this.workspace.getSegmentView(segmentId)?.targetText
      ? mergeGrammarFormatChecks(checks, answer.checks)
      : checks;
  }

  private memoryMatchesFor(segmentId: string) {
    return this.workspace.intelligenceState.bySegment[segmentId]?.translationMemoryMatches;
  }

  /** Adds the live row, unless a scan already found the same in this text. */
  private withLiveUneditedMatch(segmentId: string, checks: ContentEditorFormatCheck[]) {
    this.liveUneditedMatches.delete(segmentId);
    const checkUneditedMatch = this.ports.services?.checkUneditedMatch;
    const matches = this.memoryMatchesFor(segmentId);
    const segment = this.workspace.getSegmentView(segmentId);
    if (
      !checkUneditedMatch ||
      !matches?.length ||
      !segment ||
      this.isAssetSegment(segment) ||
      checks.some((check) => check.id === UNEDITED_MATCH_CHECK_ID)
    ) {
      return checks;
    }
    const saved = this.workspace.getServerTarget?.(segmentId);
    const check = checkUneditedMatch(
      segment,
      segment.targetText,
      matches,
      saved?.text === segment.targetText ? saved.origin : undefined,
    );
    if (!check) return checks;
    this.liveUneditedMatches.add(segmentId);
    return [...checks, check];
  }

  private refreshUneditedMatch(segmentId: string) {
    const current = this.formatChecksFor(segmentId);
    const hadLiveRow = this.liveUneditedMatches.has(segmentId);
    const others = hadLiveRow
      ? current.filter((check) => check.id !== UNEDITED_MATCH_CHECK_ID)
      : current;
    const next = this.withLiveUneditedMatch(segmentId, others);
    if (!hadLiveRow && next === others) return;
    this.workspace.setFormatChecks(
      segmentId,
      next,
      this.workspace.queue.selectedSegmentId === segmentId,
    );
  }

  private commitGrammarChecks(segmentId: string, grammarChecks: ContentEditorFormatCheck[]) {
    this.workspace.setFormatChecks(
      segmentId,
      mergeGrammarFormatChecks(this.formatChecksFor(segmentId), grammarChecks),
      this.workspace.queue.selectedSegmentId === segmentId,
    );
  }

  private commitGuidelineChecks(segmentId: string, guidelineChecks: ContentEditorFormatCheck[]) {
    const current = this.workspace.intelligenceState.segmentFormatChecks[segmentId] ?? [];
    this.workspace.setFormatChecks(
      segmentId,
      mergeGuidelineFormatChecks(current, guidelineChecks),
      this.workspace.queue.selectedSegmentId === segmentId,
    );
  }

  async explainGuideline(segmentId: string, check: ContentEditorFormatCheck) {
    const runGuidelineExplain = this.ports.services?.runGuidelineExplain;
    const segment = this.workspace.getSegmentView(segmentId);
    if (!runGuidelineExplain || !segment) {
      return;
    }
    this.abortGuidelineExplain();
    const abortController = new AbortController();
    this.guidelineExplainAbortController = abortController;
    this.workspace.ui.setExplainingGuidelineCheckId(check.id);
    const targetText = segment.targetText;
    try {
      const replacements = await runGuidelineExplain(segment, targetText, check, {
        signal: abortController.signal,
      });
      if (
        this.disposed ||
        abortController.signal.aborted ||
        this.workspace.getSegmentView(segmentId)?.targetText !== targetText
      ) {
        return;
      }
      this.workspace.setFormatChecks(
        segmentId,
        replaceGuidelineFormatCheck(this.formatChecksFor(segmentId), check.id, replacements),
        this.workspace.queue.selectedSegmentId === segmentId,
      );
    } catch (error) {
      if (abortController.signal.aborted || (error as Error)?.name === "AbortError") {
        return;
      }
      throw error;
    } finally {
      if (this.guidelineExplainAbortController === abortController) {
        this.guidelineExplainAbortController = null;
        if (this.workspace.ui.explainingGuidelineCheckId === check.id) {
          this.workspace.ui.setExplainingGuidelineCheckId(null);
        }
      }
    }
  }

  /**
   * Checks a string again. With `includeAi` it first asks for an AI suggestion, which people don't
   * have to wait for: they can type, or open other strings.
   */
  async runReview(segmentId: string, options?: { includeAi?: boolean }) {
    const segment = this.workspace.getSegmentView(segmentId);
    if (!segment) {
      return;
    }

    const { generateAiRecommendation, validateFormat, runQaChecks } = this.ports.services ?? {};
    const includeAi = options?.includeAi === true && Boolean(generateAiRecommendation);
    const includeFormatChecks = Boolean(validateFormat || runQaChecks);
    if (!includeAi && !includeFormatChecks) {
      return;
    }

    let recommendation: ContentEditorAiRecommendationResult | undefined;
    if (includeAi) {
      recommendation = await this.askForAiSuggestion(segment);
      const isStillOpen = this.workspace.queue.selectedSegmentId === segmentId;
      const text = this.workspace.getSegmentView(segmentId)?.targetText;
      // The checks of another string or of newer text have run since, and must stay.
      if (!recommendation || !isStillOpen || text !== segment.targetText) return;
    } else {
      await this.ports.review?.onReviewWithAi?.(segmentId);
    }
    if (recommendation?.formatChecks) {
      this.commitFormatChecks(segmentId, recommendation.formatChecks);
      return;
    }
    if (!includeFormatChecks) {
      return;
    }

    if (this.validationTimeout) {
      clearTimeout(this.validationTimeout);
      this.validationTimeout = null;
    }
    this.validationAbortController?.abort();
    const abortController = new AbortController();
    this.validationAbortController = abortController;
    const sequence = this.workspace.beginReview();

    try {
      const intelligence =
        this.workspace.intelligenceState.bySegment[segmentId] ??
        this.workspace.intelligenceState.fileIntelligence;
      const segmentForReview = this.workspace.getSegmentView(segmentId) ?? segment;
      const scanChecks = runQaChecks
        ? await runQaChecks(segmentForReview, segmentForReview.targetText)
        : [];
      const formatChecks = validateFormat
        ? await validateFormat(
            segmentForReview,
            segmentForReview.targetText,
            intelligence.glossaryTerms,
            { signal: abortController.signal },
          )
        : [];
      if (
        this.disposed ||
        abortController.signal.aborted ||
        !this.workspace.isReviewCurrent(sequence)
      ) {
        return;
      }
      this.commitFormatChecks(segmentId, mergeLiveAndScanFormatChecks(formatChecks, scanChecks));
    } catch (error) {
      if (!abortController.signal.aborted && (error as Error)?.name !== "AbortError") {
        throw error;
      }
    } finally {
      if (this.validationAbortController === abortController) {
        this.validationAbortController = null;
      }
      this.workspace.completeReview(sequence);
    }
  }

  /**
   * Asks for a suggestion and keeps it, or why there is none, with its string. It has used AI
   * credit, so only another file or language drops it, never typing or opening another string.
   */
  private async askForAiSuggestion(
    segment: ContentEditorSegment,
  ): Promise<ContentEditorAiRecommendationResult | undefined> {
    const { generateAiRecommendation, lookupSegmentConcordance } = this.ports.services ?? {};
    const { aiSuggestions } = this.workspace.intelligenceState;
    const { id: segmentId } = segment;
    // Asking twice would pay twice.
    if (!generateAiRecommendation || aiSuggestions.isWaiting(segmentId)) return undefined;

    const { fileScopeGeneration } = this.workspace;
    aiSuggestions.start(segmentId, lookupSegmentConcordance ? "lookingUp" : "writing");
    try {
      await this.ports.review?.onReviewWithAi?.(segmentId);
      if (lookupSegmentConcordance) {
        await this.ports.loadConcordance?.(segmentId);
        if (!this.isCurrentFileScope(fileScopeGeneration)) return undefined;
        aiSuggestions.startWriting(segmentId);
      }
      const latest = this.workspace.getSegmentView(segmentId) ?? segment;
      const recommendation = await generateAiRecommendation(
        latest,
        latest.targetText,
        this.workspace.intelligenceState.bySegment[segmentId] ??
          this.workspace.intelligenceState.fileIntelligence,
        { acceptsMachineTranslation: true },
      );
      if (!this.isCurrentFileScope(fileScopeGeneration)) return undefined;
      this.workspace.mergeSegmentIntelligence(segmentId, {
        aiSuggestion: recommendation.aiSuggestion,
        aiReasoning: recommendation.aiReasoning,
      });
      return recommendation;
    } catch (error) {
      if (!this.isCurrentFileScope(fileScopeGeneration)) return undefined;
      const creditExhausted = isAiCreditExhaustedError(error);
      aiSuggestions.fail(segmentId, {
        message: creditExhausted
          ? this.ports.intl.formatMessage(aiCreditExhaustedMessages.exhausted)
          : error instanceof Error
            ? error.message
            : this.ports.intl.formatMessage(
                contentEditorWorkspaceContainerMessages.aiRecommendationFailed,
              ),
        ...(creditExhausted ? { creditExhausted } : {}),
      });
      return undefined;
    } finally {
      if (this.workspace.isFileScopeCurrent(fileScopeGeneration)) aiSuggestions.finish(segmentId);
    }
  }

  /**
   * Shows why a save or approval failed. When someone else changed the translation first, a
   * clean row shows their text instead, so nobody approves text they never saw; the save
   * hook has already said so.
   */
  private recordWriteFailure(segmentId: string, error: unknown) {
    if (
      error instanceof ContentEditorStaleTranslationError &&
      this.workspace.releaseDraft(segmentId)
    ) {
      return;
    }
    const message =
      error instanceof Error
        ? error.message
        : this.ports.intl.formatMessage(saveFailureMessages.saveTranslationFailed);
    this.workspace.addSaveFailureCheck(
      segmentId,
      message,
      this.ports.intl.formatMessage(contentEditorWorkspaceContainerMessages.saveFailedLabel),
    );
    // The check shows under the string. An ended session already asks the person to sign in again.
    if (
      !this.ports.failures.hasPlace(segmentId) &&
      !(error instanceof ContentEditorSessionExpiredError)
    ) {
      this.ports.failures.showOnPage({
        title: this.ports.intl.formatMessage(saveFailureMessages.saveTranslationFailed),
        reason: message,
        segmentId,
      });
    }
  }

  async approve(segmentId: string, targetText: string) {
    const fileScopeGeneration = this.workspace.fileScopeGeneration;
    if (!this.workspace.beginWrite(segmentId, "approve")) return;
    const draftAtSubmission = this.workspace.segments.drafts.get(segmentId)?.targetText;
    const sourceText = this.workspace.getSegmentView(segmentId)?.sourceText;
    try {
      // Resolve the next row before the status change so Needs Review (and other
      // filters) can drop the approved segment without losing navigation.
      const visibleBeforeApprove = this.workspace.filteredQueueSegments;
      const currentIndex = visibleBeforeApprove.findIndex((segment) => segment.id === segmentId);
      const nextSegmentId =
        currentIndex >= 0 ? visibleBeforeApprove[currentIndex + 1]?.id : undefined;

      const nextStatus =
        (await this.ports.review?.onApprove?.(segmentId, targetText, {
          formatChecks: this.formatChecksFor(segmentId),
        })) ?? "reviewed";
      if (!this.isCurrentFileScope(fileScopeGeneration)) {
        return;
      }
      const currentText = this.workspace.segments.drafts.get(segmentId)?.targetText;
      this.workspace.markSegmentSaved(
        segmentId,
        targetText,
        nextStatus as ContentEditorSegmentStatus,
      );
      this.workspace.intelligenceState.aiSuggestions.close(segmentId);
      if (currentText !== undefined && currentText !== draftAtSubmission) {
        this.workspace.setTargetText(segmentId, currentText);
      }

      if (
        this.workspace.queue.filter !== "all" &&
        !this.workspace.matchesQueueFilter(segmentId, this.workspace.queue.filter)
      ) {
        this.workspace.removeQueueSegmentIfClean(segmentId);
      }

      if (
        this.workspace.queue.selectedSegmentId === segmentId &&
        !this.workspace.segments.drafts.get(segmentId)?.isDirty
      ) {
        this.workspace.setSelectedSegmentId(
          nextSegmentId ??
            (this.workspace.queue.segmentMeta.has(segmentId)
              ? segmentId
              : (this.workspace.queue.segments[0]?.id ?? "")),
        );
      }
      // After moving on, so that only a string that stays open is looked up again at once.
      if (sourceText !== undefined) this.ports.onMemoryLearned?.(segmentId, sourceText);
    } catch (error) {
      if (!this.isCurrentFileScope(fileScopeGeneration)) {
        return;
      }
      this.recordWriteFailure(segmentId, error);
    } finally {
      if (this.isCurrentFileScope(fileScopeGeneration)) {
        this.workspace.endWrite(segmentId);
      }
    }
  }

  async saveDraft(segmentId: string, targetText: string) {
    const saveDraft = this.ports.review?.onSaveDraft;
    if (!saveDraft) {
      return;
    }
    const fileScopeGeneration = this.workspace.fileScopeGeneration;
    if (!this.workspace.beginWrite(segmentId, "draft")) return;
    const draftAtSubmission = this.workspace.segments.drafts.get(segmentId)?.targetText;
    try {
      const nextStatus =
        (await saveDraft(segmentId, targetText, {
          formatChecks: this.formatChecksFor(segmentId),
        })) ?? "needs_review";
      if (!this.isCurrentFileScope(fileScopeGeneration)) {
        return;
      }
      const currentText = this.workspace.segments.drafts.get(segmentId)?.targetText;
      this.workspace.markSegmentSaved(
        segmentId,
        targetText,
        nextStatus as ContentEditorSegmentStatus,
      );
      this.workspace.firstStrings.complete("draft");
      if (currentText !== undefined && currentText !== draftAtSubmission) {
        this.workspace.setTargetText(segmentId, currentText);
      }
    } catch (error) {
      if (!this.isCurrentFileScope(fileScopeGeneration)) {
        return;
      }
      this.recordWriteFailure(segmentId, error);
    } finally {
      if (this.isCurrentFileScope(fileScopeGeneration)) {
        this.workspace.endWrite(segmentId);
      }
    }
  }

  async addComment(segmentId: string, input: ContentEditorSegmentCommentInput) {
    const addComment = this.ports.review?.onAddComment;
    if (!addComment) {
      return;
    }
    const fileScopeGeneration = this.workspace.fileScopeGeneration;
    this.workspace.beginCommentPost();
    try {
      await addComment(segmentId, input);
    } catch (error) {
      if (!this.isCurrentFileScope(fileScopeGeneration)) {
        return;
      }
      this.workspace.failComment(
        error instanceof Error
          ? error.message
          : this.ports.intl.formatMessage(contentEditorEditorPanelMessages.commentPostFailed),
      );
      throw error;
    } finally {
      if (this.isCurrentFileScope(fileScopeGeneration)) {
        this.workspace.endCommentPost();
      }
    }
  }

  async resolveComment(segmentId: string, commentId: string, options?: { targetLocale?: string }) {
    const resolveComment = this.ports.review?.onResolveComment;
    if (!resolveComment) {
      return;
    }
    const fileScopeGeneration = this.workspace.fileScopeGeneration;
    this.workspace.beginCommentResolve(commentId);
    try {
      await (options?.targetLocale
        ? resolveComment(segmentId, commentId, options)
        : resolveComment(segmentId, commentId));
    } catch (error) {
      if (!this.isCurrentFileScope(fileScopeGeneration)) {
        return;
      }
      this.workspace.failComment(
        error instanceof Error
          ? error.message
          : this.ports.intl.formatMessage(contentEditorEditorPanelMessages.commentResolveFailed),
      );
      throw error;
    } finally {
      if (this.isCurrentFileScope(fileScopeGeneration)) {
        this.workspace.endCommentResolve();
      }
    }
  }

  skip(segmentId: string) {
    const visibleBeforeSkip = this.workspace.filteredQueueSegments;
    const currentIndex = visibleBeforeSkip.findIndex((segment) => segment.id === segmentId);
    const nextSegmentId = currentIndex >= 0 ? visibleBeforeSkip[currentIndex + 1]?.id : undefined;

    // Skip is session-local (no provider persistence). Keep a status override so
    // hydration cannot resurrect the row under Needs Review / other filters.
    this.workspace.setSegmentStatus(segmentId, "skipped");
    this.workspace.rememberLocalStatusOverride(segmentId, "skipped");
    this.ports.review?.onSkip?.(segmentId);

    if (this.workspace.queue.selectedSegmentId === segmentId) {
      const remaining = this.workspace.filteredQueueSegments;
      this.workspace.setSelectedSegmentId(
        nextSegmentId ?? remaining[0]?.id ?? this.workspace.queue.selectedSegmentId,
      );
    }
  }

  async bulkApprove() {
    const segmentIds = [...this.workspace.queue.checkedSegmentIds];
    if (segmentIds.length === 0 || this.workspace.bulk.isPending) return;
    const fileScopeGeneration = this.workspace.fileScopeGeneration;
    const approvesRowByRow = !this.ports.review?.onBulkApprove;
    this.workspace.bulk.begin("approve", approvesRowByRow ? segmentIds.length : 0, {
      canStop: approvesRowByRow && segmentIds.length > 1,
    });
    // Counted only when this controller approves row by row; onBulkApprove reports its own.
    let result: ContentEditorBulkApproveResult | undefined;
    try {
      if (this.ports.review?.onBulkApprove) {
        await this.ports.review.onBulkApprove(segmentIds);
        if (this.isCurrentFileScope(fileScopeGeneration)) this.workspace.clearChecked();
      } else {
        result = { approved: 0, untranslated: 0, locked: 0, failed: 0 };
        const counts = result;
        await mapWithConcurrency(segmentIds, 3, async (segmentId) => {
          if (!this.isCurrentFileScope(fileScopeGeneration)) return;
          if (this.workspace.bulk.isStopping) {
            counts.stopped = (counts.stopped ?? 0) + 1;
            return;
          }
          let segment = this.workspace.getSegmentView(segmentId);
          if (!segment) {
            this.workspace.bulk.recordCompleted();
            return;
          }
          // Skipped rows stay ticked, so the reviewer can see which ones the count means.
          if (isContentEditorSegmentReadOnly(segment)) {
            counts.locked += 1;
            this.workspace.bulk.recordCompleted();
            return;
          }
          // A row the list has not drawn yet has no text loaded: read it, or it looks untranslated.
          if (this.workspace.targetState(segmentId) === undefined) {
            try {
              await this.workspace.segmentQueries.loadTarget(segmentId);
            } catch (error) {
              if (this.isCurrentFileScope(fileScopeGeneration)) {
                counts.failed += 1;
                this.recordWriteFailure(segmentId, error);
                this.workspace.bulk.recordCompleted();
              }
              return;
            }
            if (!this.isCurrentFileScope(fileScopeGeneration)) return;
            segment = this.workspace.getSegmentView(segmentId) ?? segment;
          }
          if (segment.targetText.trim() === "") {
            counts.untranslated += 1;
            this.workspace.bulk.recordCompleted();
            return;
          }
          if (!this.workspace.beginWrite(segmentId, "approve")) {
            this.workspace.bulk.recordCompleted();
            return;
          }
          const targetText = segment.targetText;
          try {
            const status =
              (await this.ports.review?.onApprove?.(segmentId, targetText, {
                deferQueueRefresh: true,
                formatChecks: this.formatChecksFor(segmentId),
              })) ?? "reviewed";
            if (!this.isCurrentFileScope(fileScopeGeneration)) return;
            counts.approved += 1;
            const currentText = this.workspace.segments.drafts.get(segmentId)?.targetText;
            this.workspace.markSegmentSaved(segmentId, targetText, status);
            if (currentText !== undefined && currentText !== targetText)
              this.workspace.setTargetText(segmentId, currentText);
            this.workspace.toggleSegmentChecked(segmentId, false);
            if (
              this.workspace.queue.filter !== "all" &&
              !this.workspace.matchesQueueFilter(segmentId, this.workspace.queue.filter)
            ) {
              this.workspace.removeQueueSegmentIfClean(segmentId);
            }
            this.ports.onMemoryLearned?.(segmentId, segment.sourceText);
          } catch (error) {
            if (this.isCurrentFileScope(fileScopeGeneration)) {
              counts.failed += 1;
              this.recordWriteFailure(segmentId, error);
            }
          } finally {
            if (this.isCurrentFileScope(fileScopeGeneration)) {
              this.workspace.endWrite(segmentId);
              this.workspace.bulk.recordCompleted();
            }
          }
        });
      }
    } finally {
      if (this.isCurrentFileScope(fileScopeGeneration)) {
        this.workspace.bulk.end();
        if (!this.workspace.queue.segmentMeta.has(this.workspace.queue.selectedSegmentId)) {
          this.workspace.setSelectedSegmentId(this.workspace.queue.segments[0]?.id ?? "");
        }
        // Reconcile once, without extending the completed writes' busy state.
        void Promise.resolve(this.ports.review?.onBulkApproveComplete?.(result)).catch(
          () => undefined,
        );
      }
    }
  }

  async bulkSkip() {
    const segmentIds = [...this.workspace.queue.checkedSegmentIds];
    if (segmentIds.length === 0) {
      return;
    }
    const fileScopeGeneration = this.workspace.fileScopeGeneration;
    this.workspace.bulk.begin("skip");
    try {
      if (this.ports.review?.onBulkSkip) {
        await this.ports.review.onBulkSkip(segmentIds);
      } else {
        for (const segmentId of segmentIds) {
          this.skip(segmentId);
        }
      }
    } finally {
      if (this.isCurrentFileScope(fileScopeGeneration)) {
        this.workspace.bulk.end();
        this.workspace.clearChecked();
      }
    }
  }

  async bulkHide() {
    await this.bulkSetHidden(true);
  }

  async bulkUnhide() {
    await this.bulkSetHidden(false);
  }

  async setLocked(segmentIds: string[], isLocked: boolean) {
    if (segmentIds.length === 0 || !this.ports.review?.onSetLocked) {
      return;
    }

    const fileScopeGeneration = this.workspace.fileScopeGeneration;
    await this.ports.review.onSetLocked(segmentIds, isLocked);
    if (!this.isCurrentFileScope(fileScopeGeneration)) {
      return;
    }
    this.workspace.setSegmentsLocked(segmentIds, isLocked);
  }

  async bulkLock() {
    await this.bulkSetLocked(true);
  }

  async bulkUnlock() {
    await this.bulkSetLocked(false);
  }

  private bulkProgressListener(fileScopeGeneration: number): ContentEditorBulkProgressListener {
    return (completed, total) => {
      if (this.isCurrentFileScope(fileScopeGeneration)) {
        this.workspace.bulk.setProgress(completed, total);
      }
    };
  }

  private async bulkSetHidden(isHidden: boolean) {
    const segmentIds = [...this.workspace.queue.checkedSegmentIds];
    if (segmentIds.length === 0) {
      return;
    }

    const handler = isHidden ? this.ports.review?.onBulkHide : this.ports.review?.onBulkUnhide;
    if (!handler) {
      return;
    }

    const fileScopeGeneration = this.workspace.fileScopeGeneration;
    this.workspace.bulk.begin(isHidden ? "hide" : "unhide");
    try {
      await handler(segmentIds, { onProgress: this.bulkProgressListener(fileScopeGeneration) });
      if (!this.isCurrentFileScope(fileScopeGeneration)) {
        return;
      }
      this.workspace.setSegmentsHidden(segmentIds, isHidden);
      this.workspace.clearChecked();
    } catch {
      // The handler has told the person. The rows stay ticked, so they can try again.
    } finally {
      if (this.isCurrentFileScope(fileScopeGeneration)) {
        this.workspace.bulk.end();
      }
    }
  }

  async bulkApproveSource() {
    const segmentIds = [...this.workspace.queue.checkedSegmentIds];
    const handler = this.ports.review?.onBulkApproveSource;
    if (segmentIds.length === 0 || !handler) {
      return;
    }

    const fileScopeGeneration = this.workspace.fileScopeGeneration;
    this.workspace.bulk.begin("approve_source");
    try {
      await handler(segmentIds, { onProgress: this.bulkProgressListener(fileScopeGeneration) });
      if (!this.isCurrentFileScope(fileScopeGeneration)) {
        return;
      }
      this.workspace.setSegmentsSourceApproved(segmentIds);
      this.workspace.clearChecked();
    } catch {
      // The handler has told the person. The rows stay ticked, so they can try again.
    } finally {
      if (this.isCurrentFileScope(fileScopeGeneration)) {
        this.workspace.bulk.end();
      }
    }
  }

  private async bulkSetLocked(isLocked: boolean) {
    const segmentIds = [...this.workspace.queue.checkedSegmentIds];
    if (segmentIds.length === 0) {
      return;
    }

    const handler = isLocked ? this.ports.review?.onBulkLock : this.ports.review?.onBulkUnlock;
    if (!handler) {
      return;
    }

    const fileScopeGeneration = this.workspace.fileScopeGeneration;
    this.workspace.bulk.begin(isLocked ? "lock" : "unlock");
    try {
      await handler(segmentIds, { onProgress: this.bulkProgressListener(fileScopeGeneration) });
      if (!this.isCurrentFileScope(fileScopeGeneration)) {
        return;
      }
      this.workspace.setSegmentsLocked(segmentIds, isLocked);
      this.workspace.clearChecked();
    } catch {
      // The handler has told the person. The rows stay ticked, so they can try again.
    } finally {
      if (this.isCurrentFileScope(fileScopeGeneration)) {
        this.workspace.bulk.end();
      }
    }
  }
}
