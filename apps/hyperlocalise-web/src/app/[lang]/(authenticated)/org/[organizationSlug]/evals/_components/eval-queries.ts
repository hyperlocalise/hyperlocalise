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
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";

import type { EvalRunParts } from "@/lib/go-svc/go-svc-evals-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  isEvalWorking,
  type EvalRun,
  type EvalStringFilter,
  type NamedEvalRun,
} from "@/packages/ai/comparing-versions/eval";

export const evalQueryKeys = {
  all: (organizationSlug: string) => ["evals", organizationSlug] as const,
  runs: (organizationSlug: string) => ["evals", organizationSlug, "runs"] as const,
  run: (organizationSlug: string, runId: string) =>
    ["evals", organizationSlug, "run", runId] as const,
  batch: (organizationSlug: string, batchId: string) =>
    ["evals", organizationSlug, "batch", batchId] as const,
};

/** How often a page asks how far an eval is. */
const REPORT_REFRESH_MS = 3_000;
const LIST_REFRESH_MS = 10_000;

/** Puts the names to runs. go-svc sends every version and test set that a run is about. */
export function nameEvalRuns(
  runs: readonly EvalRun[],
  { versions, testSets }: EvalRunParts,
): NamedEvalRun[] {
  const versionsById = new Map(versions.map((version) => [version.id, version]));
  const testSetsById = new Map(testSets.map((testSet) => [testSet.id, testSet]));
  return runs.flatMap((run) => {
    const baseline = versionsById.get(run.baselineVersionId);
    const candidate = versionsById.get(run.candidateVersionId);
    const testSet = testSetsById.get(run.testSetId);
    return baseline && candidate && testSet ? [{ run, baseline, candidate, testSet }] : [];
  });
}

export function useEvalRunsQuery(organizationSlug: string) {
  const { client, loading } = useGoSvcClient();
  return useQuery({
    queryKey: evalQueryKeys.runs(organizationSlug),
    queryFn: async () => {
      const { runs, judgeChecks, ...parts } = await client.evals.listRuns(organizationSlug);
      return nameEvalRuns(runs, parts).map((named) => ({
        ...named,
        judgeCheck: judgeChecks?.[named.run.id],
      }));
    },
    enabled: !loading,
    refetchInterval: ({ state }) =>
      state.data?.some(({ run }) => isEvalWorking(run)) ? LIST_REFRESH_MS : false,
  });
}

/** The evals of several languages that were started together. */
export function useEvalBatchQuery(organizationSlug: string, batchId: string) {
  const { client, loading } = useGoSvcClient();
  return useQuery({
    queryKey: evalQueryKeys.batch(organizationSlug, batchId),
    queryFn: async () => {
      const { batch, runs, judgeChecks, ...parts } = await client.evals.getBatch(
        organizationSlug,
        batchId,
      );
      return {
        skippedLocales: batch.skippedLocales,
        evals: nameEvalRuns(runs, parts).map((named) => ({
          ...named,
          judgeCheck: judgeChecks[named.run.id],
        })),
      };
    },
    enabled: !loading,
    refetchInterval: ({ state }) =>
      state.data?.evals.some(({ run }) => isEvalWorking(run)) ? LIST_REFRESH_MS : false,
  });
}

export function useEvalRunQuery(organizationSlug: string, runId: string, enabled = true) {
  const { client, loading } = useGoSvcClient();
  return useQuery({
    queryKey: evalQueryKeys.run(organizationSlug, runId),
    queryFn: async () => {
      const { run, judgeCheck, costs, ...parts } = await client.evals.getRun(
        organizationSlug,
        runId,
      );
      const [named] = nameEvalRuns([run], parts);
      if (!named) throw new Error("eval_parts_missing");
      return { ...named, judgeCheck, costs };
    },
    enabled: enabled && !loading,
    refetchInterval: ({ state }) =>
      state.data && isEvalWorking(state.data.run) ? REPORT_REFRESH_MS : false,
  });
}

export function useEvalStringsQuery(
  organizationSlug: string,
  runId: string,
  filter: EvalStringFilter,
  enabled: boolean,
) {
  const { client, loading } = useGoSvcClient();
  return useInfiniteQuery({
    queryKey: [...evalQueryKeys.run(organizationSlug, runId), "strings", filter],
    queryFn: ({ pageParam }) =>
      client.evals.listResults(organizationSlug, runId, { winner: filter, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: ({ nextOffset }) => nextOffset,
    enabled: enabled && !loading,
  });
}
