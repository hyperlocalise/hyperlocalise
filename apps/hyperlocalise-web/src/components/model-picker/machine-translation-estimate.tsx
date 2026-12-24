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
import { useIntl } from "react-intl";

import type { MachineTranslationEstimateJob } from "@/api/routes/project/machine-translation-estimate.schema";
import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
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
  const { formatMessage: t, formatNumber } = useIntl();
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
    placeholderData: keepPreviousData,
  });
  // The last answer stays, dimmed, until the one for the current choice is in.
  const outdated = asked !== current || query.isPlaceholderData;
  const estimate = query.data;
  const costRef = useRef<HTMLDivElement>(null);
  const hasEstimate = estimate !== undefined;
  // Dialogs scroll, and the cost can land below the fold right where Lara was picked.
  useEffect(() => {
    if (chosen && hasEstimate) costRef.current?.scrollIntoView({ block: "nearest" });
  }, [chosen, hasEstimate]);

  if (query.isError && !outdated)
    return (
      <Row spacing="1u" alignY="center" textSize="small" textTone="subtle" width="auto">
        {t(m.estimateFailed)}
        <Button type="button" variant="ghost" onClick={() => void query.refetch()}>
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

  // The CLI swaps the tags in a file for longer placeholders, which the counts can't see.
  const hasFiles = jobs.some((job) => job.type === "file");
  const usd = (amount: number) => formatNumber(amount, { style: "currency", currency: "USD" });
  const uncounted =
    estimate.uncountedFiles > 0 ? t(m.estimateUncounted, { count: estimate.uncountedFiles }) : null;
  if (estimate.characters === 0)
    return (
      <Text size="small" tone="subtle">
        {uncounted ?? t(m.estimateNothing)}
      </Text>
    );
  return (
    <Rows ref={costRef} spacing="0" role="status" aria-busy={outdated}>
      <Text size="small" weight="medium" tone={outdated ? "subtle" : undefined}>
        {estimate.costUsd === null
          ? t(m.estimateCostUnavailable)
          : estimate.costUsd < SMALLEST_SHOWN_USD
            ? t(m.estimateCostUnder, { cost: usd(SMALLEST_SHOWN_USD) })
            : t(m.estimateCost, { cost: usd(estimate.costUsd) })}
      </Text>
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
          uncounted,
        ]
          .filter(Boolean)
          .join(" ")}
      </Text>
    </Rows>
  );
}
