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
// oxlint-disable-next-line no-restricted-imports -- The contact page is not part of a workspace.
import Link from "next/link";

import { withGoSvcErrorReason } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { SignInPageView } from "@/packages/workspace/setting-up-sign-in/sign-in-page-view";

/** Loads what is connected, and leaves for WorkOS's setup page, which returns here. */
export function SignInPageContent({ organizationSlug }: { organizationSlug: string }) {
  const { client, loading: sessionLoading } = useGoSvcClient();
  const query = useQuery({
    queryKey: ["sign-in-setup", organizationSlug],
    enabled: !sessionLoading,
    // People come back here from the setup page, so always read it again.
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: ({ signal }) => client.settings.getSignInSetup(organizationSlug, { signal }),
  });

  return (
    <SignInPageView
      setup={query.data}
      isError={query.isError}
      onRetry={() => void query.refetch()}
      onOpenSetup={async (step) => {
        // The link works for five minutes, so it is made when it is needed.
        const url = await withGoSvcErrorReason(
          client.settings.createSignInPortalLink(organizationSlug, step),
        );
        window.location.assign(url);
      }}
      renderContactLink={() => <Link href="/contact" />}
    />
  );
}
