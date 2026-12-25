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
import { reaction, type IReactionDisposer } from "mobx";

import { findSegmentIdByKeyOrIdInQueue } from "@/components/content-editor/queue/content-editor-queue-filter";
import type { ContentEditorWorkspaceNavigation } from "@/components/content-editor/shared/dependencies";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";

import type { ContentEditorWorkspaceOrchestrator } from "../content-editor-workspace-orchestrator";

type QueueRow = Pick<ContentEditorSegment, "id" | "key">;

function getSegmentQueueIndex(segments: QueueRow[], segmentIdOrKey: string) {
  const resolvedId = findSegmentIdByKeyOrIdInQueue(segments, segmentIdOrKey) ?? segmentIdOrKey;
  return segments.findIndex((segment) => segment.id === resolvedId);
}

export function getAdjacentSegmentId(segments: QueueRow[], currentId: string, direction: -1 | 1) {
  const currentIndex = getSegmentQueueIndex(segments, currentId);
  if (currentIndex < 0) {
    return segments[0]?.id;
  }

  const nextIndex = currentIndex + direction;
  if (nextIndex < 0 || nextIndex >= segments.length) {
    return undefined;
  }

  return segments[nextIndex]?.id;
}

export function findAdjacentSegmentIdMatching(
  segments: QueueRow[],
  currentId: string,
  direction: -1 | 1,
  matches: (segmentId: string) => boolean,
) {
  const currentIndex = getSegmentQueueIndex(segments, currentId);
  for (
    let index = currentIndex + direction;
    index >= 0 && index < segments.length;
    index += direction
  ) {
    const segmentId = segments[index]?.id;
    if (segmentId && matches(segmentId)) {
      return segmentId;
    }
  }

  return undefined;
}

/**
 * How many rows past the loaded ones Next untranslated reads to reach its string. Rows load a
 * page at a time and stay in the browser, so a string further down than this is reported.
 */
export const NEXT_UNTRANSLATED_MAX_ROWS = 1_000;

/** The next untranslated string below the loaded rows, as the server found it. */
export interface NextUntranslatedLookup {
  segmentId: string;
  /** How many rows to load to reach it, itself included. */
  rowsAhead: number;
}

/** Why Next untranslated did not move. */
export type NextUntranslatedMiss =
  | { reason: "none" }
  | { reason: "too_far"; rowsAhead: number }
  /** The server could not say where the next one is, and none was in the rows read. */
  | { reason: "not_reached"; rowsRead: number };

/** A Next untranslated that found none among the loaded rows. */
interface PendingUntranslated {
  fromSegmentId: string;
  /** Waiting for the server to say where the next untranslated string is. */
  isLookingUp: boolean;
  foundSegmentId: string | null;
  startCount: number;
  /**
   * The loaded row count when it asked for the page it is waiting for; null when it has not
   * asked yet, or the loader was busy and it must ask again.
   */
  requestedAtCount: number | null;
}

export interface ContentEditorNavigationControllerPorts {
  /**
   * Names the queue's file, sort, search and filters. When it changes, a pending Next or Next
   * untranslated is dropped: what it waits for is about another list.
   */
  queueIdentity?: string;
  /** When true, Next at the loaded-page boundary should fetch more queue rows. */
  hasMoreQueue: boolean;
  onLoadMoreQueue?: () => boolean | void;
  /**
   * Finds the next untranslated string below the loaded rows without loading them; null when
   * there is none. Returns undefined when the queue's server cannot look it up.
   */
  findNextUntranslated?: () => Promise<NextUntranslatedLookup | null> | undefined;
  onNextUntranslatedMissed?: (miss: NextUntranslatedMiss) => void;
  /** Host callbacks run after the workspace moved the selection. */
  navigation?: Partial<ContentEditorWorkspaceNavigation>;
}

/** Workspace surface the navigation controller may read and change. */
export type ContentEditorNavigationWorkspace = Pick<
  ContentEditorWorkspaceOrchestrator,
  | "filteredQueueSegments"
  | "findSegmentIdByKeyOrId"
  | "matchesQueueFilter"
  | "queue"
  | "setSelectedSegmentId"
>;

/**
 * Moves the selection through the visible queue. When Next reaches the end of the loaded
 * page it asks for more rows and advances once they arrive.
 */
export class ContentEditorNavigationController {
  private ports: ContentEditorNavigationControllerPorts;
  private pendingAdvanceFromSegmentId: string | null = null;
  private pendingUntranslated: PendingUntranslated | null = null;
  private visibleSegmentsDisposer?: IReactionDisposer;

