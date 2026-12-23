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
import { useCallback, useEffect, useRef, useState } from "react";

export const DOCUMENT_AUTOSAVE_DELAY_MS = 3_000;

export type DocumentAutosaveStatus =
  | { kind: "idle" }
  | { kind: "dirty" }
  | { kind: "saving" }
  | { kind: "saved"; at: number }
  | { kind: "error" };

/** The version of the document a draft was typed into. */
export type DocumentDraftBase = {
  /** The document before the edit, as the editor writes it. */
  content: string;
  /** The document as it was loaded. */
  opened: string;
  /** Address of the stored file, or `null` when there was none. */
  src: string | null;
};

type DocumentAutosaveDraft = {
  value: string;
  failed: boolean;
  /** Kept with the draft: restored over a newer version, it must not look based on that one. */
  base?: DocumentDraftBase;
};

const documentAutosaveDrafts = new Map<string, DocumentAutosaveDraft>();

export function peekDocumentAutosaveDraft(id: string) {
  return documentAutosaveDrafts.get(id);
}

export function forgetDocumentAutosaveDraft(id: string | undefined) {
  if (!id) return;
  documentAutosaveDrafts.delete(id);
}

function rememberDocumentAutosaveDraft(id: string | undefined, draft: DocumentAutosaveDraft) {
  if (!id) return;
  documentAutosaveDrafts.set(id, draft);
}

const runningSaves = new Map<string, Set<Promise<void>>>();

function trackDocumentSave(id: string | undefined, saving: Promise<void>) {
  if (!id) return saving;
  const saves = runningSaves.get(id) ?? new Set();
  runningSaves.set(id, saves.add(saving));
  return saving.finally(() => {
    saves.delete(saving);
    if (saves.size === 0 && runningSaves.get(id) === saves) runningSaves.delete(id);
  });
}

/**
 * Waits for the saves an editor left running, for example when it started again halfway through
 * one. Load the document and read its draft afterwards.
 */
export async function settleDocumentAutosave(id: string) {
  const saves = runningSaves.get(id);
  if (saves) await Promise.allSettled(saves);
}

/** Drop a draft only when this save stored that same snapshot. */
function forgetSavedDocumentAutosaveDraft(id: string | undefined, saved: string) {
  if (id && peekDocumentAutosaveDraft(id)?.value === saved) {
    forgetDocumentAutosaveDraft(id);
  }
}

/**
 * Saves `value` after it stops changing, one save at a time. Edits made while
 * a save is running queue exactly one follow-up save of the latest value.
 * A failed save stops automatic retries until `retry` or `saveNow`.
 */
