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

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { LoadError } from "@/components/ui/load-error";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/typography";

import type { GlossaryRun } from "./glossary-exchange";
import { formatGlossaryRunName } from "./glossary-run-name";
import { glossaryRunMessages as messages } from "./glossary-runs.messages";
import { GlossaryRunStatusBadge } from "./naming-states/glossary-run-status-badge";
import { ExactTime } from "@/components/ui/relative-time";

/** The page with every import and export of a glossary, newest first. */
export function GlossaryRunHistory({
  runs,
  status,
  onRetry,
  glossaryName,
  backLink,
  reportLink,
  hasMore,
  loadingMore,
  onLoadMore,
}: {
  runs: readonly GlossaryRun[];
  status: "loading" | "failed" | "ready";
  onRetry: () => void;
  glossaryName?: string;
  backLink: ReactElement;
  /** An empty link to the report of a run. */
  reportLink: (runId: string) => ReactElement;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
}) {
  const intl = useIntl();
  return (
    <Box
      tagName="main"
      centered
      width="full"
      maxWidth="wide"
      display="grid"
      spacing="3u"
      paddingY="4u"
      data-testid="page-glossary-imports"
    >
      <PageHeader
        titleVisibility="visible"
        back={{
          label: <FormattedMessage {...messages.back} />,
          link: backLink,
        }}
        title={<FormattedMessage {...messages.title} />}
        description={<FormattedMessage {...messages.description} />}
        meta={
          glossaryName ? (
            <FormattedMessage {...messages.glossary} values={{ name: glossaryName }} />
          ) : null
        }
      />
      {status === "loading" ? (
        <Box
          role="status"
          display="grid"
          spacing="1.5u"
          aria-label={intl.formatMessage(messages.loading)}
        >
          {[1, 2, 3].map((item) => (
            <Skeleton key={item} height={24} width="full" />
          ))}
        </Box>
      ) : null}
      {status === "failed" ? (
        <LoadError
          size="compact"
          title={<FormattedMessage {...messages.error} />}
          onRetry={onRetry}
        />
      ) : null}
      {status === "ready" && runs.length === 0 ? (
        <Empty size="compact" frame="dashed">
          <EmptyHeader>
            <EmptyDescription>
              <FormattedMessage {...messages.empty} />
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : null}
      {runs.length > 0 ? (
        <Box display="grid" spacing="1.5u">
          {runs.map((run) => (
            <RunCard key={run.id} run={run} reportLink={reportLink(run.id)} />
          ))}
          {hasMore ? (
            <Row spacing="0" alignX="center" width="auto">
              <Button type="button" variant="outline" disabled={loadingMore} onClick={onLoadMore}>
                <FormattedMessage {...messages.loadMore} />
              </Button>
            </Row>
          ) : null}
        </Box>
      ) : null}
    </Box>
  );
}

function RunCard({ run, reportLink }: { run: GlossaryRun; reportLink: ReactElement }) {
  const intl = useIntl();
  const runName = formatGlossaryRunName(run, intl);
  return (
    <Box
      display="flex"
      spacing="1.5u"
      alignY="center"
      alignX="spaceBetween"
      collapseBelow="small"
      border="standard"
      borderRadius="panel"
      padding="2u"
    >
      <Rows spacing="0.5u" minWidth="0">
        <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
          <Text weight="medium">{runName}</Text>
          <Badge variant="outline">{run.format.toUpperCase()}</Badge>
          {run.mode === "preview" ? (
            <Badge variant="outline">
              <FormattedMessage {...messages.preview} />
            </Badge>
          ) : null}
          <GlossaryRunStatusBadge status={run.status} />
        </Row>
        <Text size="xsmall" tone="subtle">
          <ExactTime value={run.createdAt} />
        </Text>
        {run.errorMessage ? (
          <Text size="xsmall" tone="critical">
            {run.errorMessage}
          </Text>
        ) : null}
      </Rows>
      <Button size="sm" variant="outline" render={reportLink}>
        <FormattedMessage {...messages.viewReport} />
      </Button>
    </Box>
  );
}
