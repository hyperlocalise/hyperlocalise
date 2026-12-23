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
import { useId, type ReactNode, type Ref } from "react";
import { CheckIcon, CircleDashedIcon, ProhibitIcon, XIcon } from "@phosphor-icons/react";

import { AgentLoader } from "@/components/ui/agent-progress";
import { Rows } from "@/components/ui/layout/rows";
import { cn } from "@/lib/primitives/cn";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";

/**
 * - `working`: an agent is on it right now.
 * - `waiting`: not started, or no longer known to be going.
 * - `finished`: an agent ended its work. Grey, because nobody has checked it.
 * - `passed`: a check passed, a person approved, or the result is saved.
 * - `failed`: it needs a fix.
 * - `stopped`: it ended without a result.
 */
export type StatusPanelStatus =
  | "working"
  | "waiting"
  | "finished"
  | "passed"
  | "failed"
  | "stopped";

const DISC_CLASS_NAMES = {
  finished: "bg-muted text-muted-foreground",
  passed: "bg-success-muted text-success",
  failed: "bg-destructive-muted text-destructive",
} as const;

/**
 * The 16px icon that carries a row's only colour, so its text stays neutral. Leave out `label`
 * when the text beside it already says so.
 */
export function StatusIcon({ status, label }: { status: StatusPanelStatus; label?: string }) {
  const a11y = label
    ? ({ role: "img", "aria-label": label } as const)
    : ({ "aria-hidden": true } as const);

  switch (status) {
    case "working":
      return <AgentLoader label={label} />;
    case "waiting":
      return <CircleDashedIcon {...a11y} className="size-4 shrink-0 text-muted-foreground" />;
    case "stopped":
      return <ProhibitIcon {...a11y} className="size-4 shrink-0 text-muted-foreground" />;
    case "finished":
    case "passed":
    case "failed":
      return (
        <span
          {...a11y}
          className={cn(
            "flex size-4 shrink-0 items-center justify-center rounded-full [&_svg]:size-2.5",
            DISC_CLASS_NAMES[status],
          )}
        >
          {status === "failed" ? <XIcon weight="bold" /> : <CheckIcon weight="bold" />}
        </span>
      );
    default:
      return assertNever(status);
  }
}

/** The state of one piece of work in groups of rows, for the column beside its main content. */
export function StatusPanel({ children, ...props }: { "aria-label": string; children: ReactNode }) {
  return (
    <section {...props} data-slot="status-panel">
      <Rows spacing="6u">{children}</Rows>
    </section>
  );
}

/**
 * The column a `StatusPanel` sits in, with any other sections under it. Portal the details of
 * something opened in the main content into `detailsRef`: they take the column's place until
 * they close, so they are never below the fold.
 */
export function StatusPanelColumn({
  detailsRef,
  children,
}: {
  detailsRef: Ref<HTMLDivElement>;
  children: ReactNode;
}) {
  return (
    <>
      <div ref={detailsRef} className="peer empty:hidden" />
      <div className="flex flex-col gap-12 peer-[:not(:empty)]:hidden">{children}</div>
    </>
  );
}

/** For a section beside the groups that is not made of status rows, such as a list of properties. */
export function StatusPanelTitle({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <h2 id={id} className="text-xs font-medium text-muted-foreground">
      {children}
    </h2>
  );
}

export function StatusPanelGroup({ title, children }: { title: string; children: ReactNode }) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} data-slot="status-panel-group">
      <StatusPanelTitle id={titleId}>{title}</StatusPanelTitle>
      <ul role="list" className="mt-1.5 list-none">
        {children}
      </ul>
    </section>
  );
}

/**
 * One line of a group. Give it `children`, a few `StatusPanelItem`s, only while someone needs to
 * see them, so a settled row stays one line.
 */
export function StatusPanelRow({
  status,
  statusLabel,
  label,
  detail,
  children,
}: {
  status: StatusPanelStatus;
  /** Says the status aloud when neither `label` nor `detail` does. */
  statusLabel?: string;
  label: ReactNode;
  /** At the end of the line: a word or two, a count, a `Badge` or a `StatusPanelBar`. */
  detail?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <li data-slot="status-panel-row" data-status={status} className="text-sm">
      <div className="flex min-h-7 items-center gap-2">
        <StatusIcon status={status} label={statusLabel} />
        <span className="min-w-0 truncate">{label}</span>
        {detail ? (
          <span className="ms-auto flex shrink-0 items-center gap-2 ps-2 text-xs text-muted-foreground tabular-nums">
            {detail}
          </span>
        ) : null}
      </div>
      {children ? (
        <ul role="list" className="list-none ps-6">
          {children}
        </ul>
      ) : null}
    </li>
  );
}

export function StatusPanelItem({
  media,
  detail,
  children,
}: {
  /** A 16px avatar or icon. */
  media?: ReactNode;
  detail?: ReactNode;
  children: ReactNode;
}) {
  return (
    <li
      data-slot="status-panel-item"
      className="flex min-h-6.5 items-center gap-2 [&_svg]:size-4 [&_svg]:shrink-0"
    >
      {media}
      <span className="min-w-0 truncate">{children}</span>
      {detail ? (
        <span className="ms-auto shrink-0 ps-2 text-xs text-muted-foreground tabular-nums">
          {detail}
        </span>
      ) : null}
    </li>
  );
}

const SEGMENT_CLASS_NAMES = {
  passed: "bg-success",
  failed: "bg-destructive",
  working: "agent-rainbow",
  waiting: "bg-border",
} as const;

/** Past this many, one segment each is too thin to see, so each status gets one long segment. */
const MAX_SEGMENTS = 12;

export type StatusPanelBarCounts = Record<keyof typeof SEGMENT_CLASS_NAMES, number>;

/** How many of a row's parts are done, going, waiting or failed. `aria-label` says it in words. */
export function StatusPanelBar({
  counts,
  ...props
}: {
  counts: StatusPanelBarCounts;
  "aria-label": string;
}) {
  const statuses = ["passed", "failed", "working", "waiting"] as const;
  const total = statuses.reduce((sum, status) => sum + counts[status], 0);
  const segments = statuses.flatMap((status) =>
    total > MAX_SEGMENTS
      ? counts[status] > 0
        ? [{ status, size: counts[status] }]
        : []
      : Array.from({ length: counts[status] }, () => ({ status, size: 1 })),
  );

  return (
    <span
      {...props}
      role="img"
      data-slot="status-panel-bar"
      className="flex h-1.5 w-16 gap-0.5 overflow-hidden rounded-full"
    >
      {segments.map(({ status, size }, index) => (
        <span
          key={index}
          data-status={status}
          style={{ flexGrow: size }}
          className={cn("min-w-0.5 basis-0 rounded-xs", SEGMENT_CLASS_NAMES[status])}
        />
      ))}
    </span>
  );
}
