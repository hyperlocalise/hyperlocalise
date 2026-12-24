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
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useIntl, type IntlShape } from "react-intl";
import type { InferResponseType } from "hono/client";

import type { MachineTranslationEstimateJob } from "@/api/routes/project/machine-translation-estimate.schema";
import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/typography";
import { apiClient } from "@/lib/api-client-instance";
import type { LaraEngineId } from "@/lib/providers/lara/lara-engines";

import { engineNote } from "./engine-note";
import { modelMessages as m } from "./model-picker.messages";

export type { MachineTranslationEstimateJob };

/** Long enough that ticking several languages asks once. */
const ESTIMATE_DELAY_MS = 400;
/** The smallest amount shown; anything less reads as "under $0.01", not as free. */
const SMALLEST_SHOWN_USD = 0.01;

const MEMORY_NOTES = {
  excluded: m.estimateMemory,
  unchecked: m.estimateMemoryUnchecked,
};

type MachineTranslationEstimateResult = InferResponseType<
  (typeof apiClient.api.orgs)[":organizationSlug"]["projects"][":projectId"]["machine-translation-estimates"]["$post"],
  200
>["estimate"];

type EstimateRequest = {
  organizationSlug: string;
  projectId: string;
  engineId: LaraEngineId;
  jobs: MachineTranslationEstimateJob[];
};

/** Asks what the jobs would cost, once people stop changing them. */
function useMachineTranslationEstimate({
  organizationSlug,
  projectId,
  engineId,
  jobs,
}: EstimateRequest) {
  // Callers build the list on every render, so its content is what says it changed.
  const current = JSON.stringify(jobs);
  const [asked, setAsked] = useState(current);
  useEffect(() => {
    const timer = setTimeout(() => setAsked(current), ESTIMATE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [current]);
  const query = useQuery({
    queryKey: ["machine-translation-estimate", organizationSlug, projectId, engineId, asked],
    queryFn: async () => {
      const response = await apiClient.api.orgs[":organizationSlug"].projects[":projectId"][
        "machine-translation-estimates"
      ].$post({
        param: { organizationSlug, projectId },
        json: { engine: engineId, jobs: JSON.parse(asked) as MachineTranslationEstimateJob[] },
      });
      if (!response.ok) throw new Error("machine_translation_estimate_failed");
      return (await response.json()).estimate;
    },
    enabled: asked !== "[]",
    placeholderData: keepPreviousData,
  });
  // The last answer stays, dimmed, until the one for the current choice is in.
  const outdated = asked !== current || query.isPlaceholderData;
  return {
    estimate: query.data,
    outdated,
    failed: query.isError && !outdated,
    retry: () => void query.refetch(),
  };
}

const usd = (intl: IntlShape, amount: number) =>
  intl.formatNumber(amount, { style: "currency", currency: "USD" });

const uncountedNote = (intl: IntlShape, estimate: MachineTranslationEstimateResult) =>
  estimate.uncountedFiles > 0
    ? intl.formatMessage(m.estimateUncounted, { count: estimate.uncountedFiles })
    : null;

/** How large the job is and what can change the price. */
function EstimateDetails({
  estimate,
  jobs,
}: {
  estimate: MachineTranslationEstimateResult;
  jobs: MachineTranslationEstimateJob[];
}) {
  const intl = useIntl();
  const { formatMessage: t } = intl;
  // The CLI swaps the tags in a file for longer placeholders, which the counts can't see.
  const hasFiles = jobs.some((job) => job.type === "file");
  return (
    <>
      <Text size="small" tone="subtle">
        {t(m.estimateSize, {
          words: t(m.estimateWords, { words: estimate.words }),
          characters: t(m.estimateCharacters, { characters: estimate.characters }),
        })}
      </Text>
      <Text size="small" tone="subtle">
        {[
          estimate.memory === "ignored" ? null : t(MEMORY_NOTES[estimate.memory]),
          hasFiles ? t(m.estimateMarkup) : null,
          uncountedNote(intl, estimate),
        ]
          .filter(Boolean)
          .join(" ")}
      </Text>
    </>
  );
}

/** The estimate as a few words beside a dialog's buttons. It opens to what it is made of. */
export function MachineTranslationCost(request: EstimateRequest) {
  const intl = useIntl();
  const { formatMessage: t } = intl;
  const { estimate, outdated, failed, retry } = useMachineTranslationEstimate(request);
  if (failed)
    return (
      <Button type="button" variant="link" height="line" onClick={retry}>
        {t(m.costRetry)}
      </Button>
    );
  if (!estimate) return <>{t(m.estimating)}</>;
  if (estimate.characters === 0) return <>{uncountedNote(intl, estimate) ?? t(m.costNothing)}</>;
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="link"
            height="line"
            aria-busy={outdated}
            tone={outdated ? "muted" : undefined}
          />
        }
      >
        {estimate.costUsd === null
          ? t(m.costUnavailable)
          : estimate.costUsd < SMALLEST_SHOWN_USD
            ? t(m.costUnder, { cost: usd(intl, SMALLEST_SHOWN_USD) })
            : t(m.costAbout, { cost: usd(intl, estimate.costUsd) })}
      </PopoverTrigger>
      <PopoverContent align="start" side="top">
        <Rows spacing="1u">
          <EstimateDetails estimate={estimate} jobs={request.jobs} />
        </Rows>
      </PopoverContent>
    </Popover>
  );
}

