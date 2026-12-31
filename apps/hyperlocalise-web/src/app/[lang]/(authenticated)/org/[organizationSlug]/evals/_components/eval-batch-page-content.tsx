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
import { useIntl } from "react-intl";

import { withGoSvcErrorReason } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { EvalLanguages } from "@/packages/ai/comparing-versions/eval-languages";

import { evalQueryKeys, useEvalBatchQuery } from "./eval-queries";
import { useEvalBreadcrumb } from "./use-eval-breadcrumb";

/** The evals of several languages that were started together. */
export function EvalBatchPageContent({
  organizationSlug,
  batchId,
}: {
  organizationSlug: string;
  batchId: string;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();
  const query = useEvalBatchQuery(organizationSlug, batchId);
  useEvalBreadcrumb({ data: query.data?.evals[0], isLoading: query.isLoading });

  return (
    <EvalLanguages
      loaded={query.data}
      error={query.isError}
      onRetry={() => void query.refetch()}
      onCancel={async () => {
        await withGoSvcErrorReason(client.evals.cancelBatch(organizationSlug, batchId));
        await queryClient.invalidateQueries({ queryKey: evalQueryKeys.all(organizationSlug) });
      }}
      languageName={(locale) => formatLocaleDisplayName(intl, locale)}
      renderLink={({ run }, name) => (
        <OrgNavLink href={`/org/${organizationSlug}/evals/${run.id}`}>{name}</OrgNavLink>
      )}
    />
  );
}
