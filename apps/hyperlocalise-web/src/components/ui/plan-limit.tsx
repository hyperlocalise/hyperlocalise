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
import type { ComponentType, ReactNode } from "react";
import {
  ChatCircleDotsIcon,
  CheckIcon,
  ClockCounterClockwiseIcon,
  InfinityIcon,
  WarningIcon,
} from "@phosphor-icons/react";
import Link from "next/link";
import { FormattedMessage, useIntl } from "react-intl";

import {
  AutomationsIcon,
  JobsIcon,
  GuidelineIcon,
  IntegrationsIcon,
  MembersIcon,
  ProjectsIcon,
} from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import { Meter, type MeterTone } from "@/components/ui/meter";
import { RelativeTime } from "@/components/ui/relative-time";
import { useNow } from "@/hooks/use-now";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { cn } from "@/lib/primitives/cn";
import { formatDay } from "@/lib/time-zone/format-timestamp";

import {
  planComesWithMessages,
  planFeatureMessages,
  planFeatureMissingMessages,
  planLeftMessages,
  planLimitMessages as messages,
  planNextMoreMessages,
  planNextUnlimitedMessages,
  planNoneMessages,
  planNotIncludedMessages,
  planOverHelpMessages,
  planOverMessages,
} from "./plan-limit.messages";

const KIND_ICONS = {
  seats: MembersIcon,
  projects: ProjectsIcon,
  automations: AutomationsIcon,
  integrations: IntegrationsIcon,
  guideline_checks: GuidelineIcon,
} as const;

/** Billing also lists what isn't used from a button of its own. */
const METER_ICONS: Record<
  string,
  ComponentType<{ className?: string; "aria-hidden"?: boolean }>
> = {
  ...KIND_ICONS,
  translation_jobs: JobsIcon,
  agent_runs: UnicornIcon,
};

/** What a plan counts. */
export type PlanLimitKind = keyof typeof KIND_ICONS;

export type PlanLimit = {
  kind: PlanLimitKind;
  used: number;
  /** Null when there is no limit. 0 when the plan doesn't have it. */
  limit: number | null;
  /** The name of the workspace's plan, such as Starter. */
  plan: string;
  /** The smallest plan with more of it. Null when there is none, or it is not known. */
  nextPlan: { name: string; limit: number | null } | null;
  /** When the count starts again, in Unix milliseconds. Null for what stays used. */
  resetsAt?: number | null;
};

/** What this person can do about the plan. */
export type PlanWayOut =
  | { can: "change"; href: string }
  | {
      can: "ask";
      /** The admins who get the message. */
      adminNames: readonly string[];
      /** When someone asked for this, while it stands. Nobody can ask again until then. */
      askedAt: string | null;
      pending?: boolean;
      failed?: boolean;
      onAsk: () => void;
    };

/** What is left and what this person can do about it, as `usePlanLimit` answers. */
export type PlanLimitProps = { limit: PlanLimit; wayOut: PlanWayOut };

/** From here on, the line is amber. The AI credit uses the same share. */
const LOW_FROM_USED = 0.8;
/** More names than this are counted. */
const SHOWN_ADMINS = 2;

type PlanLimitLevel = "unlimited" | "left" | "low" | "none" | "over" | "notIncluded";

function levelOf({ used, limit }: Pick<PlanLimit, "used" | "limit">): PlanLimitLevel {
  if (limit === null) return "unlimited";
  if (limit <= 0) return "notIncluded";
  if (used > limit) return "over";
  if (used === limit) return "none";
  return used / limit >= LOW_FROM_USED ? "low" : "left";
}

/** Whether nothing more fits, so that the button that adds one has to go. */
export function isPlanLimitReached(limit: PlanLimit | null | undefined) {
  return limit != null && limit.limit !== null && limit.used >= limit.limit;
}

