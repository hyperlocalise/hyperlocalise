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
import { useParams } from "next/navigation";

import { ConnectionLostPage } from "@/components/app-shell/connection/connection-provider";
import { LocalizedErrorRecovery } from "@/components/error-recovery/localized-error-recovery";
import { routeRetry } from "@/components/error-recovery/route-retry";
import { useCaptureRouteError } from "@/lib/analytics/use-capture-route-error";

type OrganizationErrorProps = {
  error: Error & { digest?: string };
  unstable_retry: () => void;
};

export default function OrganizationError({ error, unstable_retry }: OrganizationErrorProps) {
  const { lang, organizationSlug } = useParams<{
    lang: string;
    organizationSlug: string;
  }>();
  useCaptureRouteError(error, "organization");

  const retry = routeRetry(error, unstable_retry);

  return (
    <ConnectionLostPage
      onBack={retry}
      otherwise={
        <LocalizedErrorRecovery
          dashboardHref={`/${lang}/org/${organizationSlug}/dashboard`}
          retry={retry}
        />
      }
    />
  );
}
