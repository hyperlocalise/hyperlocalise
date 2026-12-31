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
import { SignIns } from "@/packages/workspace/managing-sign-ins/sign-ins";

const QUERY_KEY = ["user-sessions"];

/** Loads where the signed-in person is signed in, and signs their other devices out. */
export function SignInsSection() {
  const queryClient = useQueryClient();
  const { client, loading } = useGoSvcClient();
  const query = useQuery({
    queryKey: QUERY_KEY,
    enabled: !loading,
    queryFn: ({ signal }) => client.userSession.list({ signal }),
  });

  return (
    <SignIns
      signIns={query.data}
      loadFailed={query.isLoadingError}
      onRetry={() => void query.refetch()}
      onSignOut={async (id, choice) => {
        await withGoSvcErrorReason(client.userSession.signOut(id, choice));
        void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
      }}
      onSignOutOthers={async (choice) => {
        try {
          await withGoSvcErrorReason(client.userSession.signOutOthers(choice));
        } finally {
          // Some can be signed out when another one fails. MCP agents are disconnected too.
          void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
          void queryClient.invalidateQueries({ queryKey: ["connected-agents"] });
        }
      }}
    />
  );
}
