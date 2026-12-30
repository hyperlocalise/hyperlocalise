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
import { compareStructural, makeAutoObservable, observableRef, observableShallow } from "mobx";

import type {
  ContentEditorFormatCheck,
  ContentEditorSegmentIntelligence,
} from "@/packages/strings/describing-strings/string-types";
import { ContentEditorAddToGlossaryStore } from "@/packages/content-editor/using-glossaries/add-to-glossary-store";
import { AiSuggestionStore } from "@/packages/content-editor/suggesting-translations/suggestion-store";

export class ContentEditorIntelligenceStore {
  formatChecks: ContentEditorFormatCheck[] = [];
  segmentFormatChecks: Record<string, ContentEditorFormatCheck[]> = {};
  fileIntelligence: ContentEditorSegmentIntelligence = { glossaryTerms: [] };
  bySegment: Record<string, ContentEditorSegmentIntelligence> = {};
  revealedAgentContextSegmentIds = new Set<string>();
  contextLoadingSegmentIds = new Set<string>();

  concordanceLoadingSegmentId: string | null = null;
  isLoadingVisualContext = false;
  isRunningFormatChecks = false;
  isValidating = false;
  formatCheckLoadingSegmentIds = new Set<string>();

  /** What is typed in the form that adds a concept to a glossary. */
  readonly addToGlossary = new ContentEditorAddToGlossaryStore();

  /** The AI suggestions people wait for, and those on screen. */
  readonly aiSuggestions = new AiSuggestionStore();

  constructor() {
    // Server snapshots and check results are replaced whole, never changed in place, so
    // only the records' keys are observable. That also lets `reconcileRecord` keep an
    // unchanged entry: a deep record would hold a converted copy, never the same object.
    makeAutoObservable(
      this,
      {
        formatChecks: observableRef,
        segmentFormatChecks: observableShallow,
        fileIntelligence: observableRef,
        bySegment: observableShallow,
        addToGlossary: false,
        aiSuggestions: false,
      },
      { autoBind: true },
    );
  }

  setFormatCheckLoading(segmentId: string, loading: boolean) {
    if (loading) {
      if (this.formatCheckLoadingSegmentIds.has(segmentId)) {
        return;
      }
      this.formatCheckLoadingSegmentIds.add(segmentId);
      return;
    }

    if (!this.formatCheckLoadingSegmentIds.has(segmentId)) {
      return;
    }

    this.formatCheckLoadingSegmentIds.delete(segmentId);
  }

  clearFormatCheckLoading() {
    if (this.formatCheckLoadingSegmentIds.size === 0) {
      return;
    }
    this.formatCheckLoadingSegmentIds = new Set();
  }

  /** Drops everything that belonged to the previous file or locale. */
  resetForFileScope() {
    this.formatChecks = [];
    this.segmentFormatChecks = {};
    this.bySegment = {};
    this.isValidating = false;
    this.aiSuggestions.reset();
    this.isRunningFormatChecks = false;
    this.isLoadingVisualContext = false;
  }

  setFileIntelligence(intelligence: ContentEditorSegmentIntelligence) {
    // Every queue page carries the same file intelligence. Keep the current object
    // while it is equal, so its readers do not re-render on each page.
    if (compareStructural(this.fileIntelligence, intelligence)) {
      return;
    }
    this.fileIntelligence = intelligence;
  }

  replaceSegments(bySegment: Record<string, ContentEditorSegmentIntelligence>) {
    this.bySegment = bySegment;
  }

  /**
   * Makes `bySegment` hold exactly `next`, writing only the entries whose value
   * changed. Readers of an unchanged row's intelligence do not re-render.
   */
  reconcileSegments(next: Record<string, ContentEditorSegmentIntelligence>) {
    reconcileRecord(this.bySegment, next);
  }

  /** Checks shown for the selected segment. */
  setSelectedChecks(checks: ContentEditorFormatCheck[]) {
    this.formatChecks = checks;
  }

  replaceSegmentChecks(segmentFormatChecks: Record<string, ContentEditorFormatCheck[]>) {
    this.segmentFormatChecks = segmentFormatChecks;
  }

  /** Makes `segmentFormatChecks` hold exactly `next`, writing only what changed. */
  reconcileSegmentChecks(next: Record<string, ContentEditorFormatCheck[]>) {
    reconcileRecord(this.segmentFormatChecks, next);
  }

  revealAgentContexts(segmentIds: Iterable<string>) {
    for (const segmentId of segmentIds) {
      this.revealedAgentContextSegmentIds.add(segmentId);
    }
  }

  setValidating(validating: boolean) {
    this.isValidating = validating;
  }

  setRunningFormatChecks(running: boolean) {
    this.isRunningFormatChecks = running;
  }

  setLoadingVisualContext(loading: boolean) {
    this.isLoadingVisualContext = loading;
  }

  beginConcordanceLoad(segmentId: string) {
    this.concordanceLoadingSegmentId = segmentId;
  }

  endConcordanceLoad(segmentId: string) {
    if (this.concordanceLoadingSegmentId === segmentId) {
      this.concordanceLoadingSegmentId = null;
    }
  }

  setChecks(segmentId: string, checks: ContentEditorFormatCheck[], isSelected: boolean) {
    this.segmentFormatChecks[segmentId] = checks;
    if (isSelected) {
      this.formatChecks = checks;
    }
  }

  setSegment(segmentId: string, intelligence: ContentEditorSegmentIntelligence) {
    this.bySegment[segmentId] = intelligence;
  }

  mergeSegment(segmentId: string, patch: Partial<ContentEditorSegmentIntelligence>) {
    const current = this.bySegment[segmentId] ?? this.fileIntelligence;
    this.setSegment(segmentId, { ...current, ...patch });
  }

  clearAgentContexts() {
    this.bySegment = Object.fromEntries(
      Object.entries(this.bySegment).map(([segmentId, intelligence]) => [
        segmentId,
        { ...intelligence, agentContext: undefined },
      ]),
    );
    this.revealedAgentContextSegmentIds = new Set();
    this.contextLoadingSegmentIds = new Set();
    this.segmentFormatChecks = Object.fromEntries(
      Object.entries(this.segmentFormatChecks).map(([segmentId, checks]) => [
        segmentId,
        checks.filter((check) => !check.id.startsWith("context-lookup-failed-")),
      ]),
    );
    this.formatChecks = this.formatChecks.filter(
      (check) => !check.id.startsWith("context-lookup-failed-"),
    );
  }

  revealAgentContext(segmentId: string) {
    this.revealedAgentContextSegmentIds.add(segmentId);
  }

  beginContextLookup(segmentId: string) {
    this.contextLoadingSegmentIds.add(segmentId);
  }

  endContextLookup(segmentId: string) {
    this.contextLoadingSegmentIds.delete(segmentId);
  }
}

/** Deletes keys missing from `next` and assigns keys whose value is not the same object. */
function reconcileRecord<T>(target: Record<string, T>, next: Record<string, T>) {
  for (const key of Object.keys(target)) {
    if (!Object.hasOwn(next, key)) {
      delete target[key];
    }
  }
  for (const [key, value] of Object.entries(next)) {
    if (target[key] !== value) {
      target[key] = value;
    }
  }
}
