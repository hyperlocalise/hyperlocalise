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
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useState } from "react";

import { withGoSvcErrorReason } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { BlindReview } from "@/packages/ai/comparing-versions/blind-review";
import type { BlindChoice, BlindPair } from "@/packages/ai/comparing-versions/eval";

import { evalQueryKeys, useEvalRunQuery } from "./eval-queries";
import { useEvalBreadcrumb } from "./use-eval-breadcrumb";

/** Load the next ones while there are still this many to compare. */
const PAIRS_LEFT = 5;

/** Two translations at a time, for a person to compare without seeing the result. */
export function BlindReviewPageContent({
  organizationSlug,
  runId,
  canOpenEval,
}: {
  organizationSlug: string;
  runId: string;
  /** Reviewers only compare. go-svc refuses them the eval itself. */
  canOpenEval: boolean;
}) {
  const queryClient = useQueryClient();
  const { client, loading } = useGoSvcClient();
  const runKey = evalQueryKeys.run(organizationSlug, runId);
  const runQuery = useEvalRunQuery(organizationSlug, runId, canOpenEval);
  const evalHref = `/org/${organizationSlug}/evals/${runId}`;
  useEvalBreadcrumb(runQuery, evalHref);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  // Choices on their way, with the look for more pairs after them.
  const [saving, setSaving] = useState(0);
  const pairsQuery = useQuery({
    // Not under the run's key: a choice changes the run, and must not load the pairs each time.
    queryKey: [...evalQueryKeys.all(organizationSlug), "pairs", runId],
    queryFn: () => client.evals.listBlindPairs(organizationSlug, runId),
    enabled: !loading,
    // What this person chose on an earlier visit must not come back.
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const left = pairsQuery.data?.pairs.filter(({ stringId }) => !chosen.has(stringId));

  async function choose({ stringId }: BlindPair, choice: BlindChoice) {
    setChosen((now) => new Set(now).add(stringId));
    setSaving((count) => count + 1);
    try {
      await withGoSvcErrorReason(
        client.evals.saveChoice(organizationSlug, runId, stringId, choice),
      );
      void queryClient.invalidateQueries({ queryKey: runKey });
      if ((left?.length ?? 0) <= PAIRS_LEFT + 1) await pairsQuery.refetch();
    } catch (error) {
      // It comes back to be compared again.
      setChosen((now) => new Set([...now].filter((id) => id !== stringId)));
      throw error;
    } finally {
      setSaving((count) => count - 1);
    }
  }

  // Only the server knows that none is left, so wait for its answer to the last choice.
  const isDone = pairsQuery.isSuccess && !pairsQuery.isFetching && saving === 0;

  return (
    <BlindReview
      pair={left?.[0] ?? (isDone ? null : undefined)}
      testSet={pairsQuery.data}
      error={pairsQuery.isError}
      onRetry={() => void pairsQuery.refetch()}
      comparedCount={chosen.size}
      onChoose={choose}
      evalLink={canOpenEval ? <OrgNavLink href={evalHref} /> : undefined}
    />
  );
}
