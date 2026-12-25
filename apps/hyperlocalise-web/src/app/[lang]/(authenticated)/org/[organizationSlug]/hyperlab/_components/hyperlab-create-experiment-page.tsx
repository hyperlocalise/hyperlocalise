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
import { observer } from "mobx-react-lite";
import Link from "next/link";
import { useState } from "react";
import { useIntl } from "react-intl";
import { toast } from "sonner";

import { HyperlabCreateExperimentPage as CreateExperimentPage } from "@/packages/hyperlab/creating-experiments/create-experiment-page";
import { useUnsavedChangesLeaveGuard } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/unsaved-changes-leave-guard";
import { buildHyperlabPath } from "@/components/app-shell/navigation-config";
import type { HyperlabGoSvcClient } from "@/lib/go-svc/go-svc-client";
import type { HyperlabAudience } from "@/packages/hyperlab/building-audiences/audience";
import { CreateExperimentStore } from "@/packages/hyperlab/creating-experiments/create-experiment-store";
import type {
  HyperlabExperiment,
  HyperlabReadiness,
} from "@/packages/hyperlab/running-experiments/experiment";

import { hyperlabQueryKeys, readHyperlabJson, useHyperlabClient } from "./hyperlab-api";
import { hyperlabLinks } from "./hyperlab-links";
import { HyperlabPackComparison } from "./hyperlab-pack-comparison";
import {
  loadedFrom,
  useHyperlabAudiencesQuery,
  useHyperlabDistributionsQuery,
  useHyperlabFlagsQuery,
} from "./hyperlab-queries";
import { hyperlabCreateExperimentPageMessages as messages } from "./hyperlab-create-experiment-page.messages";

type DraftPayload = CreateExperimentStore["payload"];

const EMPTY_AUDIENCES: HyperlabAudience[] = [];

/** Saves a draft and, when asked to, starts it. */
async function createExperiment(
  client: HyperlabGoSvcClient,
  organizationSlug: string,
  draft: DraftPayload,
  activate: boolean,
) {
  const created = await readHyperlabJson<{ experiment: HyperlabExperiment }>(
    await client.experiments.$post({ param: { organizationSlug }, json: draft }),
    "",
  );
  const { experiment } = created;
  if (!activate) {
    return { experiment, outcome: "draft" as const };
  }
  // The draft exists now, so nothing below may fail as if it did not: a retry would save a
  // second one. Only the server sees experiments that use the same flags, so its answer comes
  // before this one starts.
  try {
    const param = { organizationSlug, experimentId: experiment.id };
    const { readiness } = await readHyperlabJson<{ readiness: HyperlabReadiness }>(
      await client.experiments[":experimentId"].readiness.$get({ param }),
      "",
    );
    const unseen = readiness.issues.some(
      (issue) => issue.blocking || issue.code === "flag_conflict",
    );
    if (unseen) {
      return { experiment, outcome: "needs_review" as const };
    }
    await readHyperlabJson(
      await client.experiments[":experimentId"].$put({ param, json: { status: "active" } }),
      "",
    );
    return { experiment, outcome: "active" as const };
  } catch {
    return { experiment, outcome: "needs_review" as const };
  }
}

export const HyperlabCreateExperimentPage = observer(function HyperlabCreateExperimentPage({
  organizationSlug,
}: {
  organizationSlug: string;
}) {
  const intl = useIntl();
  const client = useHyperlabClient();
  const queryClient = useQueryClient();
  const [store] = useState(() => new CreateExperimentStore());
  const { leaveGuardDialog, leaveTo } = useUnsavedChangesLeaveGuard(store.isDirty);
  const links = hyperlabLinks(organizationSlug);
  const listPath = buildHyperlabPath(organizationSlug, "experiments");

  async function save(draft: DraftPayload, activate: boolean) {
    const { experiment, outcome } = await createExperiment(
      client,
      organizationSlug,
      draft,
      activate,
    );
    // The experiment opens and shows its status. That it was not turned on needs a word.
    if (outcome === "needs_review") {
      toast.warning(intl.formatMessage(messages.draftNeedsReview));
    }
    for (const queryKey of [
      hyperlabQueryKeys.experiments(organizationSlug),
      hyperlabQueryKeys.flags(organizationSlug),
      hyperlabQueryKeys.assignments(organizationSlug),
    ]) {
      void queryClient.invalidateQueries({ queryKey });
    }
    leaveTo(`${listPath}/${experiment.id}`);
  }

  return (
    <>
      {leaveGuardDialog}
      <CreateExperimentPage
        store={store}
        flags={loadedFrom(useHyperlabFlagsQuery(organizationSlug))}
        distributions={loadedFrom(useHyperlabDistributionsQuery(organizationSlug))}
        audiences={useHyperlabAudiencesQuery(organizationSlug).data ?? EMPTY_AUDIENCES}
        onSave={save}
        listLink={<Link href={listPath} />}
        renderIssueLink={links.renderIssueLink}
        renderAudienceLink={links.renderAudienceLink}
        renderPackComparison={(variants) => (
          <HyperlabPackComparison organizationSlug={organizationSlug} variants={variants} />
        )}
      />
    </>
  );
});
