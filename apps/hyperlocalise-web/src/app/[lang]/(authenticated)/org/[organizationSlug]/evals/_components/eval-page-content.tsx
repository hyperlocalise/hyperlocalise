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
import { useQueryClient } from "@tanstack/react-query";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useState } from "react";

import { withGoSvcErrorReason } from "@/lib/go-svc/go-svc-error";
import { saveGoSvcDownload } from "@/lib/go-svc/save-go-svc-download";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { formatModelName } from "@/lib/models/format-model-name";
import { isEvalWorking, type EvalStringFilter } from "@/packages/ai/comparing-versions/eval";
import { EvalReport } from "@/packages/ai/comparing-versions/eval-report";
import { EvalStrings } from "@/packages/ai/comparing-versions/eval-strings";

import { evalQueryKeys, useEvalRunQuery, useEvalStringsQuery } from "./eval-queries";
import { useEvalBreadcrumb } from "./use-eval-breadcrumb";
import { useWinningModel } from "./use-winning-model";
import { useWinningPrompt } from "./use-winning-prompt";

/** One eval with its result and its strings. */
export function EvalPageContent({
  organizationSlug,
  runId,
}: {
  organizationSlug: string;
  runId: string;
}) {
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();
  const [filter, setFilter] = useState<EvalStringFilter>("all");
  const runQuery = useEvalRunQuery(organizationSlug, runId);
  useEvalBreadcrumb(runQuery);
  const run = runQuery.data?.run;
  // A cancelled or failed eval still has the strings it got to.
  const hasStrings = Boolean(run && !isEvalWorking(run) && run.chunksSettled > 0);
  const stringsQuery = useEvalStringsQuery(organizationSlug, runId, filter, hasStrings);
  const winner = useWinningModel(organizationSlug, runQuery.data);
  const winningPrompt = useWinningPrompt(organizationSlug, runQuery.data);
  const reviewPath = `/org/${organizationSlug}/evals/${runId}/review`;

  return (
    <EvalReport
      loaded={runQuery.data}
      error={runQuery.isError}
      onRetry={() => void runQuery.refetch()}
      onCancel={async () => {
        await withGoSvcErrorReason(client.evals.cancelRun(organizationSlug, runId));
        await queryClient.invalidateQueries({ queryKey: evalQueryKeys.all(organizationSlug) });
      }}
      formatModel={formatModelName}
      reviewLink={<OrgNavLink href={reviewPath} />}
      winner={winner}
      winningPrompt={winningPrompt}
      languagesLink={
        run?.batchId ? (
          <OrgNavLink href={`/org/${organizationSlug}/evals/batches/${run.batchId}`} />
        ) : undefined
      }
      reviewUrl={
        typeof window === "undefined"
          ? reviewPath
          : new URL(reviewPath, window.location.origin).toString()
      }
    >
      {hasStrings && runQuery.data ? (
        <EvalStrings
          results={stringsQuery.data?.pages.flatMap(({ results }) => results)}
          testSet={runQuery.data.testSet}
          error={stringsQuery.isError && !stringsQuery.data}
          onRetry={() => void stringsQuery.refetch()}
          filter={filter}
          onFilterChange={setFilter}
          onMore={stringsQuery.hasNextPage ? () => void stringsQuery.fetchNextPage() : undefined}
          loadingMore={stringsQuery.isFetchingNextPage}
          onExport={async () =>
            saveGoSvcDownload(
              await withGoSvcErrorReason(client.evals.exportRun(organizationSlug, runId)),
              "eval.csv",
            )
          }
        />
      ) : null}
    </EvalReport>
  );
}