const LEVEL_TONES: Record<PlanLimitLevel, MeterTone> = {
  unlimited: "primary",
  left: "primary",
  low: "warning",
  none: "critical",
  over: "critical",
  notIncluded: "neutral",
};

const LEVEL_TEXT: Record<PlanLimitLevel, string | undefined> = {
  unlimited: undefined,
  left: undefined,
  low: "font-medium text-warning",
  none: "font-medium text-destructive",
  over: "font-medium text-destructive",
  notIncluded: "font-medium",
};

function Line({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <span className="flex min-w-0 items-start gap-1.5">
      <span aria-hidden className="flex h-lh shrink-0 items-center [&_svg]:size-4">
        {icon}
      </span>
      <span className="min-w-0">{children}</span>
    </span>
  );
}

function LevelIcon({ kind, level }: { kind: PlanLimitKind; level: PlanLimitLevel }) {
  if (level === "low") return <WarningIcon weight="fill" className="text-warning" />;
  if (level === "none" || level === "over") {
    return <WarningIcon weight="fill" className="text-destructive" />;
  }
  const Icon = KIND_ICONS[kind];
  return <Icon weight="fill" className="text-primary" />;
}

/** What is left, or why nothing is, in a few words. */
function Headline({ limit, level }: { limit: PlanLimit; level: PlanLimitLevel }) {
  const { kind, used, plan, nextPlan } = limit;
  const max = limit.limit ?? 0;
  if (level === "notIncluded") {
    return nextPlan ? (
      <FormattedMessage {...planComesWithMessages[kind]} values={{ plan: nextPlan.name }} />
    ) : (
      <FormattedMessage {...planNotIncludedMessages[kind]} values={{ plan }} />
    );
  }
  if (level === "over") {
    return <FormattedMessage {...planOverMessages[kind]} values={{ used, plan, limit: max }} />;
  }
  if (level === "none") {
    return <FormattedMessage {...planNoneMessages[kind]} values={{ plan }} />;
  }
  return <FormattedMessage {...planLeftMessages[kind]} values={{ left: max - used, limit: max }} />;
}

/** What helps once nothing is left: the next plan, or when there is more. */
function Help({ limit, level }: { limit: PlanLimit; level: PlanLimitLevel }) {
  const intl = useIntl();
  const { kind, used, plan, nextPlan, resetsAt } = limit;
  const max = limit.limit ?? 0;
  if (level === "notIncluded") {
    return nextPlan ? <FormattedMessage {...messages.yourPlan} values={{ plan }} /> : null;
  }
  // One more has to fit, so one more than what is over has to go.
  if (level === "over" && !resetsAt) {
    return <FormattedMessage {...planOverHelpMessages[kind]} values={{ over: used - max + 1 }} />;
  }
  if (resetsAt) {
    return (
      <FormattedMessage
        {...messages.moreOn}
        values={{ count: max, date: formatDay(resetsAt, intl) }}
      />
    );
  }
  if (!nextPlan) return null;
  return nextPlan.limit === null ? (
    <FormattedMessage {...planNextUnlimitedMessages[kind]} values={{ plan: nextPlan.name }} />
  ) : (
    <FormattedMessage
      {...planNextMoreMessages[kind]}
      values={{ plan: nextPlan.name, limit: nextPlan.limit }}
    />
  );
}

/** "Mina Chen was asked 2 minutes ago." */
function Asked({ adminNames, askedAt }: { adminNames: readonly string[]; askedAt: string }) {
  const intl = useIntl();
  const isNew = useNow() - Date.parse(askedAt) < 60_000;
  const time = <RelativeTime value={askedAt} inSentence />;
  if (adminNames.length === 0) {
    return (
      <FormattedMessage
        {...(isNew ? messages.adminsJustAsked : messages.askedAdmins)}
        values={{ time }}
      />
    );
  }
  const others = adminNames.length - SHOWN_ADMINS;
  const names =
    others > 0
      ? [
          ...adminNames.slice(0, SHOWN_ADMINS),
          intl.formatMessage(messages.andOthers, { count: others }),
        ]
      : adminNames;
  return (
    <FormattedMessage
      {...(isNew ? messages.justAsked : messages.asked)}
      values={{
        count: adminNames.length,
        names: intl.formatList(names, { type: "conjunction" }),
        time,
      }}
    />
  );
}

