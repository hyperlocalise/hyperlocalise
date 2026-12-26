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
import { IconTile } from "@/components/ui/icon-tile";
import { useId, type ReactNode } from "react";
import { FormattedMessage } from "react-intl";
import type { Icon } from "@phosphor-icons/react";

import { cn } from "@/lib/primitives/cn";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title } from "@/components/ui/typography";

import { firstRunMessages as messages } from "./first-run.messages";

/** Delay between sketch rows; matches the unicorn's hop in `empty-state-unicorn`. */
const ROW_STAGGER_SECONDS = 0.6;

type FirstRunFeature = {
  icon: Icon;
  title: ReactNode;
  description: ReactNode;
};

/**
 * A first-run explainer for a list with nothing in it yet: what the feature is for,
 * how Hyperlocalise uses it, and one action to create the first item. The copy
 * sits beside an animated sketch, with the points in a row below.
 */
export function FirstRun({
  title,
  description,
  features,
  preview,
  action,
  secondaryAction,
}: {
  title: ReactNode;
  description: ReactNode;
  /** What the feature does and how Hyperlocalise uses it; three reads best. */
  features: readonly FirstRunFeature[];
  /** A decorative sketch beside the copy; `FirstRunSheet` is its usual frame. */
  preview: ReactNode;
  action: ReactNode;
  secondaryAction?: ReactNode;
}) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className="flex w-full flex-col gap-10 py-4 animate-in duration-enter ease-out-quint fade-in-0 motion-safe:slide-in-from-bottom-2"
    >
      <div className="grid items-center gap-8 md:grid-cols-2 md:gap-12">
        <Rows spacing="0" alignX="start">
          <Text size="xsmall" weight="medium" tone="subtle">
            <FormattedMessage {...messages.eyebrow} />
          </Text>
          <Box paddingTop="1u">
            <Title
              id={titleId}
              tagName="h2"
              typographyRole="page-title"
              tone="content"
              wrapStyle="balance"
            >
              {title}
            </Title>
          </Box>
          <Box paddingTop="1.5u">
            <Text
              maxWidth="28rem"
              lineHeight="loose"
              wrapStyle="pretty"
              tagName="p"
              size="small"
              tone="subtle"
            >
              {description}
            </Text>
          </Box>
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
              <IconTile tone="content">
                <FeatureIcon className="size-4" />
              </IconTile>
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

/** The floating sheet a `FirstRun` preview sketches its content on. */
export function FirstRunSheet({
  padding = "default",
  children,
}: {
  /** `roomy` suits a sketch of a document. */
  padding?: "default" | "roomy";
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex w-[min(18rem,80%)] flex-col gap-2 rounded-xl bg-popover shadow-floating ring-1 ring-border",
        padding === "roomy" ? "px-4 py-3.5" : "p-3",
      )}
    >
      {children}
    </div>
  );
}

/** A stand-in for a line of text in a sketch row. Pass `delay` when the unicorn writes it. */
export function FirstRunLine({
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
export function FirstRunMark({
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
export function FirstRunRows<Row>({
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
