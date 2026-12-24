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
import { createElement, useState } from "react";
import Image from "next/image";

import { brandLogomarkSrc } from "@/lib/brand/brand-assets";
import {
  BookOpenTextIcon,
  BookmarkIcon,
  XIcon,
  ChatCircleIcon,
  CheckCircleIcon,
  CopyIcon,
  CreditCardIcon,
  CubeIcon,
  HeadsetIcon,
  SquaresFourIcon,
  FileIcon,
  LightningIcon,
  TrayIcon,
  ListIcon,
  MinusCircleIcon,
  type Icon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { appShellClientMessages } from "@/components/app-shell/app-shell-client.messages";
import { appShellFooterMessages } from "@/components/app-shell/app-shell-footer.messages";
import { chatDockMessages } from "@/components/app-shell/chat-dock/chat-dock.messages";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text, Title } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { Separator } from "@/components/ui/separator";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/primitives/cn";

import {
  CONTENT_OPS_MOCK_SHELL_DEFAULT_HEIGHT_CLASSNAME,
  CONTENT_OPS_MOCK_SHELL_SURFACE_CLASSNAME,
  CONTENT_OPS_MOCK_SHELL_VIEWPORT_HEIGHT_CLASSNAME,
} from "./content-ops-mock-stage.constants";
import {
  contentOpsMockStageMessages,
  type ContentOpsMockTabId,
} from "./content-ops-mock-stage.messages";

type MockNavId = "dashboard" | "inbox" | "issues" | "projects" | "automations" | "knowledge";

type MockNavItem = {
  id: MockNavId;
  labelKey: keyof typeof contentOpsMockStageMessages;
  icon: Icon;
};

const NAV_ITEMS: MockNavItem[] = [
  { id: "inbox", labelKey: "mockNavInbox", icon: TrayIcon },
  { id: "issues", labelKey: "mockNavIssues", icon: CopyIcon },
  { id: "dashboard", labelKey: "mockNavDashboard", icon: SquaresFourIcon },
  { id: "projects", labelKey: "mockNavProjects", icon: CubeIcon },
  { id: "automations", labelKey: "mockNavAutomations", icon: LightningIcon },
  { id: "knowledge", labelKey: "mockNavKnowledge", icon: BookmarkIcon },
];

const ACTIVE_NAV_BY_TAB: Record<ContentOpsMockTabId, MockNavId> = {
  triage: "inbox",
  campaign: "automations",
  "seo-blog": "automations",
  brand: "knowledge",
  editor: "projects",
};

const BREADCRUMB_KEY_BY_TAB: Record<ContentOpsMockTabId, keyof typeof contentOpsMockStageMessages> =
  {
    triage: "mockBreadcrumbInbox",
    campaign: "mockBreadcrumbCampaign",
    "seo-blog": "mockBreadcrumbSeo",
    brand: "mockBreadcrumbBrand",
    editor: "mockBreadcrumbEditor",
  };

function MockNavButton({ item, active }: { item: MockNavItem; active: boolean }) {
  const intl = useIntl();
  const label = intl.formatMessage(contentOpsMockStageMessages[item.labelKey]);

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <div
            className={cn(
              "flex size-8 items-center justify-center overflow-hidden rounded-lg p-2 text-sm transition-colors",
              active
                ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                : "text-sidebar-foreground/75",
            )}
            aria-current={active ? "page" : undefined}
          />
        }
      >
        {createElement(item.icon, { className: "size-4 shrink-0" })}
        <VisuallyHidden>{label}</VisuallyHidden>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

const FLUSH_CONTENT_TABS = new Set<ContentOpsMockTabId>(["triage", "seo-blog", "brand", "editor"]);

const MOCK_EDITOR_GLOSSARY_PREFERRED = 1;
const MOCK_EDITOR_GLOSSARY_NOT_RECOMMENDED = 1;
const MOCK_EDITOR_OPEN_ISSUES = 2;

type MockEditorFooterPanel = "glossary" | "issues" | "chat";

function MockFloatingFooterPanel({
  title,
  onClose,
  children,
  closeLabel,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  closeLabel: string;
}) {
  return (
    <section className="absolute end-2 bottom-11 z-30 flex max-h-[min(16rem,42vh)] w-[min(24rem,calc(100%-1rem))] flex-col overflow-hidden rounded-xl border border-border bg-background shadow-floating">
      <header className="flex h-10 shrink-0 items-center gap-2 border-b border-border px-3">
        <Title
          tagName="h3"
          minWidth="0"
          flexSize="grow"
          lineClamp={1}
          size="xxsmall"
          weight="medium"
          tone="content"
        >
          {title}
        </Title>
        <Button variant="quiet" size="icon-compact" aria-label={closeLabel} onClick={onClose}>
          <XIcon className="size-3.5" />
        </Button>
      </header>
      <Box minHeight="0" flexSize="grow" overflow="scrollY">
        {children}
      </Box>
    </section>
  );
}