/** Whether someone asked an admin, and there is nothing more to press. */
export function isPlanAsked(wayOut: PlanWayOut | null | undefined) {
  return wayOut?.can === "ask" && wayOut.askedAt !== null;
}

/** Who was asked and when, or that asking failed. It takes the place of what would help otherwise. */
export function PlanAskNote({ wayOut }: { wayOut: PlanWayOut | null | undefined }) {
  if (wayOut?.can !== "ask") return null;
  if (wayOut.askedAt) {
    return (
      <Line icon={<CheckIcon weight="bold" className="text-success" />}>
        <Asked adminNames={wayOut.adminNames} askedAt={wayOut.askedAt} />
      </Line>
    );
  }
  return wayOut.failed ? (
    <Line icon={<WarningIcon weight="fill" className="text-destructive" />}>
      <span className="font-medium text-destructive">
        <FormattedMessage {...messages.askFailed} />
      </span>
    </Line>
  ) : null;
}

/**
 * How much of one thing the plan has left, beside the button that uses one. Nothing where there is
 * no limit, so it can stand anywhere. Once none is left, `PlanWayOutButton` takes the place of the
 * button. A dialog takes both as `planLimit` of `FormDialog`.
 */
export function PlanLimitLine({
  limit,
  wayOut,
  bar = true,
}: {
  /** Null while it loads, and when billing doesn't answer: nothing is guessed. */
  limit: PlanLimit | null | undefined;
  /** Says who was asked, once someone did. */
  wayOut?: PlanWayOut | null;
  /** Leave the bar out where there is one line of room. */
  bar?: boolean;
}) {
  const intl = useIntl();
  if (!limit) return null;
  const level = levelOf(limit);
  if (level === "unlimited") return null;
  const reached = isPlanLimitReached(limit);
  const max = limit.limit ?? 0;
  return (
    <span data-slot="plan-limit" data-level={level} className="flex min-w-0 flex-col gap-1 text-sm">
      <Line icon={<LevelIcon kind={limit.kind} level={level} />}>
        <span className={LEVEL_TEXT[level]}>
          <Headline limit={limit} level={level} />
        </span>
        {reached ? (
          <span className="block">
            {isPlanAsked(wayOut) ? null : <Help limit={limit} level={level} />}
            <PlanAskNote wayOut={wayOut} />
          </span>
        ) : null}
      </Line>
      {bar && !reached ? (
        <span className="block w-40 max-w-full">
          <Meter
            label={intl.formatMessage(messages.used, { used: limit.used, limit: max })}
            valueLabel={intl.formatMessage(messages.used, { used: limit.used, limit: max })}
            max={max}
            value={limit.used}
            tone={LEVEL_TONES[level]}
          />
        </span>
      ) : null}
    </span>
  );
}

/**
 * The same in one line of text, under the work it stops, such as a string that isn't checked. The
 * way out is a link, because the work itself goes on.
 */
export function PlanLimitSentence({
  limit,
  wayOut,
}: {
  limit: PlanLimit;
  wayOut?: PlanWayOut | null;
}) {
  const level = levelOf(limit);
  if (!isPlanLimitReached(limit)) return null;
  // A count that starts again was simply used up, also when a few checks ran past the end.
  const shown = level === "over" && limit.resetsAt ? "none" : level;
  return (
    <Line icon={<LevelIcon kind={limit.kind} level={shown} />}>
      <span className={LEVEL_TEXT[shown]}>
        <Headline limit={limit} level={shown} />
      </span>
      {" · "}
      <Help limit={limit} level={shown} />{" "}
      {wayOut ? (
        isPlanAsked(wayOut) ? (
          <PlanAskNote wayOut={wayOut} />
        ) : (
          <>
            <PlanWayOutButton wayOut={wayOut} variant="link" size="xs" height="line" />
            <PlanAskNote wayOut={wayOut} />
          </>
        )
      ) : null}
    </Line>
  );
}

