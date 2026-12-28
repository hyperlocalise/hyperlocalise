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

import {
  AssignmentDialog,
  type RenderAssignmentDialog,
} from "@/packages/hyperlab/editing-flags/assignment-dialog";
import type { HyperlabFlag } from "@/packages/hyperlab/editing-flags/flag";
import type { HyperlabVariant } from "@/packages/hyperlab/running-experiments/experiment";
import { saveErrorAlertMessages } from "@/packages/hyperlab/explaining-failures/save-error-alert.messages";
import { loadErrorMessages } from "@/packages/hyperlab/showing-pages/load-error.messages";

import { readHyperlabJson, useHyperlabClient } from "./hyperlab-api";
import { hyperlabLinks } from "./hyperlab-links";
import { loadedFrom, useHyperlabExperimentsQuery } from "./hyperlab-queries";

/** Loads the experiments and their variants while the dialog is open. */
export function HyperlabAssignmentDialog({
  organizationSlug,
  flag,
  target,
  onReload,
  onClose,
  onSaved,
}: Parameters<RenderAssignmentDialog>[0] & {
  organizationSlug: string;
  flag: HyperlabFlag;
  onReload: (experimentId: string) => Promise<unknown>;
}) {
  const intl = useIntl();
  const client = useHyperlabClient();
  const [experimentId, setExperimentId] = useState<string | null>(target?.experiment.id ?? null);
  const variantsQuery = useAssignableVariants(
    organizationSlug,
    target ? null : experimentId,
    flag.id,
  );

  return (
    <AssignmentDialog
      flag={flag}
      target={target}
      experiments={loadedFrom(useHyperlabExperimentsQuery(organizationSlug))}
      experimentId={experimentId}
      onExperimentChange={setExperimentId}
      variants={loadedFrom(variantsQuery)}
      onSave={async ({ variantId, enabled, payload }) => {
        const response = target?.variant.assignmentId
          ? await client.assignments[":assignmentId"].$put({
              param: { organizationSlug, assignmentId: target.variant.assignmentId },
              json: { enabled, payload },
            })
          : await client.assignments.$post({
              param: { organizationSlug },
              json: { flagId: flag.id, variantId, enabled, payload },
            });
        await readHyperlabJson(response, intl.formatMessage(saveErrorAlertMessages.saveFailed));
      }}
      onReload={onReload}
      renderIssueLink={hyperlabLinks(organizationSlug).renderIssueLink}
      onClose={onClose}
      onSaved={onSaved}
    />
  );
}

/**
 * The variants of an experiment that don't have the flag. Both lists are read when an experiment is
 * picked. The server refuses a second assignment too.
 */
function useAssignableVariants(
  organizationSlug: string,
  experimentId: string | null,
  flagId: string,
) {
  const intl = useIntl();
  const client = useHyperlabClient();
  return useQuery({
    queryKey: ["hyperlab-assignable-variants", organizationSlug, experimentId, flagId],
    enabled: experimentId !== null,
    staleTime: 0,
    queryFn: async () => {
      const param = { organizationSlug, experimentId: experimentId ?? "" };
      const loadError = intl.formatMessage(loadErrorMessages.loadError);
      const [detail, all] = await Promise.all([
        client.experiments[":experimentId"]
          .$get({ param })
          .then((response) =>
            readHyperlabJson<{ variants: HyperlabVariant[] }>(response, loadError),
          ),
        client.assignments
          .$get({ param: { organizationSlug } })
          .then((response) =>
            readHyperlabJson<{ assignments: { flagId: string; variantId: string }[] }>(
              response,
              loadError,
            ),
          ),
      ]);
      const taken = new Set(
        all.assignments.filter((item) => item.flagId === flagId).map((item) => item.variantId),
      );
      return detail.variants.filter((variant) => !taken.has(variant.id));
    },
  });
}