  constructor(
    private readonly workspace: ContentEditorNavigationWorkspace,
    ports: ContentEditorNavigationControllerPorts,
  ) {
    this.ports = ports;
  }

  configure(ports: ContentEditorNavigationControllerPorts) {
    if (ports.queueIdentity !== this.ports.queueIdentity) {
      this.clearPending();
    }
    this.ports = ports;
    this.resolvePendingAdvance();
    this.resolvePendingUntranslated();
  }

  start() {
    this.visibleSegmentsDisposer?.();
    this.visibleSegmentsDisposer = reaction(
      () => this.visibleSegments(),
      () => {
        this.resolvePendingAdvance();
        this.resolvePendingUntranslated();
      },
    );
  }

  dispose() {
    this.visibleSegmentsDisposer?.();
    this.visibleSegmentsDisposer = undefined;
    this.clearPending();
  }

  invalidateFileScope() {
    this.clearPending();
  }

  /** A filter change re-orders the queue, so a pending Next no longer has a meaningful target. */
  cancelPendingAdvance() {
    this.clearPending();
  }

  private clearPending() {
    this.pendingAdvanceFromSegmentId = null;
    this.pendingUntranslated = null;
  }

  selectSegment(segmentIdOrKey: string) {
    const segmentId = this.resolve(segmentIdOrKey);
    if (segmentId === this.resolve(this.workspace.queue.selectedSegmentId)) {
      return;
    }

    this.clearPending();
    this.workspace.setSelectedSegmentId(segmentId);
    this.ports.navigation?.onSelectSegment?.(segmentIdOrKey);
  }

  previous() {
    this.clearPending();
    const previousId = getAdjacentSegmentId(
      this.visibleSegments(),
      this.workspace.queue.selectedSegmentId,
      -1,
    );
    if (previousId) {
      this.workspace.setSelectedSegmentId(previousId);
    }
    this.ports.navigation?.onPreviousSegment?.();
  }

  next() {
    const currentId = this.workspace.queue.selectedSegmentId;
    const nextId = getAdjacentSegmentId(this.visibleSegments(), currentId, 1);
    this.pendingUntranslated = null;
    if (nextId) {
      this.pendingAdvanceFromSegmentId = null;
      this.workspace.setSelectedSegmentId(nextId);
      this.ports.navigation?.onNextSegment?.();
      return;
    }

    const { hasMoreQueue, onLoadMoreQueue } = this.ports;
    if (hasMoreQueue && onLoadMoreQueue) {
      this.pendingAdvanceFromSegmentId = currentId;
      onLoadMoreQueue();
      // Sync loaders (tests / already-buffered pages) can populate the store
      // before the visible-segments reaction runs.
      this.resolvePendingAdvance();
    }
    this.ports.navigation?.onNextSegment?.();
  }

  previousUntranslated() {
    this.selectAdjacentUntranslated(-1);
  }

  nextUntranslated() {
    this.selectAdjacentUntranslated(1);
  }

  private selectAdjacentUntranslated(direction: -1 | 1) {
    const fromId = this.workspace.queue.selectedSegmentId;
    if (
      direction === 1 &&
      this.pendingUntranslated?.isLookingUp &&
      this.pendingUntranslated.fromSegmentId === fromId
    ) {
      return; // A held or repeated shortcut waits for the lookup already running.
    }
    this.clearPending();
    const targetId = this.findUntranslated(fromId, direction);
    if (!targetId) {
      // None among the loaded rows: going down, look for one further on.
      if (direction === 1) {
        this.startPendingUntranslated(fromId);
      }
      return;
    }

    this.workspace.setSelectedSegmentId(targetId);
    if (direction === 1) {
      this.ports.navigation?.onNextSegment?.();
    } else {
      this.ports.navigation?.onPreviousSegment?.();
    }
  }

  private findUntranslated(fromId: string, direction: -1 | 1) {
    return findAdjacentSegmentIdMatching(this.visibleSegments(), fromId, direction, (segmentId) =>
      this.workspace.matchesQueueFilter(segmentId, "untranslated"),
    );
  }

