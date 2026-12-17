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

import { syncContentEditorQueuesAfterChange } from "./queue-sync/content-editor-queue-sync";

/** As often as the job page polls a running job. */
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
  options?: { throttleMs?: number },
) {
  return Promise.all([
    syncContentEditorQueuesAfterChange(
      queryClient,
      { organizationSlug, projectId },
      { throttleMs: options?.throttleMs },
    ),
    queryClient.invalidateQueries({
      queryKey: ["project-file-content-editor-segment-target", organizationSlug, projectId],
    }),
  ]);
}

/**
 * Follows AI translation jobs started from the editor: while one runs, the editor's strings
 * reload after each poll, so translations appear batch by batch, and once more when it ends.
 */
export function useKeyTranslationJobRefresh(input: {
  organizationSlug: string;
  projectId: string;
  goSvcClient: GoSvcClient | null | undefined;
}) {
  const { organizationSlug, projectId, goSvcClient } = input;
  const queryClient = useQueryClient();
  const [jobIds, setJobIds] = useState<string[]>([]);

  const jobs = useQueries({
    queries: jobIds.map((jobId) => ({
      queryKey: ["content-editor-key-translation-job", organizationSlug, jobId],
      queryFn: async () =>
        (await goSvcClient!.job.get<{ status: string }>(organizationSlug, jobId)).job,
      enabled: Boolean(goSvcClient),
      staleTime: 0,
      refetchInterval: KEY_TRANSLATION_JOB_POLL_INTERVAL_MS,
    })),
  });

  // The jobs' statuses by id, read when a poll answers; `jobs` is a new array every render.
  const statusesRef = useRef(new Map<string, string>());
  statusesRef.current = new Map(
    jobIds.flatMap((jobId, index) => {
      const status = jobs[index]?.data?.status;
      return status ? [[jobId, status] as const] : [];
    }),
  );
  // Changes once per poll answer, so each answer reloads the strings once.
  const pollSignature = jobs.map((job) => job.dataUpdatedAt).join(",");
  const anyAnswered = jobs.some((job) => job.dataUpdatedAt > 0);
  useEffect(() => {
    if (!anyAnswered) return;
    const finished = [...statusesRef.current]
      .filter(([, status]) => !activeJobStatuses.has(status))
      .map(([jobId]) => jobId);
    // A job that just ended reads every open list once; a running one at most every so often.
    void invalidateProjectContentEditorData(queryClient, organizationSlug, projectId, {
      throttleMs: finished.length > 0 ? 0 : KEY_TRANSLATION_JOB_QUEUE_REFRESH_MS,
    });
    if (finished.length > 0) {
      setJobIds((current) => current.filter((jobId) => !finished.includes(jobId)));
    }
  }, [anyAnswered, organizationSlug, pollSignature, projectId, queryClient]);

  return useCallback((jobId: string) => {
    setJobIds((current) => (current.includes(jobId) ? current : [...current, jobId]));
  }, []);
}
