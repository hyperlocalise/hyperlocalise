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
import { CheckIcon, CircleIcon, type Icon, ProhibitIcon, XIcon } from "@phosphor-icons/react";

import { AgentLoader } from "@/components/ui/agent-progress";
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible";
import { StatusMark } from "@/components/ui/status-badge";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { cn } from "@/lib/primitives/cn";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";

/**
 * - `working`: an agent is on it right now.
 * - `waiting`: not started, or no longer known to be going.
 * - `needed`: a person has to do something. Amber, as `waiting` is on a `StatusBadge`.
 * - `passed`: it went well: an agent finished, a check passed, a person approved, or the result is
 *   saved. Green, as `done` is on a `StatusBadge`.
 * - `failed`: it needs a fix.
 * - `stopped`: it ended without a result.
 */
export type StatusPanelStatus = "working" | "waiting" | "needed" | "passed" | "failed" | "stopped";

const DISC_CLASS_NAMES = {
  passed: "bg-success-muted text-success",
  failed: "bg-destructive-muted text-destructive",
} as const;

/**
 * The icon that carries a row's only colour, so its text stays neutral. Leave out `label` when the
 * text beside it already says so.
 */
export function StatusIcon({ status, label }: { status: StatusPanelStatus; label?: string }) {
  const a11y = label
    ? ({ role: "img", "aria-label": label } as const)
    : ({ "aria-hidden": true } as const);
  const quietClassName = "size-4 shrink-0 text-subtle-foreground";

  switch (status) {
    case "working":
      return <AgentLoader label={label} />;
    case "waiting":
      return <CircleIcon {...a11y} className={quietClassName} />;
    case "needed":
      return <StatusMark status="waiting" label={label} />;
    case "stopped":
      return <ProhibitIcon {...a11y} className={quietClassName} />;
    case "passed":
    case "failed":
      return (
        // oxlint-disable-next-line hyperlocalise/icon-size -- a mark inside a circle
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
export function StatusPanel({
  phoneLayout = "rows",
  children,
  ...props
}: {
  "aria-label": string;
  /** As on a `StatusPanelGroup`, for all groups in one flow and without their headings. */
  phoneLayout?: "rows" | "pills";
  children: ReactNode;
}) {
  const pills = phoneLayout === "pills";
  return (
    <section
      {...props}
      data-slot="status-panel"
      data-phone-pills={pills || undefined}
      className={cn(
        "flex flex-col gap-6",
        pills &&
          "group/pills max-sm:flex-row max-sm:flex-wrap max-sm:gap-2 max-sm:[&>section]:contents max-sm:[&>section>ul]:contents max-sm:[&>section>:first-child]:sr-only",
      )}
    >
      {children}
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
  strong = false,
  phoneHidden = false,
  children,
}: {
  id?: string;
  /** Lower it where the panel sits under a heading of its own. */
  tagName?: "h2" | "h3" | "h4";
  /** Dark and heavier, for a panel people read all day and scan by its headings. */
  strong?: boolean;
  /** Out of sight on a phone, where pills say what they are themselves. */
  phoneHidden?: boolean;
  children: ReactNode;
}) {
  return (
    <Heading
      id={id}
      className={cn(
        "text-sm/5",
        strong ? "font-medium text-foreground" : "font-normal text-subtle-foreground",
        phoneHidden && "max-sm:sr-only",
      )}
    >
      {children}
    </Heading>
  );
}

export function StatusPanelGroup({
  title,
  titleTagName,
  titleStrong,
  phoneLayout = "rows",
  children,
}: {
  title: string;
  titleTagName?: ComponentProps<typeof StatusPanelTitle>["tagName"];
  titleStrong?: boolean;
  /**
   * `pills` is for the facts of a record: on a phone they flow side by side under its title. Those
   * people can change have an outline, the others a grey fill.
   */
  phoneLayout?: "rows" | "pills";
  children: ReactNode;
}) {
  const titleId = useId();
  const pills = phoneLayout === "pills";
  return (
    <section
      aria-labelledby={titleId}
      data-slot="status-panel-group"
      data-phone-pills={pills || undefined}
      className={cn(pills && "group/pills")}
    >
      <StatusPanelTitle
        strong={titleStrong}
        id={titleId}
        tagName={titleTagName}
        phoneHidden={pills}
      >
        {title}
      </StatusPanelTitle>
      <ul
        role="list"
        className={cn(
          "mt-1.5 list-none",
          pills && "max-sm:mt-0 max-sm:flex max-sm:flex-wrap max-sm:gap-2",
        )}
      >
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
    <li
      data-slot="status-panel-row"
      data-status={status}
      className={cn(
        "max-w-full min-w-0 text-sm",
        open
          ? "max-sm:group-data-phone-pills/pills:basis-full"
          : "max-sm:group-data-phone-pills/pills:rounded-full max-sm:group-data-phone-pills/pills:bg-muted max-sm:group-data-phone-pills/pills:px-3",
      )}
    >
      <div className="group/line flex min-h-7 items-center gap-2 max-sm:group-data-phone-pills/pills:min-h-9 [&>svg]:size-4 [&>svg]:shrink-0">
        {status ? <StatusIcon status={status} label={statusLabel} /> : icon}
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
            className="list-none ps-6 [&>li]:relative [&>li]:before:absolute [&>li]:before:-start-4 [&>li]:before:top-0 [&>li]:before:h-1/2 [&>li]:before:w-2.5 [&>li]:before:rounded-es-md [&>li]:before:border-s [&>li]:before:border-b [&>li]:before:border-border [&>li:not(:last-child)]:after:absolute [&>li:not(:last-child)]:after:-start-4 [&>li:not(:last-child)]:after:inset-y-0 [&>li:not(:last-child)]:after:border-s [&>li:not(:last-child)]:after:border-border"
          >
            {children ?? lastChildren}
          </ul>
        </CollapsibleContent>
      </Collapsible>
    </li>
  );
}

export function StatusPanelItem({
  media,
  detail,
  action,
  failure,
  children,
}: {
  /** A 16px avatar or icon. */
  media?: ReactNode;
  detail?: ReactNode;
  /** As on a `StatusPanelRow`. */
  action?: ReactNode;
  /** The `notice` of `useFailureNotice`, for an `action` that did not work. */
  failure?: ReactNode;
  children: ReactNode;
}) {
  return (
    <li data-slot="status-panel-item">
      <div className="group/line flex min-h-6.5 items-center gap-2 text-sm [&>svg]:size-4 [&>svg]:shrink-0">
        {media}
        <span className="min-w-0 truncate">{children}</span>
        {detail ? (
          <span data-slot="status-panel-detail" className={DETAIL_CLASS_NAME}>
            {detail}
          </span>
        ) : null}
        {action ? <LineAction>{action}</LineAction> : null}
      </div>
      {failure}
    </li>
  );
}

// The value reads as plain text. What marks it as a control shows once it is pointed at, focused or
// open, and always on a touch screen, where nothing can point at it.
const PHONE_PILL_CLASS_NAME =
  "max-sm:group-data-phone-pills/pills:mx-0 max-sm:group-data-phone-pills/pills:[&_button]:h-9 max-sm:group-data-phone-pills/pills:[&_button]:rounded-full max-sm:group-data-phone-pills/pills:[&_button]:border-border max-sm:group-data-phone-pills/pills:[&_button]:px-3";

const CONTROL_CLASS_NAME =
  "-mx-2 flex min-h-7 items-center [&_button]:h-7 [&_input]:h-7 [&_button]:border-transparent [&_button>svg:last-child]:size-4 [&_button>svg:last-child]:opacity-0 [&_button>svg:last-child]:transition-opacity [&_button:is(:hover,:focus-visible,[aria-expanded=true])>svg:last-child]:opacity-100 pointer-coarse:[&_button>svg:last-child]:opacity-100 [&_[data-slot=control-failure]]:px-2 [&_[data-slot=control-failure]_button]:h-5";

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
    <li
      data-slot="status-panel-control"
      className={cn("max-w-full min-w-0", detail && "flex items-center text-sm")}
    >
      <div className={cn(CONTROL_CLASS_NAME, PHONE_PILL_CLASS_NAME, detail && "min-w-0 flex-1")}>
        {children}
      </div>
      {detail ? (
        <span data-slot="status-panel-detail" className={DETAIL_CLASS_NAME}>
          {detail}
        </span>
      ) : null}
    </li>
  );
}

const LABEL_WIDTH_CLASS_NAMES = {
  default: undefined,
  narrow: "[--status-panel-label-width:6.5rem]",
  fit: "[--status-panel-label-width:auto]",
} as const;

/** Names and values under the status rows, with the same type and line height. */
export function StatusPanelProperties({
  labelWidth = "default",
  phoneLayout = "rows",
  continued = false,
  children,
}: {
  /**
   * `narrow` is for a slim panel whose labels are all one short word. `fit` leaves the values
   * unaligned, for a list whose labels are mostly hidden.
   */
  labelWidth?: keyof typeof LABEL_WIDTH_CLASS_NAMES;
  /** As on a `StatusPanelGroup`. Each pill keeps its name before its value. */
  phoneLayout?: "rows" | "pills";
  /** Goes on where another list ended, so it needs no space for a heading above it. */
  continued?: boolean;
  children: ReactNode;
}) {
  const pills = phoneLayout === "pills";
  return (
    <dl
      data-slot="status-panel-properties"
      data-phone-pills={pills || undefined}
      className={cn(
        !continued && "mt-1.5",
        LABEL_WIDTH_CLASS_NAMES[labelWidth],
        pills && "group/pills max-sm:mt-0 max-sm:flex max-sm:flex-wrap max-sm:gap-2",
        pills && continued && "max-sm:pt-2",
      )}
    >
      {children}
    </dl>
  );
}

export function StatusPanelProperty({
  icon: PropertyIcon,
  label,
  labelHidden = false,
  inset = false,
  children,
}: {
  /** Shows what kind of value it is, in the same grey as the label. */
  icon?: Icon;
  label: ReactNode;
  /** For a value that says what it is, such as a file name: the icon stands in for the name. */
  labelHidden?: boolean;
  /** The value has 8px of padding at its sides, as a control does. */
  inset?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "grid grid-cols-[var(--status-panel-label-width,7.5rem)_minmax(0,1fr)] items-start gap-2 text-sm/5",
        inset && "max-sm:items-center",
        "max-sm:group-data-phone-pills/pills:flex max-sm:group-data-phone-pills/pills:max-w-full max-sm:group-data-phone-pills/pills:rounded-2xl max-sm:group-data-phone-pills/pills:bg-muted max-sm:group-data-phone-pills/pills:px-3 max-sm:group-data-phone-pills/pills:py-1",
      )}
    >
      <dt
        className={cn(
          "flex min-w-0 items-center py-1 text-subtle-foreground max-sm:group-data-phone-pills/pills:shrink-0",
          !labelHidden && "gap-2",
        )}
      >
        {PropertyIcon ? <PropertyIcon aria-hidden className="size-4 shrink-0" /> : null}
        {/* An empty line holds the icon level with the value's first line. */}
        {labelHidden ? (
          <>
            <VisuallyHidden>{label}</VisuallyHidden>
            <span aria-hidden>{"\u200b"}</span>
          </>
        ) : (
          <span className="truncate">{label}</span>
        )}
      </dt>
      <dd
        className={cn(
          "min-w-0 wrap-break-word",
          inset ? [CONTROL_CLASS_NAME, "max-sm:[&_button]:h-11 max-sm:[&_input]:h-11"] : "py-1",
        )}
      >
        {children}
      </dd>
    </div>
  );
}

/** Buttons beside a property's value. They are taller than its line, but don't push the row apart. */
export function StatusPanelPropertyActions({
  end = false,
  children,
}: {
  /** At the end of the row, where a list of properties lines its buttons up. */
  end?: boolean;
  children: ReactNode;
}) {
  return (
    <span className={cn("-my-0.5 flex shrink-0 items-center", end && "ms-auto")}>{children}</span>
  );
}

/**
 * A `compact` field in place of a property's value. It is 8px taller than the line it replaces, so
 * it grows past the line equally above and below and stays level with the icon and label.
 */
export function StatusPanelPropertyField({ children }: { children: ReactNode }) {
  return <div className="-my-1 min-w-0">{children}</div>;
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