function MockEditorGlossaryPanel({
  onClose,
  closeLabel,
}: {
  onClose: () => void;
  closeLabel: string;
}) {
  const intl = useIntl();

  const terms = [
    {
      term: intl.formatMessage(contentOpsMockStageMessages.editorGlossaryPreferredTerm),
      note: intl.formatMessage(contentOpsMockStageMessages.editorGlossaryPreferredNote),
      tone: "preferred" as const,
    },
    {
      term: intl.formatMessage(contentOpsMockStageMessages.editorGlossaryNotRecommendedTerm),
      note: intl.formatMessage(contentOpsMockStageMessages.editorGlossaryNotRecommendedNote),
      tone: "not-recommended" as const,
    },
  ];

  return (
    <MockFloatingFooterPanel
      title={intl.formatMessage(contentOpsMockStageMessages.editorGlossaryPanelTitle)}
      onClose={onClose}
      closeLabel={closeLabel}
    >
      <ul className="space-y-2 p-2">
        {terms.map((entry) => (
          <li
            key={entry.term}
            className="rounded-lg border border-border-faint bg-muted-faint px-3 py-2.5"
          >
            <Row spacing="1u" alignX="spaceBetween" alignY="start">
              <Text tagName="span" size="small" weight="medium" tone="content">
                {entry.term}
              </Text>
              {entry.tone === "preferred" ? (
                <CheckCircleIcon className="size-4 shrink-0 text-success" aria-hidden />
              ) : (
                <MinusCircleIcon className="size-4 shrink-0 text-destructive" aria-hidden />
              )}
            </Row>
            <p className="mt-1 text-[11px] text-muted-foreground">{entry.note}</p>
          </li>
        ))}
      </ul>
    </MockFloatingFooterPanel>
  );
}

function MockEditorIssuesPanel({
  onClose,
  closeLabel,
}: {
  onClose: () => void;
  closeLabel: string;
}) {
  const intl = useIntl();

  const issues = [
    {
      id: "web-2",
      identifier: "WEB-2",
      title: intl.formatMessage(contentOpsMockStageMessages.issueWeb2Title),
      detail: intl.formatMessage(contentOpsMockStageMessages.issueWeb2Detail),
      status: intl.formatMessage(contentOpsMockStageMessages.statusInProgress),
    },
    {
      id: "mob-1",
      identifier: "MOB-1",
      title: intl.formatMessage(contentOpsMockStageMessages.issueMob1Title),
      detail: intl.formatMessage(contentOpsMockStageMessages.issueMob1Detail),
      status: intl.formatMessage(contentOpsMockStageMessages.statusOpen),
    },
  ];

  return (
    <MockFloatingFooterPanel
      title={intl.formatMessage(contentOpsMockStageMessages.editorIssuesPanelTitle)}
      onClose={onClose}
      closeLabel={closeLabel}
    >
      <ul className="space-y-2 p-2">
        {issues.map((issue) => (
          <li
            key={issue.id}
            className="rounded-lg border border-border-faint bg-muted-faint px-3 py-2.5"
          >
            <Row spacing="1u" alignX="spaceBetween" alignY="start">
              <span className="font-mono text-[10px] font-medium text-muted-foreground">
                {issue.identifier}
              </span>
              <span className="shrink-0 rounded-full bg-warning-muted px-2 py-0.5 text-[10px] font-medium text-warning">
                {issue.status}
              </span>
            </Row>
            <p className="mt-1 text-xs font-medium text-foreground">{issue.title}</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">{issue.detail}</p>
          </li>
        ))}
      </ul>
    </MockFloatingFooterPanel>
  );
}

