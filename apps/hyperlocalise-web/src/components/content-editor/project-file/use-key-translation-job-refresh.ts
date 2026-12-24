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
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";

import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import { livePollInterval, useProjectStatusChanges } from "@/lib/harmonia/use-project-status";

import type { FollowedKeyTranslationJob } from "./key-translation-job-toast";
import { invalidateContentEditorTargets } from "./live-sync/content-editor-live-registry";
import { syncContentEditorQueuesAfterChange } from "./queue-sync/content-editor-queue-sync";

/** As often as the job page polls a running job, without live sync. */
const KEY_TRANSLATION_JOB_POLL_INTERVAL_MS = 3000;
/**
 * How often a running job may make an open list read its loaded pages again. Text and status
 * reload on every poll through the strings' own queries; only a filtered or grouped list needs
 * its pages, and once more when the job ends.
 */
export const KEY_TRANSLATION_JOB_QUEUE_REFRESH_MS = 15_000;

const activeJobStatuses = new Set(["queued", "running"]);

/**
 * Brings the project's strings up to date after a change the editor did not make itself: the
 * strings on screen reload, open lists update their rows in place, and lists cached for other
 * filters or tasks load fresh when opened again.
 */
export function invalidateProjectContentEditorData(
  queryClient: ReturnType<typeof useQueryClient>,
  organizationSlug: string,
  projectId: string,
  options?: { throttleMs?: number; maybeChangedSegmentIds?: readonly string[] },
) {
  return Promise.all([
    syncContentEditorQueuesAfterChange(
      queryClient,
      { organizationSlug, projectId },
      { throttleMs: options?.throttleMs, maybeChangedSegmentIds: options?.maybeChangedSegmentIds },
    ),
    invalidateContentEditorTargets(queryClient, { organizationSlug, projectId }),
  ]);
}

/**
 * Follows AI translation jobs started from the editor: while one runs, the editor's strings
 * reload after each change to it, so translations appear batch by batch, and once more when it ends.
 */
export function useKeyTranslationJobRefresh(input: {
  organizationSlug: string;
  projectId: string;
  goSvcClient: GoSvcClient | null | undefined;
  /** Called once for each job, when it has ended in any way. */
  onJobEnded?: (jobId: string, job: FollowedKeyTranslationJob) => void;
}) {
  const { organizationSlug, projectId, goSvcClient } = input;
  const onJobEndedRef = useRef(input.onJobEnded);
  onJobEndedRef.current = input.onJobEnded;
  const queryClient = useQueryClient();
  const [jobIds, setJobIds] = useState<string[]>([]);
  // The strings each job translates, as the editor names them.
  const jobSegmentIdsRef = useRef(new Map<string, readonly string[]>());

  const [isLive, setIsLive] = useState(false);
  useProjectStatusChanges({
    projectId,
    kind: "jobs",
    ids: jobIds,
    enabled: Boolean(goSvcClient) && jobIds.length > 0,
    onChange: (changedIds) => {
      for (const jobId of changedIds)
        void queryClient.invalidateQueries({
          queryKey: ["content-editor-key-translation-job", organizationSlug, jobId],
        });
    },
    onLive: setIsLive,
  });

  const jobs = useQueries({
    queries: jobIds.map((jobId) => ({
      queryKey: ["content-editor-key-translation-job", organizationSlug, jobId],
      queryFn: async () =>
        (await goSvcClient!.job.get<FollowedKeyTranslationJob>(organizationSlug, jobId)).job,
      enabled: Boolean(goSvcClient),
      staleTime: 0,
      refetchInterval: (query: { state: { status: string } }) =>
        livePollInterval(isLive, query, KEY_TRANSLATION_JOB_POLL_INTERVAL_MS),
    })),
  });

  // The answered jobs by id, read when a poll answers; `jobs` is a new array every render.
  const answeredRef = useRef(new Map<string, FollowedKeyTranslationJob>());
  answeredRef.current = new Map(
    jobIds.flatMap((jobId, index) => {
      const job = jobs[index]?.data;
      return job ? [[jobId, job] as const] : [];
    }),
  );
  // Changes once per poll answer, so each answer reloads the strings once.
  const pollSignature = jobs.map((job) => job.dataUpdatedAt).join(",");
  const anyAnswered = jobs.some((job) => job.dataUpdatedAt > 0);
  useEffect(() => {
    if (!anyAnswered) return;
    const ended = [...answeredRef.current].filter(([, job]) => !activeJobStatuses.has(job.status));
    const finished = ended.map(([jobId]) => jobId);
    // A job's strings may have left a filtered list since its last page, between the list's full
    // reads: its next page starts earlier by those, so the rows after them are not skipped.
    const maybeChangedSegmentIds = [...answeredRef.current.keys()].flatMap(
      (jobId) => jobSegmentIdsRef.current.get(jobId) ?? [],
    );
    // A job that just ended reads every open list once; a running one at most every so often.
    void invalidateProjectContentEditorData(queryClient, organizationSlug, projectId, {
      throttleMs: finished.length > 0 ? 0 : KEY_TRANSLATION_JOB_QUEUE_REFRESH_MS,
      maybeChangedSegmentIds,
    });
    if (finished.length > 0) {
      for (const [jobId, job] of ended) {
        jobSegmentIdsRef.current.delete(jobId);
        onJobEndedRef.current?.(jobId, job);
      }
      setJobIds((current) => current.filter((jobId) => !finished.includes(jobId)));
    }
  }, [anyAnswered, organizationSlug, pollSignature, projectId, queryClient]);

  return useCallback((jobId: string, segmentIds: readonly string[] = []) => {
    jobSegmentIdsRef.current.set(jobId, segmentIds);
    setJobIds((current) => (current.includes(jobId) ? current : [...current, jobId]));
  }, []);
}
