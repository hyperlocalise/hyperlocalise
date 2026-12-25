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
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { FormattedMessage } from "react-intl";
import type { InferResponseType } from "hono/client";

import type {
  JobCostEstimateJob,
  JobCostEstimatePart,
} from "@/api/routes/project/job-cost-estimate.schema";
import type { AiCost } from "@/components/ui/ai-cost";
import { Estimate, NumberSource } from "@/components/ui/estimate";
import { Language } from "@/components/ui/language";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { PopoverTitle } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Text } from "@/components/ui/typography";
import { apiClient } from "@/lib/api-client-instance";
import { buildAvailablePlansHref } from "@/lib/billing/plan-usage";

import { jobCostMessages as m } from "./job-cost.messages";

export type { JobCostEstimateJob, JobCostEstimatePart };

/** Long enough that ticking several languages asks once. */
const ESTIMATE_DELAY_MS = 400;
const USD = { style: "currency", currency: "USD" } as const;

type JobCostEstimateResult = InferResponseType<
  (typeof apiClient.api.orgs)[":organizationSlug"]["projects"][":projectId"]["job-cost-estimates"]["$post"],
  200
>["estimate"];

/**
 * What the jobs cost and the AI credit left, for `aiCost` of a `FormDialog`. It asks once people
 * stop changing the jobs. Null while there is nothing to run.
 */
export function useJobCost({
  organizationSlug,
  projectId,
  parts,
  ownKeys,
}: {
  organizationSlug: string;
  projectId: string;
  /** The jobs by the model they run on, without those on the workspace's own keys. */
  parts: JobCostEstimatePart[];
  /** The languages that run on the workspace's own keys, and the names of the keys' providers. */
  ownKeys: { providers: string[]; languages: number };
}): AiCost | null {
  // Callers build the list on every render, so its content is what says it changed.
  const current = JSON.stringify(parts);
  const [asked, setAsked] = useState(current);
  useEffect(() => {
    const timer = setTimeout(() => setAsked(current), ESTIMATE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [current]);
  const query = useQuery({
    queryKey: ["job-cost-estimate", organizationSlug, projectId, asked],
    queryFn: async () => {
      const response = await apiClient.api.orgs[":organizationSlug"].projects[":projectId"][
        "job-cost-estimates"
      ].$post({
        param: { organizationSlug, projectId },
        json: { parts: JSON.parse(asked) as JobCostEstimatePart[] },
      });
      if (!response.ok) throw new Error("job_cost_estimate_failed");
      return (await response.json()).estimate;
    },
    enabled: asked !== "[]",
    placeholderData: keepPreviousData,
    // Jobs that ran since the dialog was last open used some of the credit.
    refetchOnMount: "always",
  });

  if (parts.length === 0) {
    return ownKeys.languages > 0 ? { state: "own_key", providers: ownKeys.providers } : null;
  }
  // The last answer stays, dimmed, until the one for the current choice is in.
  const outdated = asked !== current || query.isPlaceholderData;
  if (query.isError && !outdated) {
    return { state: "failed", onRetry: () => void query.refetch() };
  }
  const estimate = query.data;
  if (!estimate) return { state: "loading" };
  const { amounts, credit, canChangePlan } = estimate;
  return {
    state: "ready",
    costUsd: amounts ? amounts.costUsd : undefined,
    credit: credit && {
      ...credit,
      leftUsd: amounts?.leftUsd,
      grantedUsd: amounts?.grantedUsd,
      changePlanHref: canChangePlan ? buildAvailablePlansHref(organizationSlug) : undefined,
    },
    details: amounts ? (
      <JobCostDetails
        estimate={estimate}
        // The CLI swaps the tags in a file for longer placeholders, which the counts can't see.
        hasFiles={parts.some(({ jobs }) => jobs.some((job) => job.type === "file"))}
        ownKeyLanguages={ownKeys.languages}
      />
    ) : undefined,
    outdated,
  };
}

function sourceMessage(basis: JobCostEstimateResult["basis"]) {
  if (basis.length > 1) return m.fromBoth;
  return basis[0] === "engine_price" ? m.fromPrice : m.fromPast;
}

/** What the cost is made of, what stays after it, and what can change it. */
function JobCostDetails({
  estimate,
  hasFiles,
  ownKeyLanguages,
}: {
  estimate: JobCostEstimateResult;
  hasFiles: boolean;
  ownKeyLanguages: number;
}) {
  const { languages, amounts, basis, memory, uncountedFiles } = estimate;
  const words = languages.reduce((sum, language) => sum + language.words, 0);
  const characters = languages.reduce((sum, language) => sum + language.characters, 0);
  const costUsd = amounts?.costUsd ?? null;
  const left = amounts?.leftUsd ?? null;
  const unpriced = languages.some((language) => language.costUsd === null);
  return (
    <Rows spacing="2u">
      <PopoverTitle>
        <FormattedMessage {...m.title} />
      </PopoverTitle>
      {languages.length > 0 ? (
        <ScrollArea maxHeight="small" overscroll="contain">
          <Rows spacing="1u">
            {languages.map((language) => (
              <Row key={language.locale} spacing="3u" alignX="spaceBetween" alignY="center">
                <Language locale={language.locale} />
                <Text tagName="span" size="small" numeric="tabular">
                  <FormattedMessage {...m.words} values={{ words: language.words }} />
                  {language.costUsd === null ? null : (
                    <>
                      {" · "}
                      <Estimate value={language.costUsd} precision="exact" format={USD} />
                    </>
                  )}
                </Text>
              </Row>
            ))}
          </Rows>
        </ScrollArea>
      ) : null}
      {costUsd !== null && left !== null && costUsd <= left ? (
        <>
          <Separator />
          <Row spacing="3u" alignX="spaceBetween" alignY="center">
            <Text tagName="span" size="small" weight="medium">
              <FormattedMessage {...m.leftAfter} />
            </Text>
            <Text tagName="span" size="small" weight="medium">
              <Estimate value={left - costUsd} precision="exact" format={USD} />
            </Text>
          </Row>
        </>
      ) : null}
      <Rows spacing="1u">
        {languages.length > 0 ? (
          <Text size="small" tone="subtle">
            <FormattedMessage
              {...m.size}
              values={{
                words: <FormattedMessage {...m.words} values={{ words }} />,
                characters: <FormattedMessage {...m.characters} values={{ characters }} />,
              }}
            />
          </Text>
        ) : null}
        {uncountedFiles > 0 ? (
          <Text size="small" tone="subtle">
            <FormattedMessage {...m.uncounted} values={{ count: uncountedFiles }} />
          </Text>
        ) : null}
        {memory === "ignored" || languages.length === 0 ? null : (
          <Text size="small" tone="subtle">
            <FormattedMessage {...(memory === "excluded" ? m.memory : m.memoryUnchecked)} />
          </Text>
        )}
        {hasFiles && basis.includes("engine_price") ? (
          <Text size="small" tone="subtle">
            <FormattedMessage {...m.markup} />
          </Text>
        ) : null}
        {ownKeyLanguages > 0 ? (
          <Text size="small" tone="subtle">
            <FormattedMessage {...m.ownKeys} values={{ count: ownKeyLanguages }} />
          </Text>
        ) : null}
        {unpriced ? (
          <Text size="small" tone="subtle">
            <FormattedMessage {...m.noPrice} />
          </Text>
        ) : null}
      </Rows>
      {basis.length > 0 ? (
        <NumberSource kind="estimated">
          <FormattedMessage {...sourceMessage(basis)} />
        </NumberSource>
      ) : null}
    </Rows>
  );
}
