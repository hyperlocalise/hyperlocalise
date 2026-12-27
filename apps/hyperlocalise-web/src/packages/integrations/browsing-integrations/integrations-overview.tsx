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
"use client";

import { useState, type ReactNode } from "react";
import { InfoIcon, WarningIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Item, ItemActions, ItemContent, ItemGroup, ItemMedia } from "@/components/ui/item";
import { Box } from "@/components/ui/layout/box";
import { Grid } from "@/components/ui/layout/grid";
import { Rows } from "@/components/ui/layout/rows";
import { PageHeader } from "@/components/ui/page-header";
import { PageShell } from "@/components/ui/page-shell";
import { SearchField } from "@/components/ui/search-field";
import { Section } from "@/components/ui/section";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/typography";

import {
  hasProducts,
  IntegrationsCategoryProvider,
  IntegrationSlot,
  IntegrationsListProvider,
  listedIn,
  useIntegrationsList,
} from "./placing-integrations/integrations-list";
import { integrationsOverviewMessages as messages } from "./integrations-overview.messages";

export type IntegrationCategory = {
  id: string;
  name: string;
  /** The rows of its products. */
  rows: ReactNode;
};

function InUseRow({ children }: { children: ReactNode }) {
  return <li>{children}</li>;
}

/** As tall as three connected products, so that little moves when they show up. */
function InUseSkeleton() {
  return (
    <ItemGroup frame="outline" aria-hidden>
      {[0, 1, 2].map((row) => (
        <InUseRow key={row}>
          <Item>
            <ItemMedia>
              <Skeleton width={9} height={9} />
            </ItemMedia>
            <ItemContent>
              <Skeleton width={32} height={4} />
              <Skeleton width={64} height={3} />
            </ItemContent>
            <ItemActions>
              <Skeleton width={18} height={8} />
            </ItemActions>
          </Item>
        </InUseRow>
      ))}
    </ItemGroup>
  );
}

/**
 * The Integrations page: what is in use, then every product people can connect by category, then
 * what is still to come. Each row finds its own place, see `useIntegrationPlace`.
 */
export function IntegrationsOverview({
  categories,
  hidesConnections = false,
  onRequest,
  notice,
  failure,
}: {
  categories: readonly IntegrationCategory[];
  /** The person may not see what the workspace has connected, so the page can't say it is nothing. */
  hidesConnections?: boolean;
  /**
   * Products that we turn on when a workspace asks. One quiet line at the end of the page, and what
   * a search for one of their names finds.
   */
  onRequest?: { names: readonly string[]; line: ReactNode };
  /** Why people were sent to this page, when they asked for another. */
  notice?: ReactNode;
  /** Why connecting a product did not work, for people who come back from it. */
  failure?: { title: string; description: string } | null;
}) {
  const intl = useIntl();
  const [search, setSearch] = useState("");
  const list = useIntegrationsList(search.trim());
  const { isSettled } = list.listing;
  const isSearching = list.search !== "";
  const inUse = listedIn(list, "in-use");
  const soon = listedIn(list, "soon");
  const shownCategories = new Set(
    categories.filter(({ id }) => hasProducts(list, id)).map(({ id }) => id),
  );
  const showsRequest = Boolean(
    onRequest &&
    (!isSearching ||
      onRequest.names.some((name) => name.toLowerCase().includes(list.search.toLowerCase()))),
  );
  const hasMatches =
    inUse.length > 0 || soon.length > 0 || shownCategories.size > 0 || showsRequest;

  return (
    <IntegrationsListProvider value={list}>
      <PageShell spacing="3u" minWidth="0" data-testid="page-workspace-integrations">
        <PageHeader
          title={intl.formatMessage(messages.pageTitle)}
          titleVisibility="visible"
          description={intl.formatMessage(messages.pageDescription)}
          controls={
            <SearchField
              pageSearch
              width="small"
              value={search}
              onValueChange={setSearch}
              label={intl.formatMessage(messages.search)}
              placeholder={intl.formatMessage(messages.search)}
            />
          }
        />

        {notice ? (
          <Alert intent="neutral" announce="polite">
            <InfoIcon />
            <AlertDescription>{notice}</AlertDescription>
          </Alert>
        ) : null}

        {failure ? (
          <Alert variant="destructive">
            <WarningIcon />
            <AlertDescription>
              <Text weight="medium" size="small" tone="content">
                {failure.title}
              </Text>
              <Text size="small" tone="subtle">
                {failure.description}
              </Text>
            </AlertDescription>
          </Alert>
        ) : null}

        {hasMatches ? null : (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>
                <FormattedMessage {...messages.noMatch} values={{ search: list.search }} />
              </EmptyTitle>
            </EmptyHeader>
            <EmptyContent>
              <Button variant="outline" onClick={() => setSearch("")}>
                <FormattedMessage {...messages.clearSearch} />
              </Button>
            </EmptyContent>
          </Empty>
        )}

        <Rows spacing="4u">
          {inUse.length > 0 || !isSearching ? (
            <Section title={<FormattedMessage {...messages.inUse} />}>
              {inUse.length > 0 ? (
                <ItemGroup frame="outline">
                  {inUse.map((id) => (
                    <InUseRow key={id}>
                      <IntegrationSlot id={id} />
                    </InUseRow>
                  ))}
                </ItemGroup>
              ) : isSettled ? (
                <Text size="small" tone="subtle">
                  <FormattedMessage
                    {...(hidesConnections
                      ? messages.workspaceConnectionsHidden
                      : messages.nothingInUse)}
                  />
                </Text>
              ) : (
                <InUseSkeleton />
              )}
            </Section>
          ) : null}

          {/* The rows stay mounted while a search hides them, because each one loads itself. */}
          {categories.map(({ id, name, rows }) => (
            <Box key={id} display={shownCategories.has(id) ? "block" : "none"}>
              <Section title={name}>
                <Grid columns={{ base: 1, large: 2 }} spacingX="4u">
                  <IntegrationsCategoryProvider id={id} name={name}>
                    {rows}
                  </IntegrationsCategoryProvider>
                </Grid>
              </Section>
            </Box>
          ))}

          {soon.length > 0 ? (
            <Section title={<FormattedMessage {...messages.comingSoon} />}>
              <Grid columns={{ base: 1, large: 2 }} spacingX="4u">
                {soon.map((id) => (
                  <IntegrationSlot key={id} id={id} />
                ))}
              </Grid>
            </Section>
          ) : null}

          {showsRequest ? onRequest?.line : null}
        </Rows>
      </PageShell>
    </IntegrationsListProvider>
  );
}
