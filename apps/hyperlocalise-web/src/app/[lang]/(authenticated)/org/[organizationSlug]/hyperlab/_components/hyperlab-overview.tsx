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
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { buildHyperlabKeysPath } from "@/components/app-shell/navigation-config";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { List } from "@/components/ui/list";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Columns } from "@/components/ui/layout/columns";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text, TypographyP } from "@/components/ui/typography";
import { env } from "@/lib/env";

import { hyperlabMessages as messages } from "./hyperlab.messages";
import {
  useHyperlabClient,
  hyperlabQueryKeys,
  readHyperlabJson,
  type HyperlabAudience,
  type HyperlabExperiment,
  type HyperlabFlag,
} from "./hyperlab-api";
import { HyperlabPageShell } from "./hyperlab-page-shell";
import { HyperlabLoadError } from "./hyperlab-ui";

function countLabel(
  intl: ReturnType<typeof useIntl>,
  query: { isError: boolean; isPending: boolean; data?: unknown[] },
) {
  if (query.isError) {
    return intl.formatMessage(messages.homeFailedCount);
  }
  if (query.isPending) {
    return intl.formatMessage(messages.loading);
  }
  const count = query.data?.length ?? 0;
  if (count === 0) {
    return intl.formatMessage(messages.homeEmptyCount);
  }
  return intl.formatMessage(messages.homeCount, { count });
}

