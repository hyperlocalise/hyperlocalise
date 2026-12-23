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
import { useId, useState, type ComponentProps, type ReactNode, type Ref } from "react";
import {
  CaretDownIcon,
  CheckIcon,
  CircleIcon,
  type Icon,
  ProhibitIcon,
  XIcon,
} from "@phosphor-icons/react";

import { AgentLoader } from "@/components/ui/agent-progress";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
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
 * The icon that carries a row's only colour, so its text stays neutral. Leave out `label` when the
 * text beside it already says so.
 */
export function StatusIcon({
  status,
  size = "default",
  label,
}: {
  status: StatusPanelStatus;
  /** `small` is 14px, for a `StatusPanel`. `default` is 16px. */
  size?: "small" | "default";
  label?: string;
}) {
  const a11y = label
    ? ({ role: "img", "aria-label": label } as const)
    : ({ "aria-hidden": true } as const);
  const sizeClassName = size === "small" ? "size-3.5" : "size-4";
  const quietClassName = cn(sizeClassName, "shrink-0 text-subtle-foreground");

  switch (status) {
    case "working":
      return <AgentLoader label={label} className={sizeClassName} />;
    case "waiting":
      return <CircleIcon {...a11y} className={quietClassName} />;
    case "stopped":
      return <ProhibitIcon {...a11y} className={quietClassName} />;
    case "finished":
    case "passed":
    case "failed":
      return (
        <span
          {...a11y}
          className={cn(
            "flex shrink-0 items-center justify-center rounded-full [&_svg]:size-2.5",
            sizeClassName,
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
      <Rows spacing="3u">{children}</Rows>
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
      <div className="flex flex-col gap-6 peer-[:not(:empty)]:hidden">{children}</div>
    </>
  );
}

/** For a section beside the groups that is not made of status rows, such as a list of properties. */
export function StatusPanelTitle({
  id,
  tagName: Heading = "h2",
  children,
}: {
  id?: string;
  /** Lower it where the panel sits under a heading of its own. */
  tagName?: "h2" | "h3" | "h4";
  children: ReactNode;
}) {
  return (
    <Heading id={id} className="text-sm/5 font-normal text-subtle-foreground">
      {children}
    </Heading>
  );
}

export function StatusPanelGroup({
  title,
  titleTagName,
  children,
}: {
  title: string;
  titleTagName?: ComponentProps<typeof StatusPanelTitle>["tagName"];
  children: ReactNode;
}) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} data-slot="status-panel-group">
      <StatusPanelTitle id={titleId} tagName={titleTagName}>
        {title}
      </StatusPanelTitle>
      <ul role="list" className="mt-1.5 list-none">
        {children}
      </ul>
    </section>
  );
}

const DETAIL_CLASS_NAME =
  "ms-auto flex shrink-0 items-center gap-2 ps-2 text-xs text-subtle-foreground tabular-nums";

/** Buttons at the end of a line, out of sight until it is pointed at or focused, or on touch. */
function LineAction({ children }: { children: ReactNode }) {
  return (
    <span
      data-slot="status-panel-action"
      className="-me-1 flex shrink-0 items-center opacity-0 transition-opacity [&:not([data-slot=status-panel-detail]+*)]:ms-auto group-hover/line:opacity-100 focus-within:opacity-100 has-aria-expanded:opacity-100 pointer-coarse:opacity-100"
    >
      {children}
    </span>
  );
}

/**
 * One line of a group. Give it `children`, a few `StatusPanelItem`s, only while someone needs to
 * see them, so a settled row stays one line. They glide open and closed.
 */
export function StatusPanelRow({
  status,
  statusLabel,
  icon,
  label,
  detail,
  action,
  children,
}: {
  /** Says the status aloud when neither `label` nor `detail` does. */
  statusLabel?: string;
  label: ReactNode;
  /** At the end of the line: a word or two, a count, a link or a `StatusPanelBar`. */
  detail?: ReactNode;
  /** A small icon button that changes or removes what the line shows. */
  action?: ReactNode;
  children?: ReactNode;
} & (
  | { status: StatusPanelStatus; icon?: never }
  /** For a fact without a status, or a record that has its own status icon. */
  | { status?: never; icon: ReactNode }
)) {
  const open = Boolean(children);
  // Kept while the row closes, so the items don't vanish before it has.
  const [lastChildren, setLastChildren] = useState(children);
  if (open && children !== lastChildren) setLastChildren(children);

  return (
    <li data-slot="status-panel-row" data-status={status} className="text-sm">
      <div className="group/line flex min-h-7 items-center gap-2 [&>svg]:size-3.5 [&>svg]:shrink-0">
        {status ? <StatusIcon status={status} size="small" label={statusLabel} /> : icon}
        <span className="min-w-0 truncate">{label}</span>
        {detail ? (
          <span data-slot="status-panel-detail" className={DETAIL_CLASS_NAME}>
            {detail}
          </span>
        ) : null}
        {action ? <LineAction>{action}</LineAction> : null}
      </div>
      <Collapsible open={open}>
        <CollapsibleContent>
          {/* Each item draws its own part of the line that ties it to the row's icon. */}
          <ul
            role="list"
            className="list-none ps-5.5 [&>li]:relative [&>li]:before:absolute [&>li]:before:-start-3.75 [&>li]:before:top-0 [&>li]:before:h-1/2 [&>li]:before:w-2.5 [&>li]:before:rounded-es-md [&>li]:before:border-s [&>li]:before:border-b [&>li]:before:border-border [&>li:not(:last-child)]:after:absolute [&>li:not(:last-child)]:after:-start-3.75 [&>li:not(:last-child)]:after:inset-y-0 [&>li:not(:last-child)]:after:border-s [&>li:not(:last-child)]:after:border-border"
          >
            {children ?? lastChildren}
          </ul>
        </CollapsibleContent>
      </Collapsible>
    </li>
  );
}