/**
 * Change plan for people who can, and Ask an admin for everyone else. It takes the place of the
 * button that the plan has no room for. Nothing once an admin was asked: `PlanAskNote` says that.
 */
export function PlanWayOutButton({
  wayOut,
  variant,
  size,
  height,
  width,
}: {
  wayOut: PlanWayOut | null | undefined;
  variant?: "default" | "outline" | "ghost" | "link";
  size?: "xs" | "sm" | "default";
  height?: "line";
  width?: "full-on-mobile";
}) {
  const look = { variant, size, height, width };
  if (!wayOut) return null;
  if (wayOut.can === "change") {
    return (
      <Button {...look} render={<Link href={wayOut.href} />}>
        <FormattedMessage {...messages.changePlan} />
      </Button>
    );
  }
  if (wayOut.askedAt) return null;
  return (
    <Button {...look} type="button" pending={wayOut.pending} onClick={wayOut.onAsk}>
      {variant === "link" ? null : <ChatCircleDotsIcon data-icon="inline-start" />}
      <FormattedMessage {...messages.askAdmin} />
    </Button>
  );
}

/**
 * The button with who was asked under it, for places without a `PlanLimitLine`, such as where the
 * plan has no AI.
 */
export function PlanWayOutAction(props: Parameters<typeof PlanWayOutButton>[0]) {
  return (
    <span className="inline-flex min-w-0 flex-col items-start gap-1 text-sm">
      <PlanWayOutButton {...props} />
      <PlanAskNote wayOut={props.wayOut} />
    </span>
  );
}

/** What a plan has or doesn't have. */
export type PlanFeatureKind = keyof typeof planFeatureMessages;

/** "Guidelines come with Starter". Says no plan while it isn't known which has it. */
export function PlanFeatureTitle({
  feature,
  neededPlan,
}: {
  feature: PlanFeatureKind;
  neededPlan: string | null | undefined;
}) {
  return neededPlan ? (
    <FormattedMessage {...planFeatureMessages[feature]} values={{ plan: neededPlan }} />
  ) : (
    <FormattedMessage {...planFeatureMissingMessages[feature]} />
  );
}

/** "Your workspace is on Free." */
export function CurrentPlan({ plan }: { plan: string | null | undefined }) {
  return plan ? <FormattedMessage {...messages.yourPlan} values={{ plan }} /> : null;
}

/**
 * Says that the plan doesn't have a feature, which one does, and what this person can do about it.
 * Nothing went wrong, so it isn't red. It takes the place of the work, such as the box of a chat.
 */
export function PlanFeatureNotice({
  feature,
  icon,
  plan,
  neededPlan,
  wayOut,
  variant,
}: {
  feature: PlanFeatureKind;
  /** The icon of the feature. */
  icon: ReactNode;
  /** The name of the workspace's plan. */
  plan: string | null | undefined;
  /** The smallest plan that has it. */
  neededPlan: string | null | undefined;
  wayOut: PlanWayOut | null;
  /** Pass `outline` where the page has another next step. */
  variant?: "default" | "outline";
}) {
  return (
    <span
      data-slot="plan-feature"
      className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm"
    >
      <Line icon={icon}>
        <span className="block font-medium">
          <PlanFeatureTitle feature={feature} neededPlan={neededPlan} />
        </span>
        <span className="block">
          {isPlanAsked(wayOut) ? null : <CurrentPlan plan={plan} />}
          <PlanAskNote wayOut={wayOut} />
        </span>
      </Line>
      <PlanWayOutButton wayOut={wayOut} variant={variant} size="sm" />
    </span>
  );
}

