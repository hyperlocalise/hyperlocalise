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
import type { MessageDescriptor } from "react-intl";

import { StatusDot, type StatusDotTone } from "@/components/ui/status-dot";
import type { GlossaryTermUsageStatus } from "@/lib/glossary/glossary-term-properties";

import { termUsageStatusMessages as messages } from "./term-usage-status.messages";

/** How a term may be used, in words. */
export const usageStatusMessages: Record<GlossaryTermUsageStatus, MessageDescriptor> = {
  preferred: messages.statusPreferred,
  admitted: messages.statusAdmitted,
  deprecated: messages.statusDeprecated,
  forbidden: messages.statusForbidden,
};

const USAGE_STATUS_DOT_TONE: Record<GlossaryTermUsageStatus, StatusDotTone> = {
  preferred: "success",
  admitted: "primary",
  deprecated: "warning",
  forbidden: "destructive",
};

/** The colour of how a term may be used, beside the term or the word for it. */
export function TermUsageDot({
  status,
  size = "small",
}: {
  status: GlossaryTermUsageStatus;
  size?: "small" | "medium";
}) {
  return <StatusDot tone={USAGE_STATUS_DOT_TONE[status]} size={size} />;
}
