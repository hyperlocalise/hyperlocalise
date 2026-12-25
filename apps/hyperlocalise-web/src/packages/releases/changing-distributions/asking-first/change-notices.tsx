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
"use client";

import { WarningIcon } from "@phosphor-icons/react";
import { FormattedMessage } from "react-intl";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { TypographyP } from "@/components/ui/typography";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";

import type { CachePurge, CleanupStatus } from "../distribution-change";
import { distributionChangeDialogsMessages as messages } from "../distribution-change-dialogs.messages";

/** Says when caches may still answer with the previous files. */
export function CacheNotice({ cachePurge }: { cachePurge: CachePurge }) {
  switch (cachePurge) {
    case "failed":
    case "not_configured":
      return (
        <Alert announce="polite" intent="warning">
          <WarningIcon />
          <AlertDescription>
            <FormattedMessage {...messages.cachePurgeFailed} />
          </AlertDescription>
        </Alert>
      );
    case "customer_cdn":
      return (
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.cachePurgeCustomerCdn} />
        </TypographyP>
      );
    case "purged":
      return (
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.cachePurged} />
        </TypographyP>
      );
    case null:
      return null;
    default:
      return assertNever(cachePurge);
  }
}

export function CleanupNotice({ cleanup }: { cleanup: CleanupStatus }) {
  return cleanup === "incomplete" ? (
    <Alert announce="polite" intent="warning">
      <WarningIcon />
      <AlertTitle>
        <FormattedMessage {...messages.cleanupTitle} />
      </AlertTitle>
      <AlertDescription>
        <FormattedMessage {...messages.cleanupDescription} />
      </AlertDescription>
    </Alert>
  ) : null;
}