/**
 * One line of a group that holds text too long for the panel. It shows how the text starts, and
 * opens to all of it, set in line with the label.
 */
export function StatusPanelDisclosure({
  icon: RowIcon,
  label,
  preview,
  action,
  children,
}: {
  icon: Icon;
  label: ReactNode;
  /** The start of the text, as plain text. It is cut to one line and hidden while the row is open. */
  preview?: string;
  /** As on a `StatusPanelRow`. */
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <li data-slot="status-panel-disclosure" className="text-sm">
      <Collapsible>
        <div className="group/line relative flex min-h-7 items-center">
          <CollapsibleTrigger className="group/disclosure flex min-h-7 w-full min-w-0 items-center gap-2 rounded-sm text-start focus-visible:outline-2 focus-visible:outline-ring">
            <RowIcon aria-hidden className="size-3.5 shrink-0 text-subtle-foreground" />
            <span className={cn(preview ? "max-w-[60%] shrink-0 truncate" : "min-w-0 truncate")}>
              {label}
            </span>
            {preview ? (
              <span
                aria-hidden
                dir="auto"
                className="min-w-0 flex-1 truncate text-subtle-foreground group-aria-expanded/disclosure:invisible"
              >
                {preview}
              </span>
            ) : null}
            <CaretDownIcon
              aria-hidden
              className="ms-auto size-3 shrink-0 text-subtle-foreground transition-transform group-aria-expanded/disclosure:rotate-180 motion-reduce:transition-none"
            />
          </CollapsibleTrigger>
          {action ? (
            // Over the end of the preview, so the text has the whole line while it is hidden.
            <span className="absolute end-6 bg-background opacity-0 group-hover/line:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100">
              <LineAction>{action}</LineAction>
            </span>
          ) : null}
        </div>
        <CollapsibleContent className="ps-5.5 pt-0.5 pb-2 wrap-anywhere">
          {children}
        </CollapsibleContent>
      </Collapsible>
    </li>
  );
}

export function StatusPanelItem({
  media,
  detail,
  action,
  children,
}: {
  /** A 16px avatar or icon. */
  media?: ReactNode;
  detail?: ReactNode;
  /** As on a `StatusPanelRow`. */
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <li
      data-slot="status-panel-item"
      className="group/line flex min-h-6.5 items-center gap-2 text-sm [&>svg]:size-4 [&>svg]:shrink-0"
    >
      {media}
      <span className="min-w-0 truncate">{children}</span>
      {detail ? (
        <span data-slot="status-panel-detail" className={DETAIL_CLASS_NAME}>
          {detail}
        </span>
      ) : null}
      {action ? <LineAction>{action}</LineAction> : null}
    </li>
  );
}

// The value reads as plain text. What marks it as a control shows once it is pointed at, focused or
// open, and always on a touch screen, where nothing can point at it.
const CONTROL_CLASS_NAME =
  "-mx-2 flex min-h-7 items-center [&_button]:h-7 [&_input]:h-7 [&_button]:border-transparent [&_button>svg:last-child]:size-3.5 [&_button>svg:last-child]:opacity-0 [&_button>svg:last-child]:transition-opacity [&_button:is(:hover,:focus-visible,[aria-expanded=true])>svg:last-child]:opacity-100 pointer-coarse:[&_button>svg:last-child]:opacity-100";

/**
 * A row or an item that is a control with 8px of padding at its sides, such as a status `Select`
 * or a person picker. Its text and icon line up with the rows around it.
 */
export function StatusPanelControl({
  detail,
  children,
}: {
  /** As on a `StatusPanelRow`, beside the control. */
  detail?: ReactNode;
  children: ReactNode;
}) {
  return (
    <li data-slot="status-panel-control" className={cn(detail && "flex items-center text-sm")}>
      <div className={cn(CONTROL_CLASS_NAME, detail && "min-w-0 flex-1")}>{children}</div>
      {detail ? (
        <span data-slot="status-panel-detail" className={DETAIL_CLASS_NAME}>
          {detail}
        </span>
      ) : null}
    </li>
  );
}

/** Names and values under the status rows, with the same type and line height. */
export function StatusPanelProperties({
  labelWidth = "default",
  children,
}: {
  /** `narrow` is for a slim panel whose labels are all one short word. */
  labelWidth?: "default" | "narrow";
  children: ReactNode;
}) {
  return (
    <dl
      data-slot="status-panel-properties"
      className={cn("mt-1.5", labelWidth === "narrow" && "[--status-panel-label-width:6.5rem]")}
    >
      {children}
    </dl>
  );
}

export function StatusPanelProperty({
  icon: PropertyIcon,
  label,
  inset = false,
  children,
}: {
  /** Shows what kind of value it is, in the same grey as the label. */
  icon?: Icon;
  label: ReactNode;
  /** The value has 8px of padding at its sides, as a control does. */
  inset?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="grid grid-cols-[var(--status-panel-label-width,7.5rem)_minmax(0,1fr)] items-start gap-2 text-sm/5">
      <dt className="flex min-w-0 items-center gap-2 py-1 text-subtle-foreground">
        {PropertyIcon ? <PropertyIcon aria-hidden className="size-3.5 shrink-0" /> : null}
        <span className="truncate">{label}</span>
      </dt>
      <dd className={cn("min-w-0 wrap-break-word", inset ? CONTROL_CLASS_NAME : "py-1")}>
        {children}
      </dd>
    </div>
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
      className="flex h-1 w-15 gap-0.5 overflow-hidden rounded-full"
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
