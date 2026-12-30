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
import { ListToolbar } from "@/components/ui/list-toolbar";
import { PlusIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { TIME_COLUMN_SIZE } from "@/components/ui/table-column-layout";
import { Button } from "@/components/ui/button";
import { CellText } from "@/components/ui/cell-text";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { EmptyScene } from "@/components/ui/empty-scene";
import { ListTable, type GroupedTableColumn } from "@/components/ui/grouped-table";
import { Language } from "@/components/ui/language";
import { LoadError } from "@/components/ui/load-error";
import { PageShell } from "@/components/ui/page-shell";
import { RelativeTime } from "@/components/ui/relative-time";
import { RowName } from "@/components/ui/row-name";
import { statusSortValue } from "@/components/ui/status-badge";
import { TableColumnsMenu } from "@/components/ui/table-columns-menu";
import { useTableLayout } from "@/components/ui/use-table-layout";

import type { NamedEvalRun } from "./eval";
import { EvalBadge, evalStatusKind } from "./eval-badges";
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
  const table = useTableLayout("evals");
  const nameOf = ({ candidate, baseline }: NamedEvalRun) =>
    intl.formatMessage(messages.versus, { candidate: candidate.name, baseline: baseline.name });
  const columns: GroupedTableColumn<NamedEvalRun>[] = [
    {
      id: "name",
      label: intl.formatMessage(messages.name),
      primary: true,
      sortValue: nameOf,
      cell: (evalRun) => (
        <RowName name={renderLink(evalRun, nameOf(evalRun))} fullName={nameOf(evalRun)} />
      ),
    },
    {
      id: "result",
      label: intl.formatMessage(messages.result),
      kind: "status",
      width: "wide",
      minRem: 9,
      sortValue: (evalRun) => statusSortValue(evalStatusKind(evalRun)),
      cell: ({ run, judgeCheck }) => <EvalBadge run={run} judgeCheck={judgeCheck} />,
    },
    {
      id: "project",
      label: intl.formatMessage(messages.project),
      width: "medium",
      minRem: 8,
      sortValue: ({ testSet }) => testSet.projectName,
      cell: ({ testSet }) => <CellText>{testSet.projectName}</CellText>,
    },
    {
      id: "language",
      label: intl.formatMessage(messages.language),
      width: "medium",
      minRem: 8,
      sortValue: ({ testSet }) => testSet.targetLocale,
      cell: ({ testSet }) => <Language locale={testSet.targetLocale} show="name" />,
    },
    {
      id: "strings",
      label: intl.formatMessage(messages.strings),
      numeric: true,
      width: "narrow",
      minRem: 6,
      sortValue: ({ testSet }) => testSet.stringCount,
      cell: ({ testSet }) => intl.formatNumber(testSet.stringCount),
    },
    {
      id: "started",
      label: intl.formatMessage(messages.started),
      kind: "date",
      ...TIME_COLUMN_SIZE,
      sortValue: ({ run }) => Date.parse(run.createdAt),
      cell: ({ run }) => <RelativeTime value={run.createdAt} />,
    },
  ];

  return (
    <PageShell data-testid="page-evals">
      <ListToolbar
        title={intl.formatMessage(messages.title)}
        // An empty list has the button in its middle.
        controls={isEmpty ? undefined : <TableColumnsMenu columns={columns} table={table} />}
        actions={isEmpty ? undefined : newButton}
      />
      {error && !evals ? (
        <LoadError title={intl.formatMessage(messages.loadFailed)} onRetry={onRetry} />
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
        <ListTable
          ariaLabel={intl.formatMessage(messages.title)}
          columns={columns}
          table={table}
          things="evals"
          rows={evals ?? []}
          isLoading={!evals}
          getRowId={({ run }) => run.id}
        />
      )}
    </PageShell>
  );
}
