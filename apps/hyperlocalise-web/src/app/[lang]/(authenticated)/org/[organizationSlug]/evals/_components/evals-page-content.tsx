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
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useIntl } from "react-intl";

import { useModelSettings } from "@/components/model-picker/use-model-settings";
import { withGoSvcErrorReason } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { EvalList } from "@/packages/ai/comparing-versions/eval-list";
import { NewEvalDialog } from "@/packages/ai/comparing-versions/new-eval-dialog";

import { EVAL_START_MODELS, evalEngineGroups, evalModelGroups, modelInUse } from "./eval-models";
import { evalQueryKeys, useEvalRunsQuery } from "./eval-queries";
import { EvalStarter } from "./start-eval";

/** Every eval of the workspace, and the dialog that starts one. */
export function EvalsPageContent({ organizationSlug }: { organizationSlug: string }) {
  const intl = useIntl();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { client, loading } = useGoSvcClient();
  const [open, setOpen] = useState(false);
  const starter = useMemo(
    () => new EvalStarter(client.evals, organizationSlug),
    [client, organizationSlug],
  );
  const runsQuery = useEvalRunsQuery(organizationSlug);
  const enabled = open && !loading;
  const projectsQuery = useQuery({
    queryKey: [...evalQueryKeys.all(organizationSlug), "projects"],
    queryFn: async () => (await client.project.list(organizationSlug)).projects,
    enabled,
    select: (projects) =>
      projects
        // Only our own projects keep the approved translations that an eval needs.
        .filter(({ source, targetLocales }) => source === "native" && targetLocales.length > 0)
        .map(({ id, name, icon, targetLocales }) => ({ id, name, icon, targetLocales }))
        .toSorted((left, right) => left.name.localeCompare(right.name)),
  });
  const testSetsQuery = useQuery({
    queryKey: [...evalQueryKeys.all(organizationSlug), "test-sets"],
    queryFn: async () => (await client.evals.listTestSets(organizationSlug)).testSets,
    enabled,
  });
  const versionsQuery = useQuery({
    queryKey: [...evalQueryKeys.all(organizationSlug), "versions"],
    queryFn: async () => (await client.evals.listVersions(organizationSlug)).versions,
    enabled,
  });
  const settings = useModelSettings(organizationSlug, open).data;
  const models = useMemo(() => evalModelGroups(intl, settings), [intl, settings]);
  const engines = useMemo(() => evalEngineGroups(intl, settings), [intl, settings]);
  const pageOf = (path: string) => `/org/${organizationSlug}/evals/${path}`;

  return (
    <>
      <EvalList
        evals={runsQuery.data}
        error={runsQuery.isError}
        onRetry={() => void runsQuery.refetch()}
        onNew={() => setOpen(true)}
        renderLink={({ run }, name) => <OrgNavLink href={pageOf(run.id)}>{name}</OrgNavLink>}
      />
      <NewEvalDialog
        open={open}
        onClose={() => setOpen(false)}
        projects={projectsQuery.data}
        projectsFailed={projectsQuery.isError}
        testSets={testSetsQuery.data ?? []}
        versions={versionsQuery.data ?? []}
        models={models}
        engines={engines}
        startModels={EVAL_START_MODELS}
        modelInUse={(locale) => settings && modelInUse(settings.preferences, locale)}
        languageName={(locale) => formatLocaleDisplayName(intl, locale)}
        onStart={async (newEval) => {
          try {
            const started = await withGoSvcErrorReason(starter.start(newEval));
            setOpen(false);
            router.push(
              pageOf("batchId" in started ? `batches/${started.batchId}` : started.runId),
            );
          } finally {
            // A failed start can leave a test set or a version behind, to choose next time.
            void queryClient.invalidateQueries({ queryKey: evalQueryKeys.all(organizationSlug) });
          }
        }}
      />
    </>
  );
}
