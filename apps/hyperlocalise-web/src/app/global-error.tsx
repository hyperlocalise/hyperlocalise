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
import { ErrorRecovery } from "@/components/error-recovery/error-recovery";
import { routeRetry } from "@/components/error-recovery/route-retry";
import { useCaptureRouteError } from "@/lib/analytics/use-capture-route-error";

import "./globals.css";

const GLOBAL_ERROR_DOCUMENT_TITLE = "Page unavailable | Hyperlocalise";

type GlobalErrorProps = {
  error: Error & { digest?: string };
  unstable_retry: () => void;
};

export default function GlobalError({ error, unstable_retry }: GlobalErrorProps) {
  useCaptureRouteError(error, "global");

  return (
    <html lang="en">
      <body>
        <title>{GLOBAL_ERROR_DOCUMENT_TITLE}</title>
        <ErrorRecovery
          title="We couldn't load this page"
          description="The problem may be temporary. Try loading the page again, or return to your dashboard."
          tryAgainLabel="Try again"
          dashboardLabel="Go to dashboard"
          supportLabel="Contact support"
          dashboardHref="/dashboard"
          retry={routeRetry(error, unstable_retry)}
          fullPage
        />
      </body>
    </html>
  );
}
