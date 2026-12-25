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

import type { AccountAvailabilityPeriod } from "@/lib/go-svc/go-svc-account-api";
import { withGoSvcErrorReason } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { MyAvailability } from "@/packages/workspace/sharing-availability/my-availability";

/** It belongs to the account, so every workspace shows the same. */
const QUERY_KEY = ["my-availability"] as const;

/** Where people say when they are away or have time for more work. */
export function WorkspaceMyAvailability() {
  const queryClient = useQueryClient();
  const { client, loading } = useGoSvcClient();
  const query = useQuery({
    queryKey: QUERY_KEY,
    enabled: !loading,
    queryFn: ({ signal }) => client.account.availability({ signal }),
  });
  const save = async (change: Promise<AccountAvailabilityPeriod[]>) => {
    const periods = await withGoSvcErrorReason(change);
    await queryClient.cancelQueries({ queryKey: QUERY_KEY });
    queryClient.setQueryData(QUERY_KEY, periods);
  };

  return (
    <MyAvailability
      periods={query.data}
      loadFailed={query.isLoadingError}
      onRetry={() => void query.refetch()}
      onAdd={(period) => save(client.account.addAvailability(period))}
      onRemove={(periodId) => save(client.account.deleteAvailability(periodId))}
    />
  );
}
