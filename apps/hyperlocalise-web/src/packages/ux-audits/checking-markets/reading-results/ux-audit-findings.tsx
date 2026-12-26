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
import { ArrowLeftIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { Section } from "@/components/ui/section";
import { Text } from "@/components/ui/typography";

import { MarketName } from "../showing-markets/market-name";
import { rankFindings, type UxAudit, type UxAuditMarketFinding } from "../ux-audit";
import { uxAuditMessages as messages } from "../ux-audit.messages";

/** Every problem of an audit, the one to fix first on top. */
export function UxAuditFindings({
  audit,
  onOpenFinding,
  onBack,
}: {
  audit: UxAudit;
  onOpenFinding: (finding: UxAuditMarketFinding) => void;
  onBack: () => void;
}) {
  const intl = useIntl();
  return (
    <Rows spacing="2u">
      <Box>
        <Button variant="ghost" size="sm" flushStart onClick={onBack}>
          <ArrowLeftIcon data-icon="inline-start" className="rtl:rotate-180" />
          <FormattedMessage {...messages.backToResults} />
        </Button>
      </Box>
      <Section
        title={<FormattedMessage {...messages.findingsTitle} />}
        description={<FormattedMessage {...messages.findingsDescription} />}
      >
        <List variant="divided">
          {rankFindings(audit.markets).map(({ finding, market }) => (
            <ListItem key={finding.id}>
              <Row
                spacing="2u"
                alignX="spaceBetween"
                alignY="center"
                wrap="wrap"
                constrainChildren={false}
              >
                <Box flexSize="grow" minWidth="0">
                  <Rows spacing="0.5u">
                    <MarketName market={market} />
                    <Text size="small" weight="medium" wrapStyle="pretty">
                      {finding.title}
                    </Text>
                    <Text size="small" tone="subtle" wrapStyle="pretty">
                      {finding.summary}
                    </Text>
                  </Rows>
                </Box>
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={intl.formatMessage(messages.openProblemNamed, {
                    problem: finding.title,
                  })}
                  onClick={() => onOpenFinding({ finding, market })}
                >
                  <FormattedMessage {...messages.openProblem} />
                </Button>
              </Row>
            </ListItem>
          ))}
        </List>
      </Section>
    </Rows>
  );
}
