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
import * as React from "react";
import { renderElement, type RenderProp } from "@ui-sdk/react/primitive";
import { FormattedMessage, useIntl } from "react-intl";

import { NextIcon } from "@/components/ui/app-icons";
import { type WithoutStyling, withoutLayoutOverrides } from "@/components/ui/layout/tokens";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/primitives/cn";
import { DotsThreeCircleIcon } from "@phosphor-icons/react";
import { breadcrumbMessages } from "@/components/ui/breadcrumb.messages";

/** Where a page sits, with links to the pages above it. The app shell already shows one. */
function Breadcrumb(props: WithoutStyling<React.ComponentProps<"nav">>) {
  const intl = useIntl();

  return (
    <nav
      aria-label={intl.formatMessage(breadcrumbMessages.navLabel)}
      {...withoutLayoutOverrides(props)}
      data-slot="breadcrumb"
      className="flex min-w-0 items-center"
    />
  );
}

/**
 * A narrow screen has room for the page itself, then for the page above it. The items and the
 * separators are siblings, so from the end they are: page, separator, page above, separator.
 */
const hiddenWhenNarrow =
  "max-lg:nth-last-[n+6]:hidden max-md:nth-last-[n+4]:hidden max-sm:nth-last-[n+2]:hidden";

/**
 * The way back to the page someone came from, before a path that does not hold that page. Its name
 * is cut off before the path is. A phone has no room for both.
 */
function BreadcrumbOrigin({ children }: { children: React.ReactNode }) {
  return (
    <div
      data-slot="breadcrumb-origin"
      className="me-1 hidden max-w-32 shrink-0 items-center gap-1 sm:flex lg:max-w-48 [&>a]:min-w-0 [&>a]:shrink"
    >
      {children}
      <Separator orientation="vertical" length="short" />
    </div>
  );
}

/** Keeps the path on one line. On a narrow screen only its last steps show. */
function BreadcrumbList(props: WithoutStyling<React.ComponentProps<"ol">>) {
  return (
    <ol
      {...withoutLayoutOverrides(props)}
      data-slot="breadcrumb-list"
      className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground sm:gap-2"
    />
  );
}

/**
 * One step of the path, with the icon of its page or of the thing it names. A long name is cut off,
 * and the last step gets the most room.
 */
function BreadcrumbItem({
  icon,
  children,
  ...props
}: WithoutStyling<React.ComponentProps<"li">> & {
  /** Decorative, because the name beside it says the same. */
  icon?: React.ReactNode;
}) {
  return (
    <li
      {...withoutLayoutOverrides(props)}
      data-slot="breadcrumb-item"
      className={cn(
        "inline-flex max-w-36 min-w-0 shrink items-center gap-1.5 md:max-w-44",
        "last:max-w-[min(100%,14rem)] last:text-foreground sm:last:max-w-xs md:last:max-w-sm",
        "[&>svg]:size-4 [&>svg]:shrink-0",
        hiddenWhenNarrow,
      )}
    >
      {icon}
      {children}
    </li>
  );
}

function BreadcrumbLink({
  render,
  ...props
}: WithoutStyling<React.ComponentProps<"a">> & { render?: RenderProp }) {
  return renderElement(
    "a",
    {
      ...withoutLayoutOverrides(props),
      "data-slot": "breadcrumb-link",
      className: "block truncate font-medium transition-colors hover:text-foreground",
    },
    render,
  );
}

/**
 * The page people are on. It also works on its own, when there is nothing above the page.
 * `current={false}` is for a step in the middle that has no page of its own.
 */
function BreadcrumbPage({
  current = true,
  ...props
}: WithoutStyling<React.ComponentProps<"span">> & { current?: boolean }) {
  return (
    <span
      {...(current && { role: "link", "aria-disabled": true, "aria-current": "page" })}
      {...withoutLayoutOverrides(props)}
      data-slot="breadcrumb-page"
      className={cn(
        "block truncate font-semibold text-foreground",
        current ? "text-base" : "text-sm",
      )}
    />
  );
}

function BreadcrumbSeparator({ children, ...props }: WithoutStyling<React.ComponentProps<"li">>) {
  return (
    <li
      {...withoutLayoutOverrides(props)}
      data-slot="breadcrumb-separator"
      role="presentation"
      aria-hidden="true"
      className={cn("[&>svg]:size-3.5", hiddenWhenNarrow)}
    >
      {children ?? <NextIcon />}
    </li>
  );
}

function BreadcrumbEllipsis(props: WithoutStyling<React.ComponentProps<"span">>) {
  return (
    <span
      {...withoutLayoutOverrides(props)}
      data-slot="breadcrumb-ellipsis"
      role="presentation"
      aria-hidden="true"
      className="flex size-5 items-center justify-center [&>svg]:size-4"
    >
      <DotsThreeCircleIcon />
      <span className="sr-only">
        <FormattedMessage {...breadcrumbMessages.more} />
      </span>
    </span>
  );
}

export {
  Breadcrumb,
  BreadcrumbList,
  BreadcrumbOrigin,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbPage,
  BreadcrumbSeparator,
  BreadcrumbEllipsis,
};
