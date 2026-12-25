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
import { NoValue } from "@/components/ui/no-value";
import type { ReactElement, ReactNode } from "react";
import { PlusIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableRowHeader,
} from "@/components/ui/table";
import { Text } from "@/components/ui/typography";
import { DomainResearchEmpty } from "@/packages/domains/researching-domains/domain-research-empty";

import { domainListMessages as messages } from "./domain-list.messages";
import { DomainPageHeader } from "./domain-page-header";
import { DomainStatusBadge } from "./domain-status-badge";
import type { TrackedDomain } from "./tracked-domain";

/** Draws the app's link to a domain. */
export type RenderDomainLink = (link: {
  domainId: string;
  className?: string;
  children?: ReactNode;
}) => ReactElement;

/** Every domain of the workspace, with its page title and the way to add one. */
export function DomainList({
  domains,
  isLoading = false,
  onAddDomain,
  onEditLocales,
  renderLink,
}: {
  /** Null when the domains did not load. */
  domains: readonly TrackedDomain[] | null;
  isLoading?: boolean;
  /** Left out for people who may not link domains. */
  onAddDomain?: () => void;
  /** Left out for people who may not link domains. */
  onEditLocales?: (domainId: string) => void;
  renderLink: RenderDomainLink;
}) {
  const intl = useIntl();
  const hasDomains = domains !== null && domains.length > 0;
  const addDomainAction = onAddDomain ? (
    <Button type="button" size="sm" onClick={onAddDomain}>
      <PlusIcon />
      <FormattedMessage {...messages.addDomain} />
    </Button>
  ) : undefined;

  return (
    <>
      <DomainPageHeader
        titleVisibility="visible"
        title={<FormattedMessage {...messages.pageTitle} />}
        actions={hasDomains ? addDomainAction : null}
      />

      {hasDomains ? (
        <Table
          frame="card"
          density="comfortable"
          stackBelow="medium"
          rowHover
          aria-label={intl.formatMessage(messages.pageTitle)}
        >
          <TableHeader background="muted">
            <TableRow>
              <TableHead>
                <FormattedMessage {...messages.columnDomain} />
              </TableHead>
              <TableHead>
                <FormattedMessage {...messages.columnLocales} />
              </TableHead>
              <TableHead numeric>
                <FormattedMessage {...messages.columnScore} />
              </TableHead>
              <TableHead>
                <FormattedMessage {...messages.columnStatus} />
              </TableHead>
              <TableHead hideLabel>
                <FormattedMessage {...messages.columnActions} />
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {domains.map((domain) => (
              <TableRow key={domain.id}>
                <TableRowHeader overflow="anywhere">
                  {renderLink({
                    domainId: domain.id,
                    className: "font-medium text-foreground underline-offset-4 hover:underline",
                    children: domain.domainKey,
                  })}
                </TableRowHeader>
                <TableCell label={<FormattedMessage {...messages.columnLocales} />}>
                  <Row spacing="1u" wrap="wrap" constrainChildren={false} width="auto">
                    {domain.locales.map((locale) => (
                      <Badge key={locale.id} variant="secondary">
                        {locale.label}
                      </Badge>
                    ))}
                  </Row>
                </TableCell>
                <TableCell
                  numeric
                  tone="subtle"
                  label={<FormattedMessage {...messages.columnScore} />}
                >
                  {domain.score ?? (
                    <NoValue label={intl.formatMessage(messages.scoreUnavailable)} />
                  )}
                </TableCell>
                <TableCell label={<FormattedMessage {...messages.columnStatus} />}>
                  <DomainStatusBadge status={domain.status} />
                </TableCell>
                <TableCell>
                  <Row spacing="1u" alignX="end" wrap="wrap" constrainChildren={false} width="auto">
                    {onEditLocales && domain.status === "verified" ? (
                      <Button
                        size="sm"
                        variant="outline"
                        type="button"
                        onClick={() => onEditLocales(domain.id)}
                      >
                        <FormattedMessage {...messages.editLocales} />
                      </Button>
                    ) : null}
                    <Button
                      size="sm"
                      variant="outline"
                      render={renderLink({ domainId: domain.id })}
                    >
                      <FormattedMessage {...messages.openDomain} />
                    </Button>
                  </Row>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <Box overflow="hidden" borderRadius="medium" border="standard" background="surface">
          {isLoading || !domains ? (
            <Box paddingX="2u" paddingY="3u">
              <Text size="small" tone="subtle">
                <FormattedMessage {...(isLoading ? messages.loading : messages.loadError)} />
              </Text>
            </Box>
          ) : (
            <Box padding="2u">
              <DomainResearchEmpty
                firstUse
                title={<FormattedMessage {...messages.emptyTitle} />}
                description={<FormattedMessage {...messages.emptyDescription} />}
                action={addDomainAction}
              />
            </Box>
          )}
        </Box>
      )}
    </>
  );
}
