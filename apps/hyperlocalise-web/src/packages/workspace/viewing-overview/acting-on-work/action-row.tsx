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
import { Row } from "@/components/ui/layout/row";
import { LanguageList } from "@/components/ui/language";
import { IconTile } from "@/components/ui/icon-tile";
import type { Icon } from "@phosphor-icons/react";
import { useId, type ReactNode } from "react";
import { useIntl } from "react-intl";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/primitives/cn";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title } from "@/components/ui/typography";

import { VISIBLE_LANGUAGES } from "../overview-format";
import type { OverviewLinkRenderer } from "../overview-links";
import { overviewStateMessages as messages } from "../overview-state.messages";

export type OverviewRowTone = "primary" | "warning" | "destructive" | "neutral";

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
  name = title,
  languages,
  detail,
  status,
  statusTone = tone,
  action,
  mark,
  button,
  notice,
  renderLink,
}: {
  icon: Icon;
  tone: OverviewRowTone;
  title: string;
  /** The title for a button, when it needs more words to tell two rows apart. */
  name?: string;
  /** Beside the title, with their flags. */
  languages?: readonly string[];
  detail: ReactNode;
  status?: ReactNode;
  statusTone?: OverviewRowTone;
  action?: OverviewRowAction | null;
  /** What just happened to the row, beside its title. */
  mark?: ReactNode;
  /** A button before the action. It keeps its place, and focus, when the action goes. */
  button?: ReactNode;
  /** Why the button failed, under the row. */
  notice?: ReactNode;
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
        ariaLabel: intl.formatMessage(messages.actionLabel, { action: action.label, title: name }),
      }
    : null;

  return (
    <li
      aria-labelledby={titleId}
      className="flex flex-col gap-3 px-3.5 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3.5"
    >
      <div className="flex min-w-0 flex-1 items-center gap-3.5">
        <IconTile tone={tone === "neutral" ? "subtle" : tone}>
          <RowIcon className="size-4" aria-hidden />
        </IconTile>
        <Rows spacing="0.25u" minWidth="0">
          <Row
            spacing="1.5u"
            spacingY="0.25u"
            alignY="center"
            wrap="wrap"
            constrainChildren={false}
          >
            <Title
              tagName="h3"
              id={titleId}
              typographyRole="row-title"
              breakBehavior="anywhere"
              tone="content"
            >
              {title}
            </Title>
            {languages?.length ? (
              <Text tagName="span" size="small">
                <Box tagName="span" hideBelow="small">
                  <LanguageList locales={languages} limit={VISIBLE_LANGUAGES} />
                </Box>
                <Box tagName="span" hideAbove="small">
                  <LanguageList locales={languages} show="code" limit={VISIBLE_LANGUAGES} />
                </Box>
              </Text>
            ) : null}
          </Row>
          {mark}
          {detail ? (
            <Text size="small" wrapStyle="pretty" breakBehavior="anywhere" tone="subtle">
              {detail}
            </Text>
          ) : null}
        </Rows>
      </div>
      {status || linkProps || button ? (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 sm:justify-end">
          <span className={cn("text-sm font-medium tabular-nums", STATUS_CLASSES[statusTone])}>
            {status}
          </span>
          {button || linkProps ? (
            <span className="flex items-center justify-end gap-2 sm:min-w-[136px]">
              {button}
              {linkProps && action?.external ? (
                <a
                  href={linkProps.href}
                  target="_blank"
                  rel="noreferrer"
                  className={linkProps.className}
                  aria-label={linkProps.ariaLabel}
                >
                  {action.label}
                </a>
              ) : linkProps ? (
                renderLink({ ...linkProps, children: action?.label })
              ) : null}
            </span>
          ) : null}
        </div>
      ) : null}
      {notice ? <Box width="full">{notice}</Box> : null}
    </li>
  );
}
