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
import { InfoIcon, WarningIcon, WarningOctagonIcon } from "@phosphor-icons/react";
import { FormattedMessage, type MessageDescriptor } from "react-intl";

import type { UxAuditPriority } from "../ux-audit";
import { uxAuditMessages as messages } from "../ux-audit.messages";

const ICONS = {
  fix_first: { icon: WarningOctagonIcon, className: "size-4.5 shrink-0 text-destructive" },
  fix_soon: { icon: WarningIcon, className: "size-4.5 shrink-0 text-warning" },
  minor: { icon: InfoIcon, className: "size-4.5 shrink-0 text-muted-foreground" },
} as const satisfies Record<UxAuditPriority, { icon: typeof InfoIcon; className: string }>;

const NAMES: Record<UxAuditPriority, MessageDescriptor> = {
  fix_first: messages.priorityFixFirst,
  fix_soon: messages.priorityFixSoon,
  minor: messages.priorityMinor,
};

/** The priority as its shape and color. Its name always stands near it. */
export function PriorityIcon({ priority }: { priority: UxAuditPriority }) {
  const { icon: Icon, className } = ICONS[priority];
  return <Icon aria-hidden weight="fill" className={className} />;
}

export function PriorityName({ priority }: { priority: UxAuditPriority }) {
  return <FormattedMessage {...NAMES[priority]} />;
}
