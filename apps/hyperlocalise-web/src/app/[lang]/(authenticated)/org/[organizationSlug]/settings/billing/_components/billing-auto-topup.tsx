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

import { withGoSvcErrorReason } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  AutoTopupCard,
  AutoTopupLoadError,
} from "@/packages/workspace/viewing-billing/auto-topup-card";

/** Loads and saves auto top-up. Shows nothing on a plan without it. */
export function BillingAutoTopup({
  organizationSlug,
  canManageBilling,
  onOpenPortal,
}: {
  organizationSlug: string;
  canManageBilling: boolean;
  onOpenPortal: () => Promise<void>;
}) {
  const { client, loading: goSvcLoading } = useGoSvcClient();
  const queryClient = useQueryClient();
  const queryKey = ["billing-auto-topup", organizationSlug];
  const query = useQuery({
    queryKey,
    enabled: !goSvcLoading,
    queryFn: ({ signal }) => client.billing.autoTopup(organizationSlug, { signal }),
  });

  // A later load that fails keeps the form, and what people typed in it.
  if (query.isLoadingError) return <AutoTopupLoadError onRetry={() => void query.refetch()} />;
  // Still shown after a move to a plan without it, so that it can be turned off.
  if (!query.data?.available && !query.data?.settings?.enabled) return null;
  return (
    <AutoTopupCard
      autoTopup={query.data}
      canManageBilling={canManageBilling}
      onSave={async (settings) => {
        const saved = await withGoSvcErrorReason(
          client.billing.saveAutoTopup(organizationSlug, settings),
        );
        queryClient.setQueryData(queryKey, saved);
      }}
      onOpenPortal={onOpenPortal}
    />
  );
}
