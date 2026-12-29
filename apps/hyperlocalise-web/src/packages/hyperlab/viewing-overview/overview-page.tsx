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
import type { ReactElement } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Columns } from "@/components/ui/layout/columns";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List } from "@/components/ui/list";
import { LoadingValue } from "@/components/ui/loading-shapes";
import { Text, TypographyP } from "@/components/ui/typography";
import { HyperlabLoadError } from "@/packages/hyperlab/showing-pages/load-error";
import type { Loaded } from "@/packages/hyperlab/showing-pages/loaded";
import { HyperlabPageShell } from "@/packages/hyperlab/showing-pages/page-shell";

import { overviewPageMessages as messages } from "./overview-page.messages";

function countLabel(intl: ReturnType<typeof useIntl>, list: Loaded<readonly unknown[]>) {
  if (list.error) {
    return intl.formatMessage(messages.homeFailedCount);
  }
  if (list.isPending) {
    return <LoadingValue label={intl.formatMessage(messages.loading)} width="sm" />;
  }
  const count = list.data?.length ?? 0;
  if (count === 0) {
    return intl.formatMessage(messages.homeEmptyCount);
  }
  return intl.formatMessage(messages.homeCount, { count });
}

/** What Hyperlab is made of, how much of each there is, and how an app connects to it. */
export function HyperlabOverviewPage({
  experiments,
  audiences,
  flags,
  apiBaseUrl,
  links,
}: {
  experiments: Loaded<readonly unknown[]>;
  audiences: Loaded<readonly unknown[]>;
  flags: Loaded<readonly unknown[]>;
  /** Where an app asks which flags are on. */
  apiBaseUrl: string;
  /** Links without content, to each part of Hyperlab. */
  links: Record<"experiments" | "audiences" | "flags" | "keys", ReactElement>;
}) {
  const intl = useIntl();
  const snippet = `import { OpenFeature } from "@openfeature/server-sdk";
import { OFREPProvider } from "@openfeature/ofrep-provider";

OpenFeature.setProvider(
  new OFREPProvider({
    baseUrl: "${apiBaseUrl}",
    headers: [["X-API-Key", "hlk_..."]],
  }),
);`;

  const cards = [
    {
      link: links.experiments,
      title: messages.homeExperimentsTitle,
      body: messages.homeExperimentsBody,
      list: experiments,
    },
    {
      link: links.audiences,
      title: messages.homeAudiencesTitle,
      body: messages.homeAudiencesBody,
      list: audiences,
    },
    {
      link: links.flags,
      title: messages.homeFlagsTitle,
      body: messages.homeFlagsBody,
      list: flags,
    },
    {
      link: links.keys,
      title: messages.homeConnectionTitle,
      body: messages.homeConnectionBody,
    },
  ] as const;
  const failed = [experiments, audiences, flags].filter((list) => list.error !== null);

  return (
    <HyperlabPageShell testId="page-hyperlab" title={intl.formatMessage(messages.overviewTitle)}>
      <Rows spacing="3u">
        {failed[0] ? (
          <HyperlabLoadError
            size="compact"
            error={failed[0].error}
            onRetry={() => failed.forEach((list) => list.onRetry())}
          />
        ) : null}
        <Columns spacing="2u" collapseBelow="large">
          {cards.map((card) => (
            <Column key={card.title.id} width="1/2">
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
                    {"list" in card ? (
                      <TypographyP size="small" tone="subtle">
                        {countLabel(intl, card.list)}
                      </TypographyP>
                    ) : (
                      <Text tagName="span" size="inherit" />
                    )}
                    <Button variant="outline" size="sm" render={card.link}>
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
            render={<Button type="button" variant="ghost" width="content" flushStart />}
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
                      <code className="text-sm">{apiBaseUrl}</code>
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
