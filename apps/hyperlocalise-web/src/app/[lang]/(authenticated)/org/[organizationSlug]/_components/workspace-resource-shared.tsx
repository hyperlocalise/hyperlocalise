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
import type { ComponentProps, ReactNode } from "react";
import { useIntl } from "react-intl";

import {
  PROJECT_ICON_TILE_CLASS,
  projectIconSwatchStyle,
} from "@/components/project-icon/project-icon-tile";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { SelectTrigger } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Title, TypographyP } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";
import { defaultProjectIcon } from "@/lib/projects/project-icon";

import { workspaceResourceSharedMessages as messages } from "./workspace-resource-shared.messages";
import { createElement, useId } from "react";
import {
  BookOpenIcon,
  DatabaseIcon,
  FileTextIcon,
  TextTIcon,
  type Icon,
} from "@phosphor-icons/react";

export type { Icon };

export type Tone = "safe" | "watch" | "risk" | "info";

const RESOURCE_IDENTITY_ICONS = {
  glossary: BookOpenIcon,
  memory: DatabaseIcon,
  guideline: FileTextIcon,
  dictionary: TextTIcon,
} as const;

export function WorkspaceResourceIdentity({
  id,
  kind,
  name,
  description,
  children,
}: {
  id: string;
  kind: keyof typeof RESOURCE_IDENTITY_ICONS;
  name: ReactNode;
  description?: string | null;
  children?: ReactNode;
}) {
  const ResourceIcon = RESOURCE_IDENTITY_ICONS[kind];
  const { color } = defaultProjectIcon(id);

  return (
    <Row spacing="1u" alignY="center">
      <span
        className={cn(
          "flex size-8 shrink-0 items-center justify-center rounded-lg",
          PROJECT_ICON_TILE_CLASS,
        )}
        style={projectIconSwatchStyle(color)}
        aria-hidden
      >
        <ResourceIcon className="size-4" />
      </span>
      <Box minWidth="0">
        <Rows spacing="0">
          <div className="truncate font-medium text-foreground [&_a]:underline-offset-2 [&_a:hover]:underline">
            {name}
          </div>
          {description ? (
            <TypographyP size="xsmall" tone="subtle" title={description} lineClamp={1}>
              {description}
            </TypographyP>
          ) : null}
          {children}
        </Rows>
      </Box>
    </Row>
  );
}

type WorkspacePageShellProps = ComponentProps<"main">;

export function WorkspacePageShell({ children, className, ...props }: WorkspacePageShellProps) {
  return (
    <main className={cn("flex w-full flex-col gap-4", className)} {...props}>
      {children}
    </main>
  );
}

export function WorkspaceResourceSection({
  title,
  count,
  headerActions,
  children,
}: {
  title: string;
  count?: number;
  headerActions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Rows tagName="section" aria-label={title} spacing="1u" minWidth="0">
      <Row spacing="1u" alignY="center" alignX="spaceBetween" collapseBelow="small">
        <Title tagName="h2" size="xxsmall" weight="medium" tone="content">
          {title}
          {count === undefined ? null : (
            <span className="ms-2 font-normal tabular-nums text-muted-foreground">{count}</span>
          )}
        </Title>
        {headerActions ? <div className="min-w-0 sm:max-w-sm">{headerActions}</div> : null}
      </Row>
      {children}
    </Rows>
  );
}

export function WorkspaceResourceListFrame({
  children,
  className,
  ...props
}: ComponentProps<"div">) {
  return (
    <div className={cn("overflow-hidden rounded-lg border border-border", className)} {...props}>
      {children}
    </div>
  );
}

export function WorkspaceResourceEmpty({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <Box
      display="flex"
      flexDirection="column"
      alignY="start"
      spacing="1.5u"
      paddingX="2u"
      paddingY="4u"
    >
      <div className="space-y-1">
        <TypographyP size="small" weight="medium" tone="content">
          {title}
        </TypographyP>
        {description ? (
          <TypographyP wrapStyle="pretty" className="max-w-lg" size="small" tone="subtle">
            {description}
          </TypographyP>
        ) : null}
      </div>
      {action}
    </Box>
  );
}

export const workspaceResourceRowClassName =
  "grid gap-2 px-4 py-3 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_7rem_8rem] md:items-center";