export function HyperlabOverview({ organizationSlug }: { organizationSlug: string }) {
  const intl = useIntl();
  const baseUrl = env.NEXT_PUBLIC_API_BASE_URL ?? "https://api.hyperlocalise.com";
  const client = useHyperlabClient();

  const experimentsQuery = useQuery({
    queryKey: hyperlabQueryKeys.experiments(organizationSlug),
    queryFn: async () => {
      const response = await client.experiments.$get({ param: { organizationSlug } });
      const body = await readHyperlabJson<{ experiments: HyperlabExperiment[] }>(
        response,
        intl.formatMessage(messages.loadError),
      );
      return body.experiments;
    },
  });
  const audiencesQuery = useQuery({
    queryKey: hyperlabQueryKeys.audiences(organizationSlug),
    queryFn: async () => {
      const response = await client.audiences.$get({ param: { organizationSlug } });
      const body = await readHyperlabJson<{ audiences: HyperlabAudience[] }>(
        response,
        intl.formatMessage(messages.loadError),
      );
      return body.audiences;
    },
  });
  const flagsQuery = useQuery({
    queryKey: hyperlabQueryKeys.flags(organizationSlug),
    queryFn: async () => {
      const response = await client.flags.$get({ param: { organizationSlug } });
      const body = await readHyperlabJson<{ flags: HyperlabFlag[] }>(
        response,
        intl.formatMessage(messages.loadError),
      );
      return body.flags;
    },
  });

  const snippet = `import { OpenFeature } from "@openfeature/server-sdk";
import { OFREPProvider } from "@openfeature/ofrep-provider";

OpenFeature.setProvider(
  new OFREPProvider({
    baseUrl: "${baseUrl || "https://api.hyperlocalise.com"}",
    headers: [["X-API-Key", "hlk_..."]],
  }),
);`;

  const cards = [
    {
      href: `/org/${organizationSlug}/hyperlab/experiments`,
      title: messages.homeExperimentsTitle,
      body: messages.homeExperimentsBody,
      query: experimentsQuery,
    },
    {
      href: `/org/${organizationSlug}/hyperlab/audiences`,
      title: messages.homeAudiencesTitle,
      body: messages.homeAudiencesBody,
      query: audiencesQuery,
    },
    {
      href: `/org/${organizationSlug}/hyperlab/flags`,
      title: messages.homeFlagsTitle,
      body: messages.homeFlagsBody,
      query: flagsQuery,
    },
    {
      href: buildHyperlabKeysPath(organizationSlug),
      title: messages.homeConnectionTitle,
      body: messages.homeConnectionBody,
    },
  ] as const;

  return (
    <HyperlabPageShell testId="page-hyperlab" title={intl.formatMessage(messages.overviewTitle)}>
      <Rows spacing="3u">
        {experimentsQuery.isError || audiencesQuery.isError || flagsQuery.isError ? (
          <HyperlabLoadError
            size="compact"
            error={experimentsQuery.error ?? audiencesQuery.error ?? flagsQuery.error}
            onRetry={() => {
              if (experimentsQuery.isError) {
                void experimentsQuery.refetch();
              }
              if (audiencesQuery.isError) {
                void audiencesQuery.refetch();
              }
              if (flagsQuery.isError) {
                void flagsQuery.refetch();
              }
            }}
          />
        ) : null}
        <Columns spacing="2u" collapseBelow="large">
          {cards.map((card) => (
            <Column key={card.href} width="1/2">
              <Card height="fill">
                <CardHeader>
                  <CardTitle>
                    <FormattedMessage {...card.title} />
                  </CardTitle>
                  <CardDescription>
                    <FormattedMessage {...card.body} />
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <Row spacing="1.5u" alignX="spaceBetween" alignY="center">
                    {"query" in card ? (
                      <TypographyP size="small" tone="subtle">
                        {countLabel(intl, card.query)}
                      </TypographyP>
                    ) : (
                      <Text tagName="span" size="inherit" />
                    )}
                    <Button variant="outline" size="sm" render={<Link href={card.href} />}>
                      <FormattedMessage {...messages.openHomeCard} />
                    </Button>
                  </Row>
                </CardContent>
              </Card>
            </Column>
          ))}
        </Columns>
        <Card>
          <CardHeader>
            <CardTitle>
              <FormattedMessage {...messages.howItWorksTitle} />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <List ordered size="small" tone="subtle" spacing="1.5u">
              <Box tagName="li">
                1. <FormattedMessage {...messages.howItWorksStep1} />
              </Box>
              <Box tagName="li">
                2. <FormattedMessage {...messages.howItWorksStep2} />
              </Box>
              <Box tagName="li">
                3. <FormattedMessage {...messages.howItWorksStep3} />
              </Box>
              <Box tagName="li">
                4. <FormattedMessage {...messages.howItWorksStep4} />
              </Box>
            </List>
          </CardContent>
        </Card>
        <Collapsible>
          <CollapsibleTrigger
            render={<Button type="button" variant="ghost" width="content" className="px-0" />}
          >
            <FormattedMessage {...messages.developerDetailsTitle} />
          </CollapsibleTrigger>
          <CollapsibleContent>
            <Box paddingTop="1.5u">
              <Columns spacing="2u" collapseBelow="large">
                <Column width="1/2">
                  <Rows spacing="1.5u">
                    <TypographyP weight="medium">
                      <FormattedMessage {...messages.ofrepTitle} />
                    </TypographyP>
                    <TypographyP wrapStyle="pretty" size="small" tone="subtle">
                      <FormattedMessage {...messages.ofrepHint} />
                    </TypographyP>
                    <Box
                      border="standard"
                      borderRadius="standard"
                      background="muted"
                      paddingX="1.5u"
                      paddingY="1u"
                    >
                      <code className="text-sm">{baseUrl || "https://api.hyperlocalise.com"}</code>
                    </Box>
                  </Rows>
                </Column>
                <Column width="1/2">
                  <Rows spacing="1.5u">
                    <TypographyP weight="medium">
                      <FormattedMessage {...messages.snippetTitle} />
                    </TypographyP>
                    <Box
                      border="standard"
                      borderRadius="standard"
                      background="muted"
                      paddingX="1.5u"
                      paddingY="1u"
                    >
                      <pre className="overflow-x-auto text-xs leading-5">
                        <code>{snippet}</code>
                      </pre>
                    </Box>
                  </Rows>
                </Column>
              </Columns>
            </Box>
          </CollapsibleContent>
        </Collapsible>
      </Rows>
    </HyperlabPageShell>
  );
}
