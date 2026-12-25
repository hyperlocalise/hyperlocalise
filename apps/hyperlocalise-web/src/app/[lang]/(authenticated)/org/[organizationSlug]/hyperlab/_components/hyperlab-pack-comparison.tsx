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
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useIntl } from "react-intl";

import { HyperlabPackComparison as PackComparisonView } from "@/packages/hyperlab/comparing-packs/pack-comparison";
import { apiClient } from "@/lib/api-client-instance";
import {
  comparedPair,
  type ComparedVariant,
  type PackComparison,
} from "@/packages/hyperlab/comparing-packs/compared-packs";
import { loadErrorMessages } from "@/packages/hyperlab/showing-pages/load-error.messages";

import { readHyperlabJson } from "./hyperlab-api";
import { loadedFrom } from "./hyperlab-queries";

export function HyperlabPackComparison({
  organizationSlug,
  variants,
}: {
  organizationSlug: string;
  variants: readonly ComparedVariant[];
}) {
  const intl = useIntl();
  const [otherKey, setOtherKey] = useState<string | null>(null);
  const { base, other } = comparedPair(variants, otherKey);
  const basePack = base?.pack ?? null;
  const otherPack = other?.pack ?? null;
  const comparisonQuery = useQuery({
    // The release numbers make a new release a new comparison.
    queryKey: [
      "hyperlab-pack-comparison",
      organizationSlug,
      basePack?.distributionId,
      basePack?.releaseSequence,
      otherPack?.distributionId,
      otherPack?.releaseSequence,
    ],
    enabled: basePack !== null && otherPack !== null,
    queryFn: async () => {
      const response = await apiClient.api.orgs[":organizationSlug"].projects[":projectId"][
        "ota-distributions"
      ][":distributionId"].compare[":otherDistributionId"].$get({
        param: {
          organizationSlug,
          projectId: basePack?.projectId ?? "",
          distributionId: basePack?.distributionId ?? "",
          otherDistributionId: otherPack?.distributionId ?? "",
        },
      });
      const body = await readHyperlabJson<{ comparison: PackComparison }>(
        response,
        intl.formatMessage(loadErrorMessages.loadError),
      );
      return body.comparison;
    },
  });

  return (
    <PackComparisonView
      variants={variants}
      otherKey={otherKey}
      onOtherKeyChange={setOtherKey}
      comparison={loadedFrom(comparisonQuery)}
    />
  );
}
