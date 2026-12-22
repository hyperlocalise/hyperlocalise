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
import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ArrowRightIcon } from "@phosphor-icons/react";
import { useMutation } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { OperationProgress } from "@/components/ui/operation-progress";
import { Spinner } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableRowHeader,
} from "@/components/ui/table";
import { Text, TypographyH1, TypographyH2 } from "@/components/ui/typography";
import type {
  GlossaryImportPreview,
  GlossaryImportPreviewRow,
  GlossaryInterchangeRun,
} from "@/lib/go-svc/go-svc-client.types";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { List, ListItem } from "@/components/ui/list";

import { glossaryImportFieldMessage, glossaryImportSkipMessage } from "./glossary-import-labels";
import { glossaryImportMessages as messages } from "./glossary-import.messages";

/** Changes shown for one concept before "more changes". */
const VISIBLE_CHANGES = 6;

function count(run: GlossaryInterchangeRun, key: string): number {
  const value = run.counts[key];
  return typeof value === "number" ? value : 0;
}

/** The concepts an import writes. Replace all deletes and imports the unchanged ones again. */
export function glossaryImportConceptCount(run: GlossaryInterchangeRun): number {
  const changed = count(run, "new") + count(run, "updated");
  return isReplace(run) ? changed + count(run, "unchanged") : changed;
}

/** Only a preview of a replace import counts removed concepts. */
function isReplace(run: GlossaryInterchangeRun): boolean {
  return typeof run.counts.removed === "number";
}

/** What a glossary import would change, with the button that applies it. */
export function GlossaryImportReview({
  organizationSlug,
  glossaryId,
  glossaryName,
  run,
}: {
  organizationSlug: string;
  glossaryId: string;
  glossaryName?: string;
  /** A preview run. */
  run: GlossaryInterchangeRun;
}) {
  const intl = useIntl();
  const router = useRouter();
  const { client } = useGoSvcClient();
  const importsHref = `/org/${organizationSlug}/glossaries/${glossaryId}/imports`;
  const commit = useMutation({
    mutationFn: () => client.glossary.importCommit(organizationSlug, glossaryId, run.id),
    onSuccess: ({ reportId }) => router.push(`${importsHref}/${encodeURIComponent(reportId)}`),
  });

  const preview = run.status === "completed" ? run.preview : undefined;
  const conceptCount = glossaryImportConceptCount(run);
  const busy = commit.isPending || commit.isSuccess;
  const chooseAnotherFile = (
    <Button
      variant="outline"
      nativeButton={false}
      render={<OrgNavLink href={`${importsHref}/new`} />}
    >
      <FormattedMessage {...messages.chooseAnotherFile} />
    </Button>
  );

  return (
    <main className="mx-auto grid w-full max-w-5xl gap-6 py-8" data-testid="page-glossary-import">
      <Row
        spacing="2u"
        alignX="spaceBetween"
        alignY="end"
        wrap="wrap"
        constrainChildren={false}
        width="auto"
      >
        <Box minWidth="0">
          <TypographyH1>
            <FormattedMessage {...messages.reviewTitle} />
          </TypographyH1>
          <Text tone="subtle" breakBehavior="anywhere">
            {[glossaryName, run.sourceFilename].filter(Boolean).join(" · ")}
          </Text>
        </Box>
        <Button
          variant="outline"
          nativeButton={false}
          render={<OrgNavLink href={`/org/${organizationSlug}/glossaries/${glossaryId}`} />}
        >
          <FormattedMessage {...messages.backToGlossary} />
        </Button>
      </Row>

      {run.status === "failed" ? (
        <>
          <Alert variant="destructive" announce="urgent">
            <AlertTitle>
              <FormattedMessage {...messages.reviewFailedTitle} />
            </AlertTitle>
            <AlertDescription>
              {run.errorMessage || <FormattedMessage {...messages.reviewFailedFallback} />}
            </AlertDescription>
          </Alert>
          <div>{chooseAnotherFile}</div>
        </>
      ) : !preview ? (
        <Box
          display="flex"
          alignX="center"
          border="standard"
          borderRadius="panel"
          paddingX="2u"
          paddingY="8u"
        >
          <OperationProgress
            label={<FormattedMessage {...messages.reviewPreparing} />}
            slowHint={<FormattedMessage {...messages.reviewPreparingSlow} />}
          />
        </Box>
      ) : (
        <>
          <PreviewCounts run={run} />
          <PreviewChanges rows={preview.rows} />
          {preview.skipped.length > 0 ? <PreviewSkipped skipped={preview.skipped} /> : null}
          {preview.truncated ? (
            <Text size="small" tone="subtle">
              <FormattedMessage {...messages.truncated} />
            </Text>
          ) : null}

          {run.committedRunId ? (
            <Alert announce="static">
              <AlertTitle>
                <FormattedMessage {...messages.alreadyImported} />
              </AlertTitle>
              <AlertDescription>
                <OrgNavLink
                  className="font-medium text-primary underline-offset-4 hover:underline"
                  href={`${importsHref}/${run.committedRunId}`}
                >
                  <FormattedMessage {...messages.viewImport} />
                </OrgNavLink>
              </AlertDescription>
            </Alert>
          ) : (
            <Alert announce="static">
              <AlertTitle>
                <FormattedMessage {...messages.beforeTitle} />
              </AlertTitle>
              <AlertDescription>
                <List marker="disc" spacing="0.5u">
                  <ListItem>
                    <FormattedMessage {...messages.beforeNothingChanged} />
                  </ListItem>
                  {isReplace(run) ? (
                    <ListItem>
                      <Text tagName="span" tone="critical" size="inherit">
                        <FormattedMessage {...messages.beforeReplace} />
                      </Text>
                    </ListItem>
                  ) : null}
                  {preview.skipped.length > 0 ? (
                    <ListItem>
                      <FormattedMessage {...messages.beforeSkipped} />
                    </ListItem>
                  ) : null}
                  <ListItem>
                    <FormattedMessage {...messages.beforeStale} />
                  </ListItem>
                </List>
              </AlertDescription>
            </Alert>
          )}

          {preview.replaceBlocked ? (
            <Text size="small" tone="critical" role="alert">
              <FormattedMessage {...messages.replaceBlocked} />
            </Text>
          ) : null}
          {commit.isError ? (
            <Text size="small" tone="critical" role="alert">
              {goSvcErrorMessage(commit.error, intl.formatMessage(messages.commitFailed))}
            </Text>
          ) : null}
          <Row spacing="1u" alignX="end" wrap="wrap" constrainChildren={false} width="auto">
            {chooseAnotherFile}
            {run.committedRunId ? null : (
              <Button
                type="button"
                variant={isReplace(run) ? "destructive" : "default"}
                disabled={busy || conceptCount === 0 || preview.replaceBlocked}
                onClick={() => commit.mutate()}
              >
                {busy ? <Spinner data-icon="inline-start" /> : null}
                <FormattedMessage {...messages.importConcepts} values={{ count: conceptCount }} />
              </Button>
            )}
          </Row>
        </>
      )}
    </main>
  );
}