export function useDocumentAutosave({
  id,
  value,
  baseline,
  save,
  enabled = true,
  delayMs = DOCUMENT_AUTOSAVE_DELAY_MS,
  restoreError = false,
  onAbandonedSaveError,
  draftBase,
}: {
  /** Survives in-app navigation so a failed background save can be retried. */
  id?: string;
  value: string;
  /** Last value known to be stored. `null` while the document is loading. */
  baseline: string | null;
  /** `saved` is the last value known to be stored. */
  save: (value: string, saved: string) => Promise<void>;
  enabled?: boolean;
  delayMs?: number;
  /** Show Retry when remounting a document whose last save failed. */
  restoreError?: boolean;
  onAbandonedSaveError?: () => void;
  /** What an unsaved draft started from, given the last value known to be stored. */
  draftBase?: (saved: string) => DocumentDraftBase;
}) {
  const [status, setStatus] = useState<DocumentAutosaveStatus>(() =>
    restoreError ? { kind: "error" } : { kind: "idle" },
  );
  const savedValueRef = useRef<string | null>(baseline);
  const latestValueRef = useRef(value);
  const saveRef = useRef(save);
  const idRef = useRef(id);
  const draftBaseRef = useRef(draftBase);
  const inFlightRef = useRef(false);
  const pendingRef = useRef(false);
  const failedRef = useRef(restoreError);
  const restoredErrorRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onAbandonedSaveErrorRef = useRef(onAbandonedSaveError);
  latestValueRef.current = value;
  saveRef.current = save;
  idRef.current = id;
  draftBaseRef.current = draftBase;
  onAbandonedSaveErrorRef.current = onAbandonedSaveError;

  useEffect(() => {
    savedValueRef.current = baseline;
    if (baseline === null) {
      restoredErrorRef.current = false;
      failedRef.current = false;
      setStatus({ kind: "idle" });
      return;
    }
    if (!restoredErrorRef.current && restoreError) {
      restoredErrorRef.current = true;
      failedRef.current = true;
      setStatus({ kind: "error" });
      return;
    }
    failedRef.current = false;
    setStatus({ kind: "idle" });
  }, [baseline, restoreError]);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const isUnmountedRef = useRef(false);

  const runSave = useCallback(async () => {
    clearTimer();
    if (savedValueRef.current === null) {
      return;
    }
    if (inFlightRef.current) {
      pendingRef.current = true;
      return;
    }
    const next = latestValueRef.current;
    const saved = savedValueRef.current;
    if (next === saved) {
      return;
    }
    inFlightRef.current = true;
    failedRef.current = false;
    setStatus({ kind: "saving" });
    try {
      await saveRef.current(next, saved);
      savedValueRef.current = next;
      forgetSavedDocumentAutosaveDraft(idRef.current, next);
      setStatus(
        latestValueRef.current === next ? { kind: "saved", at: Date.now() } : { kind: "dirty" },
      );
    } catch {
      failedRef.current = true;
      pendingRef.current = false;
      rememberDocumentAutosaveDraft(idRef.current, {
        value: latestValueRef.current,
        failed: true,
        base: draftBaseRef.current?.(saved),
      });
      setStatus({ kind: "error" });
      if (isUnmountedRef.current) {
        onAbandonedSaveErrorRef.current?.();
      }
    } finally {
      inFlightRef.current = false;
    }
    if (pendingRef.current) {
      pendingRef.current = false;
      await runSave();
    }
  }, []);
  const flush = useCallback(() => trackDocumentSave(idRef.current, runSave()), [runSave]);

  useEffect(() => {
    if (savedValueRef.current === null) {
      // Still loading. The draft, if any, is what the editor is about to show.
      return;
    }
    if (value === savedValueRef.current) {
      forgetDocumentAutosaveDraft(id);
      return;
    }
    rememberDocumentAutosaveDraft(id, {
      value,
      failed: failedRef.current,
      base: draftBaseRef.current?.(savedValueRef.current),
    });
    if (!inFlightRef.current && !failedRef.current) {
      setStatus({ kind: "dirty" });
    }
    if (!enabled || failedRef.current) {
      return;
    }
    clearTimer();
    timerRef.current = setTimeout(() => void flush(), delayMs);
    return clearTimer;
  }, [delayMs, enabled, flush, id, value]);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        void flush();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [enabled, flush]);

  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  useEffect(() => {
    isUnmountedRef.current = false;
    return () => {
      isUnmountedRef.current = true;
      const next = latestValueRef.current;
      const saved = savedValueRef.current;
      if (!enabledRef.current || saved === null || next === saved) {
        return;
      }
      rememberDocumentAutosaveDraft(idRef.current, {
        value: next,
        failed: failedRef.current,
        base: draftBaseRef.current?.(saved),
      });
      if (failedRef.current) {
        return;
      }
      // A save already running is followed by one more, which does nothing if it stored this text.
      void flush();
    };
  }, [flush]);

  const hasUnsavedChanges = savedValueRef.current !== null && value !== savedValueRef.current;

  useEffect(() => {
    if (!hasUnsavedChanges) {
      return;
    }
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [hasUnsavedChanges]);

  return {
    status,
    hasUnsavedChanges,
    saveNow: flush,
    retry: flush,
  };
}
