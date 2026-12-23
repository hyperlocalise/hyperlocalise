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
import type { Icon } from "@phosphor-icons/react";
import { useId, type ReactNode } from "react";
import { useIntl } from "react-intl";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/primitives/cn";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title } from "@/components/ui/typography";

import { overviewStateMessages as messages } from "./overview-state.messages";

export type OverviewLinkRenderer = (props: {
  href: string;
  className?: string;
  children: ReactNode;
  onClick?: () => void;
  ariaLabel?: string;
}) => ReactNode;

export type OverviewRowTone = "primary" | "warning" | "destructive" | "neutral";

const TILE_CLASSES: Record<OverviewRowTone, string> = {
  primary: "bg-primary-muted text-primary",
  warning: "bg-warning-muted text-warning",
  destructive: "bg-destructive-muted text-destructive",
  neutral: "bg-muted text-muted-foreground",
};

const STATUS_CLASSES: Record<OverviewRowTone, string> = {
  primary: "text-primary",
  warning: "text-warning",
  destructive: "text-destructive",
  neutral: "text-muted-foreground",
};

export type OverviewRowAction = {
  label: string;
  href: string;
  variant: "default" | "outline" | "link";
  /** Opens another site in a new tab. */
  external?: boolean;
};

/** One thing to act on: what it is, how urgent it is, and the button that opens it. */
export function OverviewActionRow({
  icon: RowIcon,
  tone,
  title,
  detail,
  status,
  statusTone = tone,
  action,
  renderLink,
}: {
  icon: Icon;
  tone: OverviewRowTone;
  title: string;
  detail: string;
  status?: string | null;
  statusTone?: OverviewRowTone;
  action?: OverviewRowAction | null;
  renderLink: OverviewLinkRenderer;
}) {
  const intl = useIntl();
  const titleId = useId();
  const linkProps = action
    ? {
        href: action.href,
        className: cn(
          buttonVariants({ variant: action.variant, size: "sm" }),
          action.variant === "link" && "h-8 px-3",
        ),
        // Rows share button texts, so the name also says which row this is.
        ariaLabel: intl.formatMessage(messages.actionLabel, { action: action.label, title }),
      }
    : null;

  return (
    <li
      aria-labelledby={titleId}
      className="flex flex-col gap-3 rounded-xl border border-border bg-card px-3.5 py-3 sm:flex-row sm:items-center sm:gap-3.5"
    >
      <div className="flex min-w-0 flex-1 items-center gap-3.5">
        <span
          className={cn(
            "flex size-[34px] shrink-0 items-center justify-center rounded-xl",
            TILE_CLASSES[tone],
          )}
        >
          <RowIcon className="size-[18px]" aria-hidden />
        </span>
        <Rows spacing="0.25u" minWidth="0">
          <Title
            tagName="h2"
            id={titleId}
            size="xxsmall"
            weight="medium"
            breakBehavior="anywhere"
            tone="content"
          >
            {title}
          </Title>
          {detail ? (
            <Text size="small" wrapStyle="pretty" breakBehavior="anywhere" tone="subtle">
              {detail}
            </Text>
          ) : null}
        </Rows>
      </div>
      {status || linkProps ? (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 sm:justify-end">
          <span className={cn("text-sm font-medium tabular-nums", STATUS_CLASSES[statusTone])}>
            {status}
          </span>
          {linkProps ? (
            <span className="flex justify-end sm:min-w-[136px]">
              {action?.external ? (
                <a
                  href={linkProps.href}
                  target="_blank"
                  rel="noreferrer"
                  className={linkProps.className}
                  aria-label={linkProps.ariaLabel}
                >
                  {action.label}
                </a>
              ) : (
                renderLink({ ...linkProps, children: action?.label })
              )}
            </span>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}