type WorkspaceFilterControlProps = {
  id: string;
  "aria-labelledby": string;
};

type WorkspaceFilterFieldProps = {
  label: string;
  className?: string;
} & (
  | { children: ReactNode; renderControl?: never; controlId?: never; labelId?: never }
  | {
      children?: never;
      renderControl: (controlProps: WorkspaceFilterControlProps) => ReactNode;
      controlId?: string;
      labelId?: string;
    }
);

export function WorkspaceFilterField({
  label,
  className,
  children,
  renderControl,
  controlId,
  labelId,
}: WorkspaceFilterFieldProps) {
  const id = useId();
  const fieldControlId = controlId ?? `${id}-control`;
  const fieldLabelId = labelId ?? `${id}-label`;
  const labelClassName = "text-xs font-medium text-muted-foreground";

  return (
    <Field className={cn("grid min-w-0 gap-1.5", className)}>
      {renderControl ? (
        <>
          <FieldLabel id={fieldLabelId} htmlFor={fieldControlId} className={labelClassName}>
            {label}
          </FieldLabel>
          {renderControl({ id: fieldControlId, "aria-labelledby": fieldLabelId })}
        </>
      ) : (
        <>
          <span className={labelClassName}>{label}</span>
          {children}
        </>
      )}
    </Field>
  );
}

export const workspaceFilterTriggerClassName =
  "h-9 min-h-9 w-full border-border bg-transparent px-3 text-sm data-[size=default]:h-9";

export function WorkspaceFilterSelectTrigger({
  className,
  ...props
}: ComponentProps<typeof SelectTrigger>) {
  return <SelectTrigger className={cn(workspaceFilterTriggerClassName, className)} {...props} />;
}

export function toneClass(tone: Tone) {
  switch (tone) {
    case "safe":
      return "border-success-border bg-success-muted text-success";
    case "watch":
      return "border-warning-border bg-warning-muted text-warning";
    case "risk":
      return "border-destructive-border bg-destructive-muted text-destructive";
    default:
      return "border-info-border bg-info-muted text-info";
  }
}

/**
 * Who shows the page's title.
 *
 * - `shell`: the app shell breadcrumb already names the page (Projects, Glossaries, …). The
 *   header keeps a screen-reader-only `h1` so the document still has one.
 * - `visible`: the shell does not name what is on screen (a HyperLab experiment, a team), so
 *   the header shows the `h1`, with an optional decorative icon and description.
 */
export type PageHeaderTitleVisibility = "shell" | "visible";

type PageHeaderBaseProps = {
  title: string;
  /** A short state label shown before the actions, such as "Read only". */
  statusLabel?: string;
  /** Page-level actions. The primary action goes last so it sits at the end of the row. */
  actions?: ReactNode;
  /** Toolbar content, such as search and filters, shown at the start of the controls row. */
  children?: ReactNode;
};

type ShellTitlePageHeaderProps = PageHeaderBaseProps & {
  titleVisibility?: "shell";
  icon?: never;
  description?: never;
};

type VisibleTitlePageHeaderProps = PageHeaderBaseProps & {
  titleVisibility: "visible";
  /** Decorative; hidden from assistive technology so it never joins the title's name. */
  icon?: Icon;
  description?: ReactNode;
};

export type PageHeaderProps = ShellTitlePageHeaderProps | VisibleTitlePageHeaderProps;

export function PageHeader(props: PageHeaderProps) {
  const { title, statusLabel, actions, children } = props;
  const visible = props.titleVisibility === "visible";
  const hasControls = Boolean(children || statusLabel || actions);

  if (!visible) {
    return (
      <>
        <PageHeaderTitle visibility="shell">{title}</PageHeaderTitle>
        {hasControls ? (
          <div
            data-slot="page-header"
            className={cn(
              "flex flex-col gap-3 sm:flex-row sm:items-center",
              children ? "sm:justify-between" : "sm:justify-end",
            )}
          >
            {children ? (
              <Box minWidth="0" flexSize="grow">
                {children}
              </Box>
            ) : null}
            <PageHeaderActions statusLabel={statusLabel}>{actions}</PageHeaderActions>
          </div>
        ) : null}
      </>
    );
  }

  return (
    <header data-slot="page-header" className="flex flex-col gap-3">
      <Row spacing="1.5u" alignY="start" alignX="spaceBetween" collapseBelow="small">
        <Box display="flex" minWidth="0" flexSize="grow" alignY="start" spacing="1u">
          {props.icon
            ? createElement(props.icon, {
                "aria-hidden": true,
                className: "mt-1 size-5 shrink-0 text-muted-foreground",
              })
            : null}
          <Rows spacing="0.5u" minWidth="0">
            <PageHeaderTitle visibility="visible">{title}</PageHeaderTitle>
            {props.description ? (
              <PageHeaderDescription>{props.description}</PageHeaderDescription>
            ) : null}
          </Rows>
        </Box>
        <PageHeaderActions statusLabel={statusLabel}>{actions}</PageHeaderActions>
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
      className={cn(visibility === "shell" ? "sr-only" : "break-words")}
    >
      {children}
    </Title>
  );
}

