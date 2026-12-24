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
import { STATUS_STYLES, type StatusKind } from "@/components/ui/status-badge";
import { cn } from "@/lib/primitives/cn";

const ISSUE_STATUS_KINDS: Partial<Record<string, StatusKind>> = {
  open: "queued",
  in_progress: "running",
  resolved: "done",
  wont_fix: "stopped",
};

/** The status of a query, with the circle and color every status has. */
export function IssueStatusIcon({ status, className }: { status: string; className?: string }) {
  const { icon: Icon, iconClassName } = STATUS_STYLES[ISSUE_STATUS_KINDS[status] ?? "queued"];

  return <Icon aria-hidden className={cn("size-4 shrink-0", iconClassName, className)} />;
}
