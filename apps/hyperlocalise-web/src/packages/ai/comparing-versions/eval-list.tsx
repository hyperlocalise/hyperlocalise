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
import { PlusIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { EmptyScene } from "@/components/ui/empty-scene";
import { Language } from "@/components/ui/language";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { LoadError } from "@/components/ui/load-error";
import { PageHeader } from "@/components/ui/page-header";
import { PageShell } from "@/components/ui/page-shell";
import { RelativeTime } from "@/components/ui/relative-time";
import { Skeleton } from "@/components/ui/skeleton";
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

import type { NamedEvalRun } from "./eval";
import { EvalBadge } from "./eval-badges";
import { evalListMessages as messages } from "./eval-list.messages";

/** Every eval of a workspace, the newest first. */
export function EvalList({
  evals,
  error,
  onRetry,
  onNew,
  renderLink,
}: {
  /** Undefined while they load. */
  evals: readonly NamedEvalRun[] | undefined;
  /** They didn't load. */
  error: boolean;
  onRetry: () => void;
  onNew: () => void;
  /** Links the name of an eval to its page. */
  renderLink: (evalRun: NamedEvalRun, name: string) => ReactNode;
}) {
  const intl = useIntl();
  const newButton = (
    <Button type="button" onClick={onNew}>
      <PlusIcon data-icon="inline-start" />
      <FormattedMessage {...messages.newEval} />
    </Button>
  );
  const isEmpty = evals?.length === 0;

  return (
    <PageShell data-testid="page-evals">
      <PageHeader
        title={intl.formatMessage(messages.title)}
        // An empty list has the button in its middle.
        actions={isEmpty ? undefined : newButton}
      />
      {error && !evals ? (
        <LoadError title={intl.formatMessage(messages.loadFailed)} onRetry={onRetry} />
      ) : !evals ? (
        <Skeleton height={160} width="full" />
      ) : isEmpty ? (
        <Empty>
          <EmptyMedia>
            <EmptyScene scene="languages" />
          </EmptyMedia>
          <EmptyHeader>
            <EmptyTitle>
              <FormattedMessage {...messages.emptyTitle} />
            </EmptyTitle>
            <EmptyDescription>
              <FormattedMessage {...messages.emptyDescription} />
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>{newButton}</EmptyContent>
        </Empty>
      ) : (
        <Table
          aria-label={intl.formatMessage(messages.title)}
          stackBelow="medium"
          frame="outline"
          rowHover
        >
          <TableHeader>
            <TableRow>
              <TableHead>
                <FormattedMessage {...messages.name} />
              </TableHead>
              <TableHead>
                <FormattedMessage {...messages.strings} />
              </TableHead>
              <TableHead width="wide">
                <FormattedMessage {...messages.result} />
              </TableHead>
              <TableHead width="compact">
                <FormattedMessage {...messages.started} />
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {evals.map((evalRun) => {
              const { run, baseline, candidate, testSet } = evalRun;
              const name = intl.formatMessage(messages.versus, {
                candidate: candidate.name,
                baseline: baseline.name,
              });
              return (
                <TableRow key={run.id}>
                  <TableRowHeader overflow="anywhere">{renderLink(evalRun, name)}</TableRowHeader>
                  <TableCell label={intl.formatMessage(messages.strings)}>
                    <Rows spacing="0.25u">
                      <Text size="small" breakBehavior="anywhere">
                        {testSet.projectName}
                      </Text>
                      <Row spacing="1u" wrap="wrap" textSize="xsmall" textTone="subtle">
                        <Language locale={testSet.targetLocale} show="name" />
                        <Text tagName="span" size="inherit" tone="inherit">
                          <FormattedMessage
                            {...messages.stringCount}
                            values={{ count: testSet.stringCount }}
                          />
                        </Text>
                      </Row>
                    </Rows>
                  </TableCell>
                  <TableCell label={intl.formatMessage(messages.result)}>
                    <EvalBadge run={run} />
                  </TableCell>
                  <TableCell label={intl.formatMessage(messages.started)} tone="subtle">
                    <RelativeTime value={run.createdAt} />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </PageShell>
  );
}
