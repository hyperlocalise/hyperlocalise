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
import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { Row } from "@/components/ui/layout/row";
import { SelectionResultNotice, useSelectionResult } from "@/components/ui/selection-result";
import { Spinner } from "@/components/ui/spinner";

import { useFailureNotice } from "@/components/ui/failure-notice";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { replaceVisualContextScreenshotImage } from "@/lib/translation/upload-native-visual-context";
import type { ProjectScreenshotMarker } from "@/packages/screenshots/describing-screenshots/screenshot";

import { screenshotEditorMessages as messages } from "@/packages/screenshots/marking-screenshots/screenshot-editor.messages";
import { ScreenshotEditor } from "@/packages/screenshots/marking-screenshots/screenshot-editor";
import {
  matchScopeBody,
  MatchStringsDialog,
  type ProjectScreenshotKeyOption,
  type ProjectScreenshotMatchScope,
} from "@/packages/screenshots/matching-strings/match-strings-dialog";

const MATCH_POLL_MS = 3000;
// Arrow-key nudges arrive in bursts; save the box once they stop.
const MARKER_SAVE_DELAY_MS = 400;
// Every string can be bound from any file, so binds name no single source file.
const ALL_FILES_SOURCE_PATH = "*";

type TrackedRun = { processId: string; kind: "match" | "relocate" };

export const projectScreenshotDetailQueryKey = (
  organizationSlug: string,
  projectId: string,
  screenshotId: string,
) => ["project-screenshot", organizationSlug, projectId, screenshotId] as const;

async function readImageSize(file: File) {
  if (typeof createImageBitmap !== "function") return undefined;
  try {
    const bitmap = await createImageBitmap(file);
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return size;
  } catch {
    return undefined;
  }
}

/**
 * Edit mode for one screenshot: the full-screen viewer with its tags, the strings bound to
 * it, a string search, matching again and replacing the image.
 */