/**
 * How far back the plan shows what people did, and what this person can do to see more. It stands at
 * the end of a list, where the older entries would be. Leave it out while the list has more to load.
 */
export function PlanHistoryNotice({
  days,
  wayOut,
}: {
  days: number;
  /** Null when no plan shows more. */
  wayOut: PlanWayOut | null;
}) {
  return (
    <span
      data-slot="plan-history"
      className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-border px-3 py-2.5 text-sm"
    >
      <Line icon={<ClockCounterClockwiseIcon weight="bold" className="text-primary" />}>
        <span className="block font-medium">
          <FormattedMessage {...messages.historyDays} values={{ days }} />
        </span>
        <span className="block">
          {isPlanAsked(wayOut) ? null : (
            <FormattedMessage {...(wayOut ? messages.historyOlder : messages.historyKept)} />
          )}
          <PlanAskNote wayOut={wayOut} />
        </span>
      </Line>
      <PlanWayOutButton wayOut={wayOut} variant="outline" size="sm" />
    </span>
  );
}

/** The word of the button that closes a dialog once an admin was asked. */
export function ClosePlanAsk() {
  return <FormattedMessage {...messages.close} />;
}

/**
 * The button that uses one of what the plan counts, with what is left beside it. Once none is left,
 * the way out takes the button's place, so that nobody fills in a form for nothing.
 */
export function PlanLimitedAction({
  planLimit,
  children,
}: {
  planLimit: PlanLimitProps | null | undefined;
  /** The button. Left out where each row of the page has its own. */
  children?: ReactNode;
}) {
  if (!planLimit) return children;
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
      <PlanLimitLine {...planLimit} />
      {isPlanLimitReached(planLimit.limit) ? (
        <PlanWayOutButton wayOut={planLimit.wayOut} />
      ) : (
        children
      )}
    </span>
  );
}

/** One limit in a list of all of them: its name, what is left, and a bar. */
export function PlanLimitMeter({
  id,
  label,
  ...limit
}: {
  /** What the plan calls it, such as `seats`. It gives the icon. */
  id?: string;
  /** What is counted, such as Seats. */
  label: string;
} & Pick<PlanLimit, "used" | "limit"> & { plan: string | null }) {
  const intl = useIntl();
  const level = levelOf(limit);
  const { used, plan } = limit;
  const max = limit.limit ?? 0;
  const Icon = id ? METER_ICONS[id] : undefined;
  const words =
    level === "unlimited"
      ? intl.formatMessage(messages.unlimited)
      : level === "notIncluded"
        ? plan
          ? intl.formatMessage(messages.notIncludedShort, { plan })
          : intl.formatMessage(messages.noneIncludedShort)
        : level === "over"
          ? intl.formatMessage(messages.overShort, { used, limit: max })
          : level === "none"
            ? intl.formatMessage(messages.noneShort, { limit: max })
            : intl.formatMessage(messages.leftShort, { left: max - used, limit: max });
  return (
    <span data-slot="plan-limit-meter" className="flex min-w-0 flex-col gap-1.5 text-sm">
      <span className="flex min-w-0 items-center gap-1.5">
        {Icon ? <Icon aria-hidden className="size-4 shrink-0" /> : null}
        <span className="min-w-0 flex-1 truncate">{label}</span>
        <span className={cn("flex shrink-0 items-center gap-1.5 tabular-nums", LEVEL_TEXT[level])}>
          {level === "unlimited" ? (
            <InfinityIcon aria-hidden weight="bold" className="size-4 text-primary" />
          ) : null}
          {words}
        </span>
      </span>
      {level === "unlimited" || level === "notIncluded" ? null : (
        <Meter
          label={label}
          valueLabel={words}
          max={max}
          value={Math.min(used, max)}
          tone={LEVEL_TONES[level]}
        />
      )}
    </span>
  );
}
