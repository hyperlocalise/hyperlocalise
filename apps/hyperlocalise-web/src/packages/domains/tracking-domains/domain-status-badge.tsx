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
import { FormattedMessage } from "react-intl";

import { StatusBadge } from "@/components/ui/status-badge";

import { domainStatusMessages as messages } from "./domain-status-badge.messages";
import type { DomainStatus } from "./tracked-domain";

/** Whether the owner has proven that they own the domain. */
export function DomainStatusBadge({ status }: { status: DomainStatus }) {
  const verified = status === "verified";
  return (
    <StatusBadge status={verified ? "done" : "waiting"}>
      <FormattedMessage {...(verified ? messages.statusVerified : messages.statusPending)} />
    </StatusBadge>
  );
}