function MockEditorChatPanel({ onClose, closeLabel }: { onClose: () => void; closeLabel: string }) {
  const intl = useIntl();
  const [started, setStarted] = useState(false);
  const suggestion = intl.formatMessage(contentOpsMockStageMessages.editorChatSuggestion);
  const answer = intl.formatMessage(contentOpsMockStageMessages.editorChatAnswer);

  return (
    <MockFloatingFooterPanel
      title={intl.formatMessage(chatDockMessages.newChat)}
      onClose={onClose}
      closeLabel={closeLabel}
    >
      {started ? (
        <Box display="flex" flexDirection="column" spacing="1.5u" padding="1.5u">
          <div className="ms-auto max-w-[92%] rounded-2xl bg-muted px-3 py-2 text-pretty text-xs leading-5 text-foreground">
            {suggestion}
          </div>
          <Text lineHeight="loose" wrapStyle="pretty" size="xsmall" tone="content">
            {answer}
          </Text>
        </Box>
      ) : (
        <Box
          display="flex"
          flexDirection="column"
          alignY="center"
          spacing="1.5u"
          paddingX="2u"
          paddingY="3u"
          textAlign="center"
        >
          <div className="flex size-9 items-center justify-center rounded-lg bg-muted text-muted-foreground">
            <ChatCircleIcon className="size-4" />
          </div>
          <div className="max-w-xs space-y-1">
            <Text size="small" weight="medium" tone="content">
              <FormattedMessage {...chatDockMessages.emptyTitle} />
            </Text>
            <Text lineHeight="loose" wrapStyle="pretty" size="xsmall" tone="subtle">
              <FormattedMessage {...chatDockMessages.emptySubtitle} />
            </Text>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 max-w-full text-pretty text-xs"
            onClick={() => setStarted(true)}
          >
            {suggestion}
          </Button>
        </Box>
      )}
    </MockFloatingFooterPanel>
  );
}

function MockEditorFooter() {
  const intl = useIntl();
  const [openPanel, setOpenPanel] = useState<MockEditorFooterPanel | null>(null);
  const closeLabel = intl.formatMessage(contentOpsMockStageMessages.editorFooterPanelClose);

  const togglePanel = (panel: MockEditorFooterPanel) => {
    setOpenPanel((current) => (current === panel ? null : panel));
  };

  return (
    <>
      {openPanel === "glossary" ? (
        <MockEditorGlossaryPanel onClose={() => setOpenPanel(null)} closeLabel={closeLabel} />
      ) : null}
      {openPanel === "issues" ? (
        <MockEditorIssuesPanel onClose={() => setOpenPanel(null)} closeLabel={closeLabel} />
      ) : null}
      {openPanel === "chat" ? (
        <MockEditorChatPanel onClose={() => setOpenPanel(null)} closeLabel={closeLabel} />
      ) : null}

      <footer className="flex h-10 shrink-0 items-stretch border-t border-border px-2">
        <div className="flex h-10 w-full min-w-0 items-center gap-2">
          <Button type="button" variant="outline" size="xs" tabIndex={-1}>
            <CreditCardIcon data-icon="inline-start" />
            <span className="max-w-40 truncate">
              <FormattedMessage {...contentOpsMockStageMessages.mockShellPlanButton} />
            </span>
          </Button>

          <div className="ms-auto flex min-w-0 items-center gap-2 overflow-x-auto">
            <Button
              type="button"
              variant="ghost"
              size="xs"
              className="gap-1.5 px-2"
              aria-expanded={openPanel === "glossary"}
              onClick={() => togglePanel("glossary")}
            >
              <BookOpenTextIcon className="size-3.5" />
              <FormattedMessage {...appShellFooterMessages.glossaryGuidanceLabel} />
              <span className="inline-flex items-center gap-0.5 text-xs font-medium text-success">
                <CheckCircleIcon className="size-4" aria-hidden="true" />
                <Text tagName="span" numeric="tabular" size="inherit">
                  {MOCK_EDITOR_GLOSSARY_PREFERRED}
                </Text>
              </span>
              <span className="inline-flex items-center gap-0.5 text-xs font-medium text-destructive">
                <MinusCircleIcon className="size-4" aria-hidden="true" />
                <Text tagName="span" numeric="tabular" size="inherit">
                  {MOCK_EDITOR_GLOSSARY_NOT_RECOMMENDED}
                </Text>
              </span>
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="xs"
              className="gap-1.5 px-2"
              aria-expanded={openPanel === "issues"}
              onClick={() => togglePanel("issues")}
            >
              <CopyIcon className="size-3.5" />
              <FormattedMessage {...appShellFooterMessages.issueGuidanceLabel} />
              <Text tagName="span" numeric="tabular" size="xsmall" weight="medium" tone="critical">
                {MOCK_EDITOR_OPEN_ISSUES}
              </Text>
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="xs"
              className="gap-1.5 px-2"
              aria-expanded={openPanel === "chat"}
              onClick={() => togglePanel("chat")}
            >
              <ChatCircleIcon className="size-3.5" />
              <FormattedMessage {...chatDockMessages.newChat} />
            </Button>

            <Button type="button" variant="ghost" size="xs" tabIndex={-1} className="gap-1.5 px-2">
              <HeadsetIcon className="size-3.5" />
              <FormattedMessage {...appShellFooterMessages.supportLabel} />
            </Button>
          </div>
        </div>
      </footer>
    </>
  );
}

