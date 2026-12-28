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
import {
  ArrowClockwiseIcon,
  DownloadSimpleIcon,
  ArrowCounterClockwiseIcon,
  ArrowUUpLeftIcon,
  CalendarBlankIcon,
  CheckIcon,
  EyeSlashIcon,
  KeyIcon,
  PencilSimpleIcon,
  PlusIcon,
  TrashIcon,
  XIcon,
  type Icon,
} from "@phosphor-icons/react";
import { Fragment, useId, type ReactNode } from "react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { AgentAvatar } from "@/components/unicorn-icon/agent-avatar";
import { useNow } from "@/hooks/use-now";
import { cn } from "@/lib/primitives/cn";
import { calendarDay, DAY_MS, displayTimeZone } from "@/lib/time-zone/calendar-day";
import { formatTimestamp } from "@/lib/time-zone/format-timestamp";

import {
  CommentIcon,
  ImportIcon,
  JobsIcon,
  PadlockIcon,
  PersonIcon,
  QaIcon,
  ReleasesIcon,
} from "./app-icons";
import { AvatarBadge } from "./avatar";
import { IconTile } from "./icon-tile";
import { PersonAvatar } from "./person-avatar";
import type { SemanticIntent } from "./semantic-intent";
import { Skeleton } from "./skeleton";
import { timelineMessages as messages } from "./timeline.messages";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";
import { VisuallyHidden } from "./visually-hidden";

/** What was done. Each has one icon and color, on the picture of who did it. */
export type TimelineAction =
  | "edit"
  | "approve"
  | "send_back"
  | "restore"
  | "comment"
  | "lock"
  | "hide"
  | "qa"
  | "import"
  | "export"
  | "add"
  | "remove"
  | "fail"
  | "done"
  | "cancel"
  | "retry"
  | "date"
  | "assign"
  | "release";

const ACTIONS: Record<TimelineAction, { icon: Icon; intent: SemanticIntent }> = {
  edit: { icon: PencilSimpleIcon, intent: "info" },
  approve: { icon: CheckIcon, intent: "success" },
  send_back: { icon: ArrowUUpLeftIcon, intent: "warning" },
  restore: { icon: ArrowCounterClockwiseIcon, intent: "info" },
  comment: { icon: CommentIcon, intent: "neutral" },
  lock: { icon: PadlockIcon, intent: "neutral" },
  hide: { icon: EyeSlashIcon, intent: "neutral" },
  qa: { icon: QaIcon, intent: "warning" },
  import: { icon: ImportIcon, intent: "info" },
  export: { icon: DownloadSimpleIcon, intent: "neutral" },
  add: { icon: PlusIcon, intent: "info" },
  remove: { icon: TrashIcon, intent: "destructive" },
  fail: { icon: XIcon, intent: "destructive" },
  done: { icon: CheckIcon, intent: "success" },
  cancel: { icon: XIcon, intent: "neutral" },
  retry: { icon: ArrowClockwiseIcon, intent: "info" },
  date: { icon: CalendarBlankIcon, intent: "neutral" },
  assign: { icon: PersonIcon, intent: "neutral" },
  release: { icon: ReleasesIcon, intent: "success" },
};

/** Who did it. */
export type TimelineActor =
  | { kind: "user"; name: string; userId?: string | null; avatarUrl?: string | null }
  /** Our agent, which always has the same name. */
  | { kind: "agent" }
  | { kind: "api_key"; name: string }
  /** A part of the app or a service, with its icon or logo. */
  | { kind: "system"; name: string; icon?: ReactNode };

function ActorPicture({ actor, action }: { actor: TimelineActor; action?: TimelineAction }) {
  const visual = action ? ACTIONS[action] : null;
  const picture = () => {
    switch (actor.kind) {
      case "user":
        return (
          <PersonAvatar
            userId={actor.userId}
            name={actor.name}
            avatarUrl={actor.avatarUrl}
            size="default"
          />
        );
      case "agent":
        return <AgentAvatar size="default" />;
      case "api_key":
        return (
          <IconTile shape="circle" tone="content">
            <KeyIcon className="size-4" />
          </IconTile>
        );
      case "system":
        return (
          <IconTile shape="circle" tone={actor.icon ? "outline" : "content"}>
            {actor.icon ?? <JobsIcon className="size-4" />}
          </IconTile>
        );
    }
  };
  return (
    <span aria-hidden className="relative flex size-8 shrink-0 self-start">
      {picture()}
      {visual ? (
        <AvatarBadge intent={visual.intent}>
          <visual.icon weight="bold" />
        </AvatarBadge>
      ) : null}
    </span>
  );
}

function dayLabel(day: string, now: number, timeZone: string, intl: IntlShape): string {
  const today = calendarDay(new Date(now), timeZone);
  if (day === today) return intl.formatMessage(messages.today);
  // The days are numbered at midnight in UTC, where every day has 24 hours.
  const midnight = Date.parse(`${day}T00:00:00Z`);
  if (Date.parse(`${today}T00:00:00Z`) - midnight === DAY_MS) {
    return intl.formatMessage(messages.yesterday);
  }
  return intl.formatDate(midnight, {
    timeZone: "UTC",
    month: "long",
    day: "numeric",
    ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }),
  });
}

/** Splits a list, newest first, into calendar days. */
function groupByDay<Item>(
  items: readonly Item[],
  timeOf: (item: Item) => string,
  timeZone: string,
): { day: string; items: Item[] }[] {
  const groups: { day: string; items: Item[] }[] = [];
  for (const item of items) {
    const day = calendarDay(timeOf(item), timeZone);
    const last = groups.at(-1);
    if (last?.day === day) last.items.push(item);
    else groups.push({ day, items: [item] });
  }
  return groups;
}

