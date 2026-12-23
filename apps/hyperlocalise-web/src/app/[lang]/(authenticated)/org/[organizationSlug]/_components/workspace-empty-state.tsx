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
import { useId, type ReactNode } from "react";
import { FormattedMessage } from "react-intl";
import type { Icon } from "@phosphor-icons/react";

import { cn } from "@/lib/primitives/cn";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title } from "@/components/ui/typography";

import { workspaceEmptyStateMessages as messages } from "./workspace-empty-state.messages";

/** Delay between sketch rows; matches the unicorn's hop in `empty-state-unicorn`. */
const ROW_STAGGER_SECONDS = 0.6;

type WorkspaceEmptyStateFeature = {
  icon: Icon;
  title: ReactNode;
  description: ReactNode;
};

/**
 * A first-run explainer for an empty workspace list: what the feature is for,
 * how Hyperlocalise uses it, and one action to create the first item. The copy
 * sits beside an animated sketch, with the points in a row below.
 */
export function WorkspaceEmptyState({
  title,
  description,
  features,
  preview,
  action,
  secondaryAction,
  className,
}: {
  title: ReactNode;
  description: ReactNode;
  /** What the feature does and how Hyperlocalise uses it; three reads best. */
  features: readonly WorkspaceEmptyStateFeature[];
  /** A decorative sketch beside the copy; `WorkspaceEmptyStateSheet` is its usual frame. */
  preview: ReactNode;
  action: ReactNode;
  secondaryAction?: ReactNode;
  className?: string;
}) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className={cn(
        "flex w-full flex-col gap-10 py-4 animate-in duration-enter ease-out-quint fade-in-0 motion-safe:slide-in-from-bottom-2",
        className,
      )}
    >
      <div className="grid items-center gap-8 md:grid-cols-2 md:gap-12">
        <Rows spacing="0" alignX="start">
          <Text size="xsmall" weight="medium" tone="subtle">
            <FormattedMessage {...messages.eyebrow} />
          </Text>
          <Title
            id={titleId}
            tagName="h2"
            typographyRole="page-title"
            className="mt-2 leading-tight tracking-tight text-balance text-foreground"
          >
            {title}
          </Title>
          <Text
            tagName="p"
            size="small"
            tone="subtle"
            className="mt-3 max-w-md leading-6 text-pretty"
          >
            {description}
          </Text>
          <Box display="flex" flexWrap="wrap" alignY="center" spacing="1u" paddingTop="3u">
            {action}
            {secondaryAction}
          </Box>
        </Rows>
        <div
          aria-hidden="true"
          className="relative flex aspect-[5/3] items-center justify-center overflow-hidden rounded-2xl bg-linear-to-br from-primary/20 via-accent/60 to-transparent"
        >
          {preview}
        </div>
      </div>
      <ul className="grid gap-6 border-t border-border pt-8 sm:grid-cols-3">
        {features.map(
          ({ icon: FeatureIcon, title: featureTitle, description: featureDescription }, index) => (
            <Rows tagName="li" key={index} spacing="1.5u">
              <span className="flex size-8 items-center justify-center rounded-lg bg-muted text-foreground">
                <FeatureIcon className="size-4" />
              </span>
              <Rows spacing="0.5u">
                <Text size="small" weight="medium" tone="content">
                  {featureTitle}
                </Text>
                <Text lineHeight="loose" size="small" wrapStyle="pretty" tone="subtle">
                  {featureDescription}
                </Text>
              </Rows>
            </Rows>
          ),
        )}
      </ul>
    </section>
  );
}

/** The floating sheet a `WorkspaceEmptyState` preview sketches its content on. */
export function WorkspaceEmptyStateSheet({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex w-[min(18rem,80%)] flex-col gap-2 rounded-xl bg-popover p-3 shadow-floating ring-1 ring-border",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** A stand-in for a line of text in a sketch row. Pass `delay` when the unicorn writes it. */
export function WorkspaceEmptyStateLine({
  width,
  delay,
}: {
  /** A width class, such as `w-16`. */
  width: string;
  delay?: { animationDelay: string };
}) {
  return (
    <span
      className={cn(
        "h-1.5 shrink-0 rounded-full",
        delay ? "empty-state-fill bg-primary-solid/70" : "bg-foreground/60",
        width,
      )}
      style={delay}
    />
  );
}

/** The small icon that pops in at the end of a sketch row once it is finished. */
export function WorkspaceEmptyStateMark({
  delay,
  children,
}: {
  delay: { animationDelay: string };
  children: ReactNode;
}) {
  return (
    <span className="empty-state-pop ms-auto flex" style={delay}>
      {children}
    </span>
  );
}

/**
 * Four sketch rows the unicorn works through: it hops down one row at a time,
 * and `renderRow` finishes each row as it lands (pass `delay` to the row's
 * animated parts). It plays once and rests on the last row. Rows are a fixed height so the hops
 * line up.
 */
export function WorkspaceEmptyStateRows<Row>({
  rows,
  renderRow,
}: {
  rows: readonly Row[];
  renderRow: (row: Row, delay: { animationDelay: string }) => ReactNode;
}) {
  return (
    <Box position="relative" display="flex" flexDirection="column" spacing="0.75u">
      <span className="empty-state-unicorn absolute inset-x-0 top-0 flex h-6 items-center justify-end rounded-md bg-primary-muted">
        {/* Not `AgentPulse`: no agent is working here. */}
        <img
          src="/images/unicorn.svg"
          alt=""
          draggable={false}
          className="-me-12 size-14 shrink-0 rtl:-scale-x-100"
        />
      </span>
      {rows.map((row, index) => (
        <div key={index} className="relative flex h-6 items-center gap-2 px-2">
          {renderRow(row, { animationDelay: `${index * ROW_STAGGER_SECONDS}s` })}
        </div>
      ))}
    </Box>
  );
}