/**
 * What Lara would charge for the jobs about to be created, with the word count people budget in,
 * and what Lara does not use. Shown in a job dialog when Lara translates the job.
 */
export function MachineTranslationEstimate({
  organizationSlug,
  projectId,
  engineId,
  jobs,
  chosen,
}: {
  organizationSlug: string;
  projectId: string;
  engineId: LaraEngineId;
  jobs: MachineTranslationEstimateJob[];
  /** Lara was picked for this job, not inherited from the workspace default. */
  chosen: boolean;
}) {
  const { formatMessage: t } = useIntl();
  return (
    <Rows spacing="0.5u">
      {jobs.length > 0 ? (
        <Estimate
          organizationSlug={organizationSlug}
          projectId={projectId}
          engineId={engineId}
          jobs={jobs}
          chosen={chosen}
        />
      ) : null}
      <Text size="small" tone="subtle">
        {engineNote(t, [{ provider: "lara", id: engineId, source: "managed" }])}
      </Text>
    </Rows>
  );
}

function Estimate({
  organizationSlug,
  projectId,
  engineId,
  jobs,
  chosen,
}: {
  organizationSlug: string;
  projectId: string;
  engineId: LaraEngineId;
  jobs: MachineTranslationEstimateJob[];
  chosen: boolean;
}) {
  const intl = useIntl();
  const { formatMessage: t } = intl;
  const { estimate, outdated, failed, retry } = useMachineTranslationEstimate({
    organizationSlug,
    projectId,
    engineId,
    jobs,
  });
  const costRef = useRef<HTMLDivElement>(null);
  const hasEstimate = estimate !== undefined;
  // Dialogs scroll, and the cost can land below the fold right where Lara was picked.
  useEffect(() => {
    if (chosen && hasEstimate) costRef.current?.scrollIntoView({ block: "nearest" });
  }, [chosen, hasEstimate]);

  if (failed)
    return (
      <Row spacing="1u" alignY="center" textSize="small" textTone="subtle" width="auto">
        {t(m.estimateFailed)}
        <Button type="button" variant="ghost" onClick={retry}>
          {t(m.retry)}
        </Button>
      </Row>
    );
  if (!estimate)
    return (
      <Rows spacing="0" role="status" aria-label={t(m.estimating)}>
        <Skeleton height={5} width="full" />
      </Rows>
    );

  if (estimate.characters === 0)
    return (
      <Text size="small" tone="subtle">
        {uncountedNote(intl, estimate) ?? t(m.estimateNothing)}
      </Text>
    );
  return (
    <Rows ref={costRef} spacing="0" role="status" aria-busy={outdated}>
      <Text size="small" weight="medium" tone={outdated ? "subtle" : undefined}>
        {estimate.costUsd === null
          ? t(m.estimateCostUnavailable)
          : estimate.costUsd < SMALLEST_SHOWN_USD
            ? t(m.estimateCostUnder, { cost: usd(intl, SMALLEST_SHOWN_USD) })
            : t(m.estimateCost, { cost: usd(intl, estimate.costUsd) })}
      </Text>
      <EstimateDetails estimate={estimate} jobs={jobs} />
    </Rows>
  );
}