export type TimelineProps<Item> = {
  /** Newest first. */
  items: readonly Item[];
  keyOf: (item: Item) => string;
  timeOf: (item: Item) => string;
  /** Draws one item as a `TimelineEntry`. */
  children: (item: Item) => ReactNode;
  /** `compact` puts more rows on a screen, for a long log. */
  density?: "default" | "compact";
  /** Fixes the moment that "Today" is counted from. Without it the headings follow the clock. */
  now?: number;
};

/**
 * What happened to one thing, newest first and in days: who did what, what changed, and the way
 * back. Every history in the app is this one. Draw each row with `TimelineEntry`.
 */
export function Timeline<Item>({
  items,
  keyOf,
  timeOf,
  children,
  density = "default",
  now: fixedNow,
}: TimelineProps<Item>) {
  const intl = useIntl();
  const now = useNow(fixedNow);
  const id = useId();
  const timeZone = displayTimeZone(intl);

  return (
    <div
      data-slot="timeline"
      data-density={density}
      className="group/timeline flex min-w-0 flex-col gap-5"
    >
      {groupByDay(items, timeOf, timeZone).map(({ day, items: dayItems }) => (
        <div key={day} className="min-w-0">
          <p id={`${id}-${day}`} className="mb-3 text-xs font-medium text-muted-foreground">
            {dayLabel(day, now, timeZone, intl)}
          </p>
          <ol aria-labelledby={`${id}-${day}`} className="list-none">
            {dayItems.map((item) => (
              <Fragment key={keyOf(item)}>{children(item)}</Fragment>
            ))}
          </ol>
        </div>
      ))}
    </div>
  );
}

export type TimelineEntryProps = {
  actor: TimelineActor;
  /** Leave it out while the actor is still at work on it. */
  action?: TimelineAction;
  /** When it happened. The row shows the time, and its heading the day. */
  at: string;
  /** The sentence. Put the name you get where the language needs it. */
  title: (name: ReactNode) => ReactNode;
  /** One quiet line below the sentence: who wrote the text, its status, "Current". */
  details?: ReactNode;
  /** What changed, such as a `ChangedText`. Always in full. */
  children?: ReactNode;
  /** The way back: Restore or Undo. Always visible, not only on hover. */
  actions?: ReactNode;
  /** What an action did, or why it failed. */
  notice?: ReactNode;
  /** Lights up once, for a row that people have just added. */
  flash?: boolean;
  "data-activity-kind"?: string;
};

/** One row of a `Timeline`. */
export function TimelineEntry({
  actor,
  action,
  at,
  title,
  details,
  children,
  actions,
  notice,
  flash = false,
  "data-activity-kind": activityKind,
}: TimelineEntryProps) {
  const intl = useIntl();
  return (
    <li
      data-slot="timeline-entry"
      data-action={action}
      data-activity-kind={activityKind}
      className={cn(
        "group/timeline-entry relative flex min-w-0 gap-3 rounded-lg pb-5 group-data-[density=compact]/timeline:pb-2 last:pb-0!",
        flash && "animate-suggestion-flash motion-reduce:animate-none",
      )}
    >
      <span
        aria-hidden
        className="absolute start-4 top-10 bottom-1 w-px bg-border group-last/timeline-entry:hidden"
      />
      <ActorPicture actor={actor} action={action} />
      <div className="min-w-0 flex-1 pt-1.5">
        <div className="flex items-start gap-2">
          <p className="min-w-0 flex-1 text-sm leading-5 wrap-anywhere text-foreground">
            {title(
              <span className="font-medium">
                {actor.kind === "agent" ? (
                  <FormattedMessage {...messages.agentName} />
                ) : actor.kind === "api_key" ? (
                  <FormattedMessage {...messages.apiKeyName} values={{ name: actor.name }} />
                ) : (
                  actor.name
                )}
              </span>,
            )}
          </p>
          <Tooltip>
            <TooltipTrigger
              render={
                <time
                  dateTime={at}
                  className="shrink-0 text-xs leading-5 whitespace-nowrap text-muted-foreground tabular-nums"
                  // The server writes it in its own time zone.
                  suppressHydrationWarning
                />
              }
            >
              {intl.formatDate(at, { timeStyle: "short" })}
            </TooltipTrigger>
            <TooltipContent>{formatTimestamp(at, intl)}</TooltipContent>
          </Tooltip>
        </div>
        {details ? (
          <div
            data-slot="timeline-details"
            className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground"
          >
            {details}
          </div>
        ) : null}
        {children ? (
          <div
            data-slot="timeline-change"
            className="mt-1 text-sm leading-6 wrap-anywhere text-foreground"
          >
            {children}
          </div>
        ) : null}
        {actions ? <div className="mt-2 flex flex-wrap items-center gap-2">{actions}</div> : null}
        {notice ? <div className="mt-2">{notice}</div> : null}
      </div>
    </li>
  );
}

/** The shape of a `Timeline` while it loads. */
export function TimelineSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div role="status" className="flex flex-col gap-5">
      <VisuallyHidden>
        <FormattedMessage {...messages.loading} />
      </VisuallyHidden>
      {Array.from({ length: rows }, (_, row) => (
        <div key={row} aria-hidden className="flex gap-3">
          <Skeleton shape="round" width={8} height={8} />
          <div className="flex min-w-0 flex-1 flex-col gap-2 pt-1.5">
            <Skeleton height={4} width="full" />
            <Skeleton height={4} width="full" />
          </div>
        </div>
      ))}
    </div>
  );
}
