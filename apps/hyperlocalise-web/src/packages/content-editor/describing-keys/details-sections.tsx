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
  createContext,
  createElement,
  useContext,
  useId,
  useMemo,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import { CaretDownIcon, type Icon } from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { useIntl } from "react-intl";

import {
  ContentEditorDetailsSectionsStore,
  type ContentEditorDetailsSectionId,
} from "./details-sections-store";
import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Title } from "@/components/ui/typography";
import { Box } from "@/components/ui/layout/box";
import { preferredScrollBehavior } from "@/lib/primitives/scroll-behavior";
import { cn } from "@/lib/primitives/cn";

import { contentEditorDetailsSectionsMessages as messages } from "./details-sections.messages";

export type { ContentEditorDetailsSectionId };

/** Keeps an error in one section from taking the others away. The app gives one that reports it. */
export type DetailsSectionBoundary = ComponentType<{
  /** Stable name used in logs, for example `intelligence.tm`. */
  section: string;
  className?: string;
  resetKeys?: unknown[];
  children: ReactNode;
}>;

function NoBoundary({ children }: { children: ReactNode }) {
  return children;
}

type DetailsSectionsState = {
  Boundary: DetailsSectionBoundary;
  /** Prefix for section element ids, so jump chips can find them. */
  idPrefix: string;
  /** Resets each section's error boundary when the string changes. */
  resetKey: string | null;
  store: ContentEditorDetailsSectionsStore;
  /** One section on its own in a workspace tab: always open, and titled by the tab. */
  standalone: boolean;
};

const DetailsSectionsContext = createContext<DetailsSectionsState | null>(null);

/** Shares which sections are collapsed with the sections below. */
export function ContentEditorDetailsSectionsProvider({
  resetKey,
  standalone = false,
  store: sharedStore,
  Boundary = NoBoundary,
  children,
}: {
  resetKey: string | null;
  /** Left out, the provider keeps its own store. */
  store?: ContentEditorDetailsSectionsStore;
  Boundary?: DetailsSectionBoundary;
  standalone?: boolean;
  children: ReactNode;
}) {
  const idPrefix = useId();
  const [ownStore] = useState(() => new ContentEditorDetailsSectionsStore());
  const store = sharedStore ?? ownStore;
  const value = useMemo<DetailsSectionsState>(
    () => ({ Boundary, idPrefix, resetKey, store, standalone }),
    [Boundary, idPrefix, resetKey, store, standalone],
  );
  return (
    <DetailsSectionsContext.Provider value={value}>{children}</DetailsSectionsContext.Provider>
  );
}

function useDetailsSections() {
  return useContext(DetailsSectionsContext);
}

/** The level of a heading inside a section: a section named by its tab has no heading of its own. */
export function useDetailsHeadingTag(): "h3" | "h4" {
  return useDetailsSections()?.standalone ? "h3" : "h4";
}

function sectionElementId(prefix: string, id: ContentEditorDetailsSectionId) {
  return `${prefix}details-${id}`;
}

