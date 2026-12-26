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
import type { ReactNode } from "react";
import { CaretRightIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item";
import { Rows } from "@/components/ui/layout/rows";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import type { OverviewLinkRenderer } from "../overview-links";

export function OverviewListRow({
  title,
  description,
  secondary,
  avatar,
  badge,
  timestamp,
  footer,
  href,
  onClick,
  renderLink,
}: {
  title: string;
  description: string;
  secondary?: ReactNode;
  avatar?: ReactNode;
  badge: ReactNode;
  timestamp?: string | null;
  footer?: ReactNode;
  href: string | null;
  onClick?: () => void;
  renderLink: OverviewLinkRenderer;
}) {
  const intl = useIntl();
  const date = timestamp ? new Date(timestamp) : null;
  const item = (
    <Item size="xs">
      {avatar ? <ItemMedia>{avatar}</ItemMedia> : null}
      <ItemContent>
        <Tooltip whenTruncated>
          <TooltipTrigger render={<ItemTitle lineClamp={2} />}>{title}</TooltipTrigger>
          <TooltipContent>{title}</TooltipContent>
        </Tooltip>
        {description ? <ItemDescription size="xsmall">{description}</ItemDescription> : null}
        {secondary ? <ItemDescription size="xsmall">{secondary}</ItemDescription> : null}
      </ItemContent>
      <Rows spacing="0.5u" alignX="end">
        {badge}
        {date && !Number.isNaN(date.getTime()) ? (
          <Tooltip>
            <TooltipTrigger
              render={
                <time
                  dateTime={timestamp ?? undefined}
                  className="max-w-28 text-end text-xs leading-tight text-muted-foreground"
                />
              }
            >
              {intl.formatDate(date, {
                month: "short",
                day: "numeric",
                hour: "numeric",
                minute: "2-digit",
              })}
            </TooltipTrigger>
            <TooltipContent>
              {intl.formatDate(date, { dateStyle: "medium", timeStyle: "short" })}
            </TooltipContent>
          </Tooltip>
        ) : null}
      </Rows>
      {href ? (
        <ItemActions>
          <CaretRightIcon className="size-4 text-subtle-foreground rtl:rotate-180" aria-hidden />
        </ItemActions>
      ) : null}
    </Item>
  );
  const row = footer ? (
    <>
      {item}
      <div className="px-3 pb-3 empty:hidden">{footer}</div>
    </>
  ) : (
    item
  );

  return (
    <li className="first:rounded-t-xl last:rounded-b-xl">
      {href
        ? renderLink({
            href,
            onClick,
            className:
              "block rounded-[inherit] hover:bg-accent-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
            children: row,
          })
        : row}
    </li>
  );
}
