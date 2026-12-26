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
// Server components render this file, and the package's main entry needs React context.
import { ArrowLeftIcon } from "@phosphor-icons/react/ssr";
import { createElement, type ReactElement, type ReactNode } from "react";

import { cn } from "@/lib/primitives/cn";

import { Badge } from "./badge";
import { Button } from "./button";
import { Box } from "./layout/box";
import { Column } from "./layout/column";
import { Row } from "./layout/row";
import { Rows } from "./layout/rows";
import { PageActions } from "./page-actions";
import { Text, Title, TypographyP } from "./typography";

/**
 * Who shows the page's title.
 *
 * - `shell`: the app shell breadcrumb already names the page (Projects, Glossaries, …). The
 *   header keeps a screen-reader-only `h1` so the document still has one.
 * - `visible`: the shell does not name what is on screen (a HyperLab experiment, a team), or the
 *   page has a description to go with its name (settings), so the header shows the `h1`.
 */
export type PageHeaderTitleVisibility = "shell" | "visible";

type PageHeaderBaseProps = {
  title: ReactNode;
  /** A short state label shown before the actions, such as "Read only". */
  statusLabel?: string;
  /** Page-level actions. The primary action goes last so it sits at the end of the row. */
  actions?: ReactNode;
  /**
   * What goes before the actions but stays at the top on a phone: search, filters, a badge, and
   * buttons that are not the reason people came.
   */
  controls?: ReactNode;
  /** Toolbar content, such as search and filters, shown at the start of the controls row. */
  children?: ReactNode;
};

type ShellTitlePageHeaderProps = PageHeaderBaseProps & {
  titleVisibility?: "shell";
  icon?: never;
  back?: never;
  badge?: never;
  description?: never;
  meta?: never;
};

type VisibleTitlePageHeaderProps = PageHeaderBaseProps & {
  titleVisibility: "visible";
  /** Decorative; hidden from assistive technology so it never joins the title's name. */
  icon?: Icon;
  /** The way back to the list a detail page belongs to. `link` is an empty link element. */
  back?: { label: ReactNode; link: ReactElement };
  /** Beside the title: a `Badge`, or a menu that changes the resource's status. */
  badge?: ReactNode;
  description?: ReactNode;
  /** Facts about the resource on one line, such as counts, under the description. */
  meta?: ReactNode;
};

export type PageHeaderProps = ShellTitlePageHeaderProps | VisibleTitlePageHeaderProps;

/** The top of a page: its single `h1`, and what people can do with the whole page. */
export function PageHeader(props: PageHeaderProps) {
  const { title, statusLabel, controls, actions, children } = props;

  if (props.titleVisibility !== "visible") {
    const hasControls = Boolean(children || statusLabel || controls || actions);
    return (
      <>
        <PageHeaderTitle visibility="shell">{title}</PageHeaderTitle>
        {hasControls ? (
          <div
            data-slot="page-header"
            className={cn(
              "flex flex-col gap-3 sm:flex-row sm:items-center",
              // On a phone the actions move to the bottom bar, which can leave nothing here.
              "not-has-[>:not(:empty)]:hidden",
              children ? "sm:justify-between" : "sm:justify-end",
            )}
          >
            {children ? (
              <Box minWidth="0" flexSize="grow">
                {children}
              </Box>
            ) : null}
            <PageHeaderActions statusLabel={statusLabel} controls={controls}>
              {actions}
            </PageHeaderActions>
          </div>
        ) : null}
      </>
    );
  }

  const { back, icon, badge, description, meta } = props;
  return (
    <header data-slot="page-header" className="flex flex-col gap-3">
      {back ? (
        <Button variant="ghost" size="sm" width="content" flushStart render={back.link}>
          <ArrowLeftIcon data-icon="inline-start" className="rtl:rotate-180" />
          {back.label}
        </Button>
      ) : null}
      <Row
        spacing="1.5u"
        alignY="start"
        alignX="spaceBetween"
        wrap="wrap"
        constrainChildren={false}
        collapseBelow="small"
      >
        {/* Actions too wide to sit beside this much title go below it. */}
        <Column width="fluid" minWidth="16rem">
          <Box display="flex" minWidth="0" alignY="start" spacing="1u">
            {icon
              ? createElement(icon, {
                  "aria-hidden": true,
                  className: "mt-1 size-5 shrink-0 text-muted-foreground",
                })
              : null}
            <Rows spacing="0.5u" minWidth="0">
              {badge ? (
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                  <PageHeaderTitle visibility="visible">{title}</PageHeaderTitle>
                  {badge}
                </div>
              ) : (
                <PageHeaderTitle visibility="visible">{title}</PageHeaderTitle>
              )}
              {description ? <PageHeaderDescription>{description}</PageHeaderDescription> : null}
              {meta ? (
                <Text tagName="div" data-slot="page-header-meta" size="small" tone="subtle">
                  <Row
                    spacing="1u"
                    spacingY="0.5u"
                    alignY="center"
                    wrap="wrap"
                    constrainChildren={false}
                  >
                    {meta}
                  </Row>
                </Text>
              ) : null}
            </Rows>
          </Box>
        </Column>
        <PageHeaderActions statusLabel={statusLabel} controls={controls}>
          {actions}
        </PageHeaderActions>
      </Row>
      {children ? <Box minWidth="0">{children}</Box> : null}
    </header>
  );
}

/** The page's single `h1`. Shell-owned titles stay in the accessibility tree only. */
export function PageHeaderTitle({
  visibility,
  children,
}: {
  visibility: PageHeaderTitleVisibility;
  children: ReactNode;
}) {
  return (
    <Title
      tagName="h1"
      typographyRole="page-title"
      data-slot="page-header-title"
      wrapStyle="balance"
      minWidth="0"
      breakBehavior="word"
      visuallyHidden={visibility === "shell"}
    >
      {children}
    </Title>
  );
}

export function PageHeaderDescription({ children }: { children: ReactNode }) {
  return (
    <TypographyP
      maxWidth="34rem"
      data-slot="page-header-description"
      size="small"
      tone="subtle"
      wrapStyle="pretty"
    >
      {children}
    </TypographyP>
  );
}

export function PageHeaderStatus({ children }: { children: ReactNode }) {
  return (
    <Badge data-slot="page-header-status" intent="neutral" appearance="muted">
      {children}
    </Badge>
  );
}

/** Status first, then controls, then actions; the primary action should be the last child. */
export function PageHeaderActions({
  statusLabel,
  controls,
  children,
}: {
  statusLabel?: string;
  controls?: ReactNode;
  children?: ReactNode;
}) {
  if (!statusLabel && !controls && !children) {
    return null;
  }

  return (
    <div
      data-slot="page-header-actions"
      className="flex max-w-full flex-wrap items-center gap-2 empty:hidden sm:justify-end"
    >
      {statusLabel ? <PageHeaderStatus>{statusLabel}</PageHeaderStatus> : null}
      {controls}
      {children ? <PageActions>{children}</PageActions> : null}
    </div>
  );
}