/** A titled card in the Details tab. Its header collapses it when it has a `sectionId`. */
export const ContentEditorDetailsSection = observer(function ContentEditorDetailsSection({
  sectionId,
  title,
  icon,
  action,
  badge,
  padded = true,
  children,
}: {
  sectionId?: ContentEditorDetailsSectionId;
  title: string;
  icon?: Icon;
  action?: ReactNode;
  badge?: ReactNode;
  padded?: boolean;
  children: ReactNode;
}) {
  const intl = useIntl();
  const sections = useDetailsSections();
  const bodyId = useId();
  const standalone = sections?.standalone ?? false;
  const Boundary = sections?.Boundary ?? NoBoundary;
  const collapsible = Boolean(sections && sectionId) && !standalone;
  const collapsed = Boolean(
    collapsible && sections && sectionId && sections.store.isCollapsed(sectionId),
  );
  const iconNode = icon
    ? createElement(icon, { className: "size-3.5 shrink-0 text-muted-foreground" })
    : null;

  if (standalone) {
    // The workspace tab already names the section and shows its count on the tab or rail
    // icon, so only its actions remain.
    return (
      <Box tagName="section" aria-label={title}>
        {action ? (
          <Box display="flex" alignY="center" alignX="end" spacing="1u" paddingBottom="1u">
            {action}
          </Box>
        ) : null}
        <Boundary
          section={`intelligence.${sectionId ?? title}`}
          resetKeys={[sections?.resetKey ?? null]}
        >
          {children}
        </Boundary>
      </Box>
    );
  }

  return (
    <section
      id={sections && sectionId ? sectionElementId(sections.idPrefix, sectionId) : undefined}
      className="scroll-mt-12 overflow-hidden rounded-xl border border-border bg-background"
      aria-label={title}
    >
      <div
        className={cn(
          "flex items-center gap-2 px-3.5 py-2",
          collapsed ? null : "border-b border-border",
        )}
      >
        {collapsible && sections && sectionId ? (
          <button
            type="button"
            className="relative touch-area flex min-w-0 flex-1 items-center gap-2 rounded-sm text-start focus-visible:outline-2 focus-visible:outline-ring"
            aria-expanded={!collapsed}
            aria-controls={bodyId}
            aria-label={intl.formatMessage(collapsed ? messages.expand : messages.collapse, {
              title,
            })}
            onClick={() => sections.store.toggle(sectionId)}
          >
            {iconNode}
            <Title
              tagName="h3"
              minWidth="0"
              flexSize="grow"
              lineClamp={1}
              typographyRole="group-title"
              tone="content"
            >
              {title}
            </Title>
            <CaretDownIcon
              aria-hidden
              className={cn(
                "size-3 shrink-0 text-muted-foreground transition-transform",
                collapsed && "-rotate-90",
              )}
            />
          </button>
        ) : (
          <>
            {iconNode}
            <Title
              tagName="h3"
              minWidth="0"
              flexSize="grow"
              lineClamp={1}
              typographyRole="group-title"
              tone="content"
            >
              {title}
            </Title>
          </>
        )}
        {badge}
        {collapsed ? null : action}
      </div>
      {collapsed ? null : (
        <div id={bodyId} className={padded ? "px-3.5 py-3" : undefined}>
          <Boundary
            section={`intelligence.${sectionId ?? title}`}
            className={padded ? undefined : "m-3"}
            resetKeys={[sections?.resetKey ?? null]}
          >
            {children}
          </Boundary>
        </div>
      )}
    </section>
  );
});

/** A one-line section for something that is empty or has a single value, such as "No limit". */
export function ContentEditorDetailsCompactRow({
  sectionId,
  title,
  icon,
  children,
}: {
  sectionId?: ContentEditorDetailsSectionId;
  title: string;
  icon?: Icon;
  children: ReactNode;
}) {
  const sections = useDetailsSections();
  return (
    <section
      id={sections && sectionId ? sectionElementId(sections.idPrefix, sectionId) : undefined}
      className="scroll-mt-12 rounded-xl border border-border bg-background px-3.5 py-1.5"
      aria-label={title}
    >
      {/* When the title and value don't both fit, the value moves to its own line. */}
      <Row spacing="1u" alignX="spaceBetween" alignY="center" wrap="wrap" constrainChildren={false}>
        <Row spacing="1u" alignY="center" width="auto">
          {icon
            ? createElement(icon, { className: "size-3.5 shrink-0 text-muted-foreground" })
            : null}
          <Title tagName="h3" typographyRole="group-title" tone="content">
            {title}
          </Title>
        </Row>
        <Row spacing="1u" alignY="center" width="auto">
          {children}
        </Row>
      </Row>
    </section>
  );
}

export type ContentEditorDetailsJumpChip = {
  id: ContentEditorDetailsSectionId;
  label: string;
  /** Shown after the label, such as the number of TM matches. */
  count?: number;
};

/** A row of chips that scroll the Details tab to each section that is present. */
export function ContentEditorDetailsJumpChips({
  chips,
}: {
  chips: ContentEditorDetailsJumpChip[];
}) {
  const intl = useIntl();
  const sections = useDetailsSections();
  // With only two sections both are already on screen, so jumping adds nothing.
  if (!sections || chips.length < 3) {
    return null;
  }

  function jumpTo(id: ContentEditorDetailsSectionId) {
    if (!sections) {
      return;
    }
    sections.store.setCollapsed(id, false);
    const element = document.getElementById(sectionElementId(sections.idPrefix, id));
    element?.scrollIntoView?.({ behavior: preferredScrollBehavior(), block: "start" });
  }

  return (
    <nav
      aria-label={intl.formatMessage(messages.jumpLabel)}
      className="sticky top-0 z-10 -mx-4 -mt-3 flex flex-wrap items-center gap-0.5 border-b border-border bg-background/95 px-3 py-1.5 backdrop-blur-sm"
    >
      {chips.map((chip) => (
        <Button key={chip.id} variant="quiet" size="xs" onClick={() => jumpTo(chip.id)}>
          {chip.label}
          {chip.count !== undefined ? (
            <Box
              tagName="span"
              borderRadius="standard"
              background="muted"
              paddingX="0.5u"
              textTone="content"
              textNumeric="tabular"
            >
              {chip.count}
            </Box>
          ) : null}
        </Button>
      ))}
    </nav>
  );
}
