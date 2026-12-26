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
import { FormattedMessage, useIntl } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";

import { glossaryHeaderMessages as messages } from "./glossary-header.messages";

export const GLOSSARY_TABS = ["concepts", "find", "proposals", "activity", "settings"] as const;
export type GlossaryTab = (typeof GLOSSARY_TABS)[number];

/** What a link to a tab needs. Spread it on the link. */
export type GlossaryTabLinkProps = {
  className: string;
  "aria-current": "page" | undefined;
  children: ReactNode;
};

type RenderTabLink = (tab: GlossaryTab, props: GlossaryTabLinkProps) => ReactNode;

/** The parts of a glossary's page. Each is a link, so people can share the one they are on. */
export function GlossaryTabs({
  active,
  conceptCount,
  proposalCount,
  canFindTerms,
  renderTabLink,
}: {
  active: GlossaryTab;
  conceptCount: number;
  proposalCount: number;
  canFindTerms: boolean;
  renderTabLink: RenderTabLink;
}) {
  const intl = useIntl();
  return (
    <Box
      tagName="nav"
      aria-label={intl.formatMessage(messages.sectionNavLabel)}
      display="flex"
      alignY="center"
      spacing="1.5u"
      overflow="scrollX"
      border="bottom"
      textSize="small"
    >
      <Tab active={active} renderTabLink={renderTabLink} tab="concepts" count={conceptCount}>
        <FormattedMessage {...messages.conceptsTab} />
      </Tab>
      {canFindTerms ? (
        <Tab active={active} renderTabLink={renderTabLink} tab="find">
          <FormattedMessage {...messages.findTab} />
        </Tab>
      ) : null}
      <Tab active={active} renderTabLink={renderTabLink} tab="proposals" count={proposalCount}>
        <FormattedMessage {...messages.proposalsTab} />
      </Tab>
      <Tab active={active} renderTabLink={renderTabLink} tab="activity">
        <FormattedMessage {...messages.activityTab} />
      </Tab>
      <Tab active={active} renderTabLink={renderTabLink} tab="settings">
        <FormattedMessage {...messages.settingsTab} />
      </Tab>
    </Box>
  );
}

function Tab({
  tab,
  active,
  count,
  renderTabLink,
  children,
}: {
  tab: GlossaryTab;
  active: GlossaryTab;
  count?: number;
  renderTabLink: RenderTabLink;
  children: ReactNode;
}) {
  const isActive = tab === active;
  return renderTabLink(tab, {
    "aria-current": isActive ? "page" : undefined,
    className: cn(
      "touch-area relative -mb-px inline-flex shrink-0 items-center gap-1.5 rounded-t-sm border-b-2 px-1 pb-2 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring focus-visible:outline-none",
      isActive
        ? "border-foreground font-medium text-foreground"
        : "border-transparent font-medium text-muted-foreground hover:text-foreground",
    ),
    children: (
      <>
        {children}
        {count === undefined ? null : (
          <Text tagName="span" size="xsmall" weight="medium" tone="subtle" numeric="tabular">
            {count}
          </Text>
        )}
      </>
    ),
  });
}
