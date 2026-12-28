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

import { keyStatusBadgeMessages as messages } from "./key-status-badge.messages";

export function ApiKeyStatusBadge({ revoked }: { revoked: boolean }) {
  return revoked ? (
    <StatusBadge status="stopped">
      <FormattedMessage {...messages.statusRevoked} />
    </StatusBadge>
  ) : (
    <StatusBadge status="done">
      <FormattedMessage {...messages.statusActive} />
    </StatusBadge>
  );
}