export function ProjectScreenshotEditMode({
  organizationSlug,
  projectId,
  screenshotId,
  files,
  onSearchKeys,
  onClose,
  onChanged,
}: {
  organizationSlug: string;
  projectId: string;
  screenshotId: string | null;
  files: string[];
  onSearchKeys: (search: string, signal: AbortSignal) => Promise<ProjectScreenshotKeyOption[]>;
  onClose: () => void;
  /** Tells the page that bindings or the image changed, so its grid can refresh. */
  onChanged: () => void;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const { show: showFailure, clear: clearFailure } = failure;
  const matchFailure = useFailureNotice();
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();
  const [markerOverrides, setMarkerOverrides] = useState<Record<string, ProjectScreenshotMarker>>(
    {},
  );
  const [busyIds, setBusyIds] = useState<Set<string>>(new Set());
  const [tracked, setTracked] = useState<TrackedRun | null>(null);
  const [isReplacing, setIsReplacing] = useState(false);
  const [matchDialogOpen, setMatchDialogOpen] = useState(false);
  const [isStartingMatch, setIsStartingMatch] = useState(false);
  /** What happened to the tags after the image was replaced. */
  const imageResult = useSelectionResult();
  const { show: showImageResult, clear: clearImageResult } = imageResult;
  const saveTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  const queryKey = projectScreenshotDetailQueryKey(organizationSlug, projectId, screenshotId ?? "");
  const detailQuery = useQuery({
    queryKey,
    enabled: Boolean(screenshotId),
    queryFn: ({ signal }) =>
      client.cat.visualContextScreenshot(organizationSlug, projectId, screenshotId ?? "", {
        signal,
      }),
  });
  const detail = screenshotId ? (detailQuery.data ?? null) : null;

  const refresh = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey });
    onChanged();
    // queryKey is rebuilt each render from these ids.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryClient, organizationSlug, projectId, screenshotId, onChanged]);

  useEffect(() => {
    const timers = saveTimers.current;
    return () => {
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
    };
  }, [screenshotId]);

  // A run this page started, or one the screenshot already had when it opened.
  const activeRun: TrackedRun | null =
    tracked ??
    (detail?.activeMatchProcess
      ? { processId: detail.activeMatchProcess.id, kind: "match" }
      : null);
  const hasActiveRun = activeRun !== null;

  const processQuery = useQuery({
    queryKey: ["project-screenshot-match", organizationSlug, projectId, activeRun?.processId],
    enabled: Boolean(activeRun),
    queryFn: ({ signal }) =>
      client.cat.visualContextMatchProcess(
        organizationSlug,
        projectId,
        activeRun?.processId ?? "",
        {
          signal,
        },
      ),
    refetchInterval: (query) => {
      const status = query.state.data?.process.status;
      return status === "completed" || status === "failed" ? false : MATCH_POLL_MS;
    },
  });
  const process = processQuery.data?.process;
  const isRunFinished = process?.status === "completed" || process?.status === "failed";

  const handledRun = useRef<string | null>(null);
  useEffect(() => {
    if (!hasActiveRun || !process || !isRunFinished || handledRun.current === process.id) return;
    handledRun.current = process.id;
    if (tracked?.processId === process.id && tracked.kind === "relocate") {
      if (process.status === "completed") {
        const missing = process.missingStringsCount ?? 0;
        const text = intl.formatMessage(messages.relocated, { missing });
        showImageResult(missing === 0 ? { title: text } : { reasons: [text] });
      } else {
        clearImageResult();
        showFailure(intl.formatMessage(messages.relocateFailed));
      }
    }
    setTracked(null);
    void refresh();
  }, [
    hasActiveRun,
    process,
    isRunFinished,
    tracked,
    intl,
    refresh,
    showFailure,
    showImageResult,
    clearImageResult,
  ]);

  const isMatching = Boolean(activeRun) && !isRunFinished;

  const setBusy = (id: string, busy: boolean) =>
    setBusyIds((current) => {
      const next = new Set(current);
      if (busy) next.add(id);
      else next.delete(id);
      return next;
    });

  const runBindingAction = async (id: string, action: () => Promise<unknown>, title: string) => {
    clearFailure();
    setBusy(id, true);
    try {
      await action();
      await refresh();
    } catch (error) {
      showFailure(title, goSvcErrorMessage(error, title));
    } finally {
      setBusy(id, false);
    }
  };

  const onCreateBinding = (
    option: ProjectScreenshotKeyOption,
    marker: ProjectScreenshotMarker | null,
  ) => {
    if (!screenshotId) return;
    clearFailure();
    void (async () => {
      try {
        await client.cat.bindVisualContextScreenshot(organizationSlug, projectId, screenshotId, {
          sourcePath: ALL_FILES_SOURCE_PATH,
          externalStringId: option.id,
          ...(marker ? { marker } : {}),
        });
        await refresh();
      } catch (error) {
        const title = intl.formatMessage(messages.bindFailed);
        showFailure(title, goSvcErrorMessage(error, title));
      }
    })();
  };

  const onUpdateMarker = (bindingId: string, marker: ProjectScreenshotMarker) => {
    if (!screenshotId) return;
    setMarkerOverrides((current) => ({ ...current, [bindingId]: marker }));
    const timers = saveTimers.current;
    const pending = timers.get(bindingId);
    if (pending) clearTimeout(pending);
    timers.set(
      bindingId,
      setTimeout(() => {
        timers.delete(bindingId);
        void (async () => {
          clearFailure();
          setBusy(bindingId, true);
          try {
            await client.cat.updateVisualContextBinding(
              organizationSlug,
              projectId,
              screenshotId,
              bindingId,
              marker,
            );
            await refresh();
          } catch (error) {
            const title = intl.formatMessage(messages.updateFailed);
            showFailure(title, goSvcErrorMessage(error, title));
          } finally {
            setBusy(bindingId, false);
            // Drop the local box unless a newer edit replaced it meanwhile.
            setMarkerOverrides((current) => {
              if (current[bindingId] !== marker) return current;
              const next = { ...current };
              delete next[bindingId];
              return next;
            });
          }
        })();
      }, MARKER_SAVE_DELAY_MS),
    );
  };

  const onRemoveBinding = (bindingId: string) => {
    if (!screenshotId) return;
    void runBindingAction(
      bindingId,
      () =>
        client.cat.unbindVisualContextScreenshot(
          organizationSlug,
          projectId,
          screenshotId,
          bindingId,
        ),
      intl.formatMessage(messages.removeFailed),
    );
  };

  const onAcceptBinding = (bindingId: string) => {
    if (!screenshotId) return;
    void runBindingAction(
      bindingId,
      () =>
        client.cat.acceptVisualContextBinding(organizationSlug, projectId, screenshotId, bindingId),
      intl.formatMessage(messages.acceptFailed),
    );
  };

  const onConfirmMatch = async (scope: ProjectScreenshotMatchScope) => {
    if (!screenshotId) return;
    matchFailure.clear();
    setIsStartingMatch(true);
    try {
      const { process: started } = await client.cat.matchVisualContextScreenshot(
        organizationSlug,
        projectId,
        screenshotId,
        matchScopeBody(scope),
      );
      setTracked({ processId: started.id, kind: "match" });
      setMatchDialogOpen(false);
      onChanged();
    } catch (error) {
      const title = intl.formatMessage(messages.matchStartFailed);
      matchFailure.show(title, goSvcErrorMessage(error, title));
    } finally {
      setIsStartingMatch(false);
    }
  };

  const onReplaceImage = (file: File) => {
    if (!screenshotId) return;
    clearFailure();
    clearImageResult();
    setIsReplacing(true);
    void (async () => {
      try {
        const dimensions = await readImageSize(file);
        const result = await replaceVisualContextScreenshotImage({
          client,
          organizationSlug,
          projectId,
          screenshotId,
          file,
          dimensions,
        });
        if (result.process) {
          setTracked({ processId: result.process.id, kind: "relocate" });
        } else {
          imageResult.show({ reasons: [intl.formatMessage(messages.replacedNoMatching)] });
        }
        await refresh();
      } catch (error) {
        const title = intl.formatMessage(messages.replaceFailed);
        showFailure(title, goSvcErrorMessage(error, title));
      } finally {
        setIsReplacing(false);
      }
    })();
  };

  return (
    <>
      <ScreenshotEditor
        open={Boolean(screenshotId)}
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
        detail={detail}
        isLoading={detailQuery.isPending}
        isError={detailQuery.isError}
        markerOverrides={markerOverrides}
        busyBindingIds={busyIds}
        onSearchKeys={onSearchKeys}
        onCreateBinding={onCreateBinding}
        onUpdateMarker={onUpdateMarker}
        onRemoveBinding={onRemoveBinding}
        onAcceptBinding={onAcceptBinding}
        failure={failure.notice}
        imageNotice={
          isMatching && activeRun?.kind === "relocate" ? (
            <Row spacing="1u" alignY="center" textSize="small">
              <Spinner size="xs" />
              <FormattedMessage {...messages.replaced} />
            </Row>
          ) : imageResult.shown ? (
            <SelectionResultNotice result={imageResult.shown} onDismiss={clearImageResult} />
          ) : null
        }
        onMatchAgain={() => {
          matchFailure.clear();
          setMatchDialogOpen(true);
        }}
        isMatching={isMatching}
        onReplaceImage={onReplaceImage}
        isReplacing={isReplacing}
      />
      {matchDialogOpen ? (
        <MatchStringsDialog
          open={matchDialogOpen}
          mode="match"
          screenshotCount={1}
          files={files}
          initialScope={{ kind: "project" }}
          isSubmitting={isStartingMatch}
          notice={matchFailure.notice}
          onSearchKeys={onSearchKeys}
          onConfirm={(scope) => void onConfirmMatch(scope)}
          onOpenChange={setMatchDialogOpen}
        />
      ) : null}
    </>
  );
}