function MockDefaultFooter() {
  return (
    <footer className="flex h-10 shrink-0 items-center justify-between border-t border-border px-4 text-[11px] text-muted-foreground sm:px-5">
      <span>
        <FormattedMessage {...contentOpsMockStageMessages.mockShellPlan} />
      </span>
      <span className="hidden sm:inline">
        <FormattedMessage {...contentOpsMockStageMessages.mockShellSupport} />
      </span>
    </footer>
  );
}

export function ContentOpsMockAppShell({
  activeTab,
  children,
  className,
  size = "default",
}: {
  activeTab: ContentOpsMockTabId;
  children: ReactNode;
  className?: string;
  /** `viewport` fills up to 80% of the screen — used on the Multilingual Content Studio page. */
  size?: "default" | "viewport";
}) {
  const intl = useIntl();
  const activeNavId = ACTIVE_NAV_BY_TAB[activeTab];
  const breadcrumb = intl.formatMessage(
    contentOpsMockStageMessages[BREADCRUMB_KEY_BY_TAB[activeTab]],
  );

  const heightClassName =
    size === "viewport"
      ? CONTENT_OPS_MOCK_SHELL_VIEWPORT_HEIGHT_CLASSNAME
      : CONTENT_OPS_MOCK_SHELL_DEFAULT_HEIGHT_CLASSNAME;

  return (
    <div
      className={cn(CONTENT_OPS_MOCK_SHELL_SURFACE_CLASSNAME, heightClassName, className)}
      aria-hidden
    >
      <Box display="flex" height="full" minHeight="0">
        <aside
          className="hidden w-12 shrink-0 flex-col overflow-hidden border-e border-sidebar-border bg-sidebar sm:flex"
          data-state="collapsed"
          data-collapsible="icon"
        >
          <div className="flex items-center justify-center border-b border-sidebar-border px-0 py-3">
            <Image
              src={brandLogomarkSrc}
              width={28}
              height={28}
              sizes="28px"
              alt={intl.formatMessage(appShellClientMessages.logoAlt)}
              className="size-7 shrink-0 rounded-lg"
            />
          </div>

          <Box
            tagName="nav"
            display="flex"
            flexSize="grow"
            flexDirection="column"
            alignY="center"
            spacing="0.5u"
            paddingX="1u"
            paddingY="1.5u"
          >
            {NAV_ITEMS.map((item) => (
              <MockNavButton key={item.id} item={item} active={item.id === activeNavId} />
            ))}
          </Box>

          <div className="flex justify-center border-t border-sidebar-border px-0 py-3">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-muted-foreground">
              AC
            </span>
          </div>
        </aside>

        <Box
          position="relative"
          display="flex"
          minWidth="0"
          flexSize="grow"
          flexDirection="column"
          background="canvas"
        >
          <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border px-4 sm:px-5">
            <Row spacing="1u" alignY="center" width="auto" minWidth="0">
              <span className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground sm:hidden">
                <ListIcon className="size-4" />
              </span>
              <Box hideBelow="small">
                <Separator orientation="vertical" length="short" />
              </Box>
              <Text lineClamp={1} size="small" tone="subtle">
                {breadcrumb}
              </Text>
            </Row>
            <Box display="flex" flexSize="fixed" alignY="center" spacing="1u">
              {activeTab === "editor" ? (
                <span className="hidden items-center gap-1.5 rounded-md border border-border-faint bg-muted-faint px-2 py-1 text-[10px] font-medium text-muted-foreground sm:inline-flex">
                  <FileIcon className="size-3" />
                  hero-section.tsx
                </span>
              ) : null}
              <span className="flex size-8 items-center justify-center rounded-full bg-muted text-[11px] font-medium text-muted-foreground">
                MC
              </span>
            </Box>
          </header>

          <main
            className={cn(
              "flex min-h-0 flex-1 flex-col overflow-hidden",
              FLUSH_CONTENT_TABS.has(activeTab) ? "p-0" : "p-4 sm:p-5",
            )}
          >
            {children}
          </main>

          {activeTab === "editor" ? <MockEditorFooter /> : <MockDefaultFooter />}
        </Box>
      </Box>
    </div>
  );
}