function PreviewCounts({ run }: { run: GlossaryInterchangeRun }) {
  const intl = useIntl();
  const counts = [
    { key: "new", label: messages.countNew },
    { key: "updated", label: messages.countUpdated },
    { key: "unchanged", label: messages.countUnchanged },
    ...(isReplace(run) ? [{ key: "removed", label: messages.countRemoved }] : []),
    { key: "skipped", label: messages.countSkipped },
  ];
  return (
    <dl className="grid grid-cols-2 gap-3 sm:auto-cols-fr sm:grid-flow-col sm:grid-cols-none">
      {counts.map(({ key, label }) => (
        <Box
          key={key}
          display="flex"
          flexDirection="column-reverse"
          alignX="end"
          spacing="0.5u"
          borderRadius="panel"
          border="standard"
          padding="2u"
        >
          <dt className="text-sm text-muted-foreground">
            <FormattedMessage {...label} />
          </dt>
          <dd className="text-2xl font-semibold tabular-nums">
            {intl.formatNumber(count(run, key))}
          </dd>
        </Box>
      ))}
    </dl>
  );
}

function PreviewTable({ headers, children }: { headers: ReactNode[]; children: ReactNode }) {
  return (
    <Table minWidth="large" frame="outline">
      <TableHeader background="muted">
        <TableRow>
          {headers.map((header, index) => (
            // The headers of a table never change order.
            // eslint-disable-next-line react/no-array-index-key
            <TableHead key={index}>{header}</TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>{children}</TableBody>
    </Table>
  );
}

const KIND_BADGES = {
  new: { message: messages.kindNew, variant: "success" },
  updated: { message: messages.kindUpdated, variant: "secondary" },
  removed: { message: messages.kindRemoved, variant: "destructive" },
} as const;

function PreviewChanges({ rows }: { rows: GlossaryImportPreviewRow[] }) {
  return (
    <Box tagName="section" display="grid" spacing="1.5u">
      <TypographyH2 size="small">
        <FormattedMessage {...messages.changesTitle} />
      </TypographyH2>
      {rows.length === 0 ? (
        <Empty size="compact" frame="dashed">
          <EmptyHeader>
            <EmptyDescription>
              <FormattedMessage {...messages.changesEmpty} />
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <PreviewTable
          headers={[
            <FormattedMessage key="concept" {...messages.conceptHeader} />,
            <FormattedMessage key="change" {...messages.changeHeader} />,
            <FormattedMessage key="details" {...messages.detailsHeader} />,
          ]}
        >
          {rows.map((row, index) => (
            // New concepts have no ID yet, and two may share a primary term.
            // eslint-disable-next-line react/no-array-index-key
            <TableRow key={index} alignY="top">
              <TableRowHeader width="quarter" overflow="anywhere">
                {row.primaryTerm}
              </TableRowHeader>
              <TableCell>
                <Badge variant={KIND_BADGES[row.kind].variant}>
                  <FormattedMessage {...KIND_BADGES[row.kind].message} />
                </Badge>
              </TableCell>
              <TableCell>
                <ChangeList row={row} />
              </TableCell>
            </TableRow>
          ))}
        </PreviewTable>
      )}
    </Box>
  );
}

function ChangeList({ row }: { row: GlossaryImportPreviewRow }) {
  const intl = useIntl();
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? row.changes : row.changes.slice(0, VISIBLE_CHANGES);
  const hidden = row.changes.length - visible.length;
  return (
    <div className="grid justify-items-start gap-1.5">
      <List spacing="0.75u">
        {visible.map((change, index) => {
          const field = glossaryImportFieldMessage(change.field);
          const fieldLabel = field ? intl.formatMessage(field) : change.field;
          return (
            // eslint-disable-next-line react/no-array-index-key
            <ListItem key={index}>
              <span className="flex flex-wrap items-baseline gap-x-2 wrap-anywhere">
                <Text tagName="span" size="xsmall" tone="subtle">
                  {change.locale ? `${change.locale} · ${fieldLabel}` : fieldLabel}
                </Text>
                {change.before !== null ? (
                  <del
                    className="text-muted-foreground"
                    aria-label={intl.formatMessage(messages.changeBefore, { value: change.before })}
                  >
                    {change.before}
                  </del>
                ) : null}
                {change.before !== null && change.after !== null ? (
                  <ArrowRightIcon aria-hidden className="size-3 self-center rtl:rotate-180" />
                ) : null}
                {change.after !== null ? (
                  <ins
                    className="no-underline"
                    aria-label={intl.formatMessage(messages.changeAfter, { value: change.after })}
                  >
                    {change.after}
                  </ins>
                ) : null}
              </span>
            </ListItem>
          );
        })}
      </List>
      {hidden > 0 ? (
        <Button type="button" variant="link" size="sm" onClick={() => setExpanded(true)}>
          <FormattedMessage {...messages.moreChanges} values={{ count: hidden }} />
        </Button>
      ) : null}
    </div>
  );
}

function PreviewSkipped({ skipped }: { skipped: GlossaryImportPreview["skipped"] }) {
  const intl = useIntl();
  return (
    <Box tagName="section" display="grid" spacing="1.5u">
      <TypographyH2 size="small">
        <FormattedMessage {...messages.skippedTitle} />
      </TypographyH2>
      <PreviewTable
        headers={[
          <FormattedMessage key="row" {...messages.rowHeader} />,
          <FormattedMessage key="term" {...messages.termHeader} />,
          <FormattedMessage key="reason" {...messages.reasonHeader} />,
        ]}
      >
        {skipped.map((entry, index) => {
          const reason = glossaryImportSkipMessage(entry.code);
          return (
            // One file row can hold several skipped terms.
            // eslint-disable-next-line react/no-array-index-key
            <TableRow key={index} alignY="top">
              <TableCell numeric align="start" width="icon" tone="subtle">
                {entry.sourceRow === null ? "–" : intl.formatNumber(entry.sourceRow)}
              </TableCell>
              <TableCell weight="medium" overflow="anywhere">
                {entry.term || "–"}
              </TableCell>
              <TableCell>{reason ? <FormattedMessage {...reason} /> : entry.message}</TableCell>
            </TableRow>
          );
        })}
      </PreviewTable>
    </Box>
  );
}