export function PageHeaderDescription({ children }: { children: ReactNode }) {
  return (
    <TypographyP
      data-slot="page-header-description"
      size="small"
      tone="subtle"
      wrapStyle="pretty"
      className="max-w-prose"
    >
      {children}
    </TypographyP>
  );
}

export function PageHeaderStatus({ children }: { children: ReactNode }) {
  return (
    <Badge
      data-slot="page-header-status"
      variant="outline"
      className="h-8 rounded-lg border-border bg-muted text-subtle-foreground"
    >
      {children}
    </Badge>
  );
}

/** Status first, then actions; the primary action should be the last child. */
export function PageHeaderActions({
  statusLabel,
  children,
}: {
  statusLabel?: string;
  children?: ReactNode;
}) {
  if (!statusLabel && !children) {
    return null;
  }

  return (
    <div
      data-slot="page-header-actions"
      className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end"
    >
      {statusLabel ? <PageHeaderStatus>{statusLabel}</PageHeaderStatus> : null}
      {children}
    </div>
  );
}

export function MetricsGrid({
  metrics,
}: {
  metrics: readonly { label: string; value: string; detail: string; tone: Tone }[];
}) {
  return (
    <section className="grid gap-3 md:grid-cols-3">
      {metrics.map((metric) => (
        <Card
          key={metric.label}
          className="rounded-lg border border-border bg-muted py-0 text-foreground ring-0"
        >
          <CardContent className="px-4 py-4">
            <TypographyP size="small" tone="subtle">
              {metric.label}
            </TypographyP>
            <div className="mt-3 flex items-end justify-between gap-4">
              <TypographyP className="font-heading text-3xl" weight="medium" tone="content">
                {metric.value}
              </TypographyP>
              <Badge variant="outline" className={cn("rounded-full", toneClass(metric.tone))}>
                {metric.detail}
              </Badge>
            </div>
          </CardContent>
        </Card>
      ))}
    </section>
  );
}

export function ProgressBar({ value, tone }: { value: number; tone: Tone }) {
  const intl = useIntl();

  return (
    <div
      className="h-2 overflow-hidden rounded-full bg-skeleton"
      aria-label={intl.formatMessage(messages.progressComplete, { value })}
    >
      <div
        className={cn(
          "h-full rounded-full",
          tone === "safe" && "bg-success-solid",
          tone === "watch" && "bg-warning-solid",
          tone === "risk" && "bg-destructive-solid",
          tone === "info" && "bg-info-solid",
        )}
        style={{ width: `${value}%` }}
      />
    </div>
  );
}

export function ResourceCard({
  title,
  description,
  icon,
  children,
}: {
  title: string;
  description: string;
  icon: Icon;
  children: ReactNode;
}) {
  return (
    <Card className="rounded-lg border border-border bg-muted py-0 text-foreground ring-0">
      <CardHeader className="px-5 py-5">
        <Row spacing="2u" alignX="spaceBetween" alignY="start" width="auto">
          <div>
            <CardTitle className="text-xl text-foreground">{title}</CardTitle>
            <CardDescription className="mt-1 text-muted-foreground">{description}</CardDescription>
          </div>
          {createElement(icon, { className: "mt-1 size-5 text-muted-foreground" })}
        </Row>
      </CardHeader>
      <Separator className="bg-skeleton" />
      <CardContent className="px-0 pb-3">{children}</CardContent>
    </Card>
  );
}