  private startPendingUntranslated(fromSegmentId: string) {
    const { hasMoreQueue, onLoadMoreQueue, findNextUntranslated } = this.ports;
    if (!hasMoreQueue || !onLoadMoreQueue) {
      this.ports.onNextUntranslatedMissed?.({ reason: "none" });
      return;
    }

    const lookup = findNextUntranslated?.();
    const pending: PendingUntranslated = {
      fromSegmentId,
      isLookingUp: Boolean(lookup),
      foundSegmentId: null,
      startCount: this.visibleSegments().length,
      requestedAtCount: null,
    };
    this.pendingUntranslated = pending;
    if (!lookup) {
      this.resolvePendingUntranslated();
      return;
    }

    void lookup.then(
      (found) => this.applyUntranslatedLookup(pending, found),
      // Without an answer, read pages to look for one, up to the limit.
      () => this.applyUntranslatedLookup(pending, undefined),
    );
  }

  private applyUntranslatedLookup(
    pending: PendingUntranslated,
    found: NextUntranslatedLookup | null | undefined,
  ) {
    if (this.pendingUntranslated !== pending) {
      return;
    }
    pending.isLookingUp = false;
    if (this.hasLeft(pending.fromSegmentId)) {
      this.pendingUntranslated = null;
      return;
    }
    if (found === null) {
      this.missUntranslated({ reason: "none" });
      return;
    }
    if (found && found.rowsAhead > NEXT_UNTRANSLATED_MAX_ROWS) {
      this.missUntranslated({ reason: "too_far", rowsAhead: found.rowsAhead });
      return;
    }
    pending.foundSegmentId = found?.segmentId ?? null;
    this.resolvePendingUntranslated();
  }

  /**
   * Moves a pending Next untranslated once a loaded page holds an untranslated string, or asks
   * for the next page. It gives up at the end of the queue, after NEXT_UNTRANSLATED_MAX_ROWS
   * rows, or when the person moved on.
   */
  private resolvePendingUntranslated() {
    const pending = this.pendingUntranslated;
    if (!pending || pending.isLookingUp) {
      return;
    }
    const { fromSegmentId, foundSegmentId } = pending;
    if (this.hasLeft(fromSegmentId)) {
      this.pendingUntranslated = null;
      return;
    }

    const visibleSegments = this.visibleSegments();
    const targetId =
      this.findUntranslated(fromSegmentId, 1) ??
      visibleSegments.find((segment) => segment.id === foundSegmentId)?.id;
    if (targetId) {
      this.pendingUntranslated = null;
      this.workspace.setSelectedSegmentId(targetId);
      this.ports.navigation?.onNextSegment?.();
      return;
    }

    const { hasMoreQueue, onLoadMoreQueue } = this.ports;
    if (!hasMoreQueue || !onLoadMoreQueue) {
      this.missUntranslated({ reason: "none" });
      return;
    }
    const loadedCount = visibleSegments.length;
    if (pending.requestedAtCount === loadedCount) {
      return; // The page asked for has not arrived yet.
    }
    const rowsRead = loadedCount - pending.startCount;
    if (rowsRead >= NEXT_UNTRANSLATED_MAX_ROWS) {
      this.missUntranslated({ reason: "not_reached", rowsRead });
      return;
    }
    // A loader that is already busy answers false: ask again when the ports or rows change.
    const started = onLoadMoreQueue() !== false;
    if (this.pendingUntranslated === pending) {
      pending.requestedAtCount = started ? loadedCount : null;
    }
  }

  private missUntranslated(miss: NextUntranslatedMiss) {
    this.pendingUntranslated = null;
    this.ports.onNextUntranslatedMissed?.(miss);
  }

  private hasLeft(segmentId: string) {
    return this.resolve(this.workspace.queue.selectedSegmentId) !== this.resolve(segmentId);
  }

  private resolvePendingAdvance() {
    const fromId = this.pendingAdvanceFromSegmentId;
    if (!fromId) {
      return;
    }

    const nextId = getAdjacentSegmentId(this.visibleSegments(), fromId, 1);
    if (nextId) {
      this.pendingAdvanceFromSegmentId = null;
      if (this.resolve(this.workspace.queue.selectedSegmentId) === this.resolve(fromId)) {
        this.workspace.setSelectedSegmentId(nextId);
      }
      return;
    }

    if (!this.ports.hasMoreQueue) {
      this.pendingAdvanceFromSegmentId = null;
    }
  }

  private visibleSegments() {
    return this.workspace.filteredQueueSegments;
  }

  private resolve(segmentIdOrKey: string) {
    return this.workspace.findSegmentIdByKeyOrId(segmentIdOrKey) ?? segmentIdOrKey;
  }
}
