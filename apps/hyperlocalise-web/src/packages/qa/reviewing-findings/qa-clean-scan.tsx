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

import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { EmptyScene } from "@/components/ui/empty-scene";

import { qaCleanScanMessages as messages } from "./qa-clean-scan.messages";

/** The findings of a finished scan that found nothing. Not for filters, or scans still missing. */
export function QaCleanScan() {
  return (
    <Empty frame="dashed">
      <EmptyHeader>
        <EmptyScene scene="rest" />
        <EmptyTitle typographyRole="page-title">
          <FormattedMessage {...messages.title} />
        </EmptyTitle>
        <EmptyDescription>
          <FormattedMessage {...messages.description} />
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}
