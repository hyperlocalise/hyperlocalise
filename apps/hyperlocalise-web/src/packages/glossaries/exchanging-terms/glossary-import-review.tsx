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
import { ChangedText } from "@/components/ui/changed-text";
import { Rows } from "@/components/ui/layout/rows";
import { PageHeader } from "@/components/ui/page-header";
import { useState, type ReactElement, type ReactNode } from "react";
import { FormattedMessage, useIntl, type IntlShape, type MessageDescriptor } from "react-intl";

import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { OperationProgress } from "@/components/ui/operation-progress";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableRowHeader,
} from "@/components/ui/table";
import { Text, Title } from "@/components/ui/typography";
import { List, ListItem } from "@/components/ui/list";
import { Language } from "@/components/ui/language";
import {
  glossaryFieldValue,
  isGlossaryTextField,
} from "@/packages/glossaries/tracking-glossary-changes/glossary-changes";

import {
  glossaryImportFieldMessage,
  glossaryImportSkipMessage,
} from "./matching-columns/import-field-labels";
import type {
  GlossaryImportPreview,
  GlossaryImportPreviewRow,
  GlossaryRun,
} from "./glossary-exchange";
import { glossaryImportMessages as messages } from "./glossary-import.messages";

/** Changes shown for one concept before "more changes". */
const VISIBLE_CHANGES = 6;

function count(run: GlossaryRun, key: string): number {
  const value = run.counts[key];
  return typeof value === "number" ? value : 0;
}

/** The concepts an import writes. Replace all deletes and imports the unchanged ones again. */
function importedConceptCount(run: GlossaryRun): number {
  const changed = count(run, "new") + count(run, "updated");
  return isReplace(run) ? changed + count(run, "unchanged") : changed;
}

/** Only a preview of a replace import counts removed concepts. */
function isReplace(run: GlossaryRun): boolean {
  return typeof run.counts.removed === "number";
}

/** What a glossary import would change, with the button that applies it. */
export function GlossaryImportReview({
  run,
  glossaryName,
  backLink,
  newImportLink,
  renderRunLink,
  onCommit,
}: {
  /** A preview run. */
  run: GlossaryRun;
  glossaryName?: string;
  backLink: ReactElement;
  newImportLink: ReactElement;
  /** A link to the import that a preview became. */
  renderRunLink: (runId: string, props: { className: string; children: ReactNode }) => ReactElement;
  /** Starts the import and opens it. Rejects with an error whose message says why. */
  onCommit: () => Promise<void>;
}) {
  const intl = useIntl();
  // Stays true after the import has started, until its page opens.
  const [busy, setBusy] = useState(false);
  const [commitError, setCommitError] = useState<string | null>(null);
  const commit = async () => {
    setCommitError(null);
    setBusy(true);
    try {
      await onCommit();
    } catch (error) {
      setCommitError(
        error instanceof Error ? error.message : intl.formatMessage(messages.commitFailed),
      );
      setBusy(false);
    }
  };

  const preview = run.status === "completed" ? run.preview : undefined;
  const conceptCount = importedConceptCount(run);
  const chooseAnotherFile = (
    <Button variant="outline" render={newImportLink}>
      <FormattedMessage {...messages.chooseAnotherFile} />
    </Button>
  );

  return (
    <Box
      tagName="main"
      centered
      width="full"
      maxWidth="wide"
      display="grid"
      spacing="3u"
      paddingY="4u"
      data-testid="page-glossary-import"
    >
      <PageHeader
        titleVisibility="visible"
        back={{
          label: <FormattedMessage {...messages.backToGlossary} />,
          link: backLink,
        }}
        title={<FormattedMessage {...messages.reviewTitle} />}
        description={
          <Text tagName="span" size="inherit" breakBehavior="anywhere">
            {[glossaryName, run.sourceFilename].filter(Boolean).join(" · ")}
          </Text>
        }
      />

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
          <Box>{chooseAnotherFile}</Box>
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
          {preview.skipped.length > 0 ? (
            <PreviewSkipped title={messages.skippedTitle} skipped={preview.skipped} />
          ) : null}
          {preview.pictures?.length ? (
            <PreviewSkipped title={messages.picturesTitle} skipped={preview.pictures} />
          ) : null}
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
                {renderRunLink(run.committedRunId, {
                  className: "font-medium text-primary underline-offset-4 hover:underline",
                  children: <FormattedMessage {...messages.viewImport} />,
                })}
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
          {commitError !== null ? (
            <Text size="small" tone="critical" role="alert">
              {commitError}
            </Text>
          ) : null}
          <Row spacing="1u" alignX="end" wrap="wrap" constrainChildren={false} width="auto">
            {chooseAnotherFile}
            {run.committedRunId ? null : (
              <Button
                type="button"
                variant={isReplace(run) ? "destructive" : "default"}
                pending={busy}
                disabled={conceptCount === 0 || preview.replaceBlocked}
                onClick={() => void commit()}
              >
                <FormattedMessage {...messages.importConcepts} values={{ count: conceptCount }} />
              </Button>
            )}
          </Row>
        </>
      )}
    </Box>
  );
}

function PreviewCounts({ run }: { run: GlossaryRun }) {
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
    <Table minWidth="large" stackBelow="small" frame="outline">
      <TableHeader background="muted">
        <TableRow>
          {headers.map((header, index) => (
            // The headers of a table never change order.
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

function PreviewChanges({ rows }: { rows: readonly GlossaryImportPreviewRow[] }) {
  return (
    <Box tagName="section" display="grid" spacing="1.5u">
      <Title tagName="h2" typographyRole="section-title">
        <FormattedMessage {...messages.changesTitle} />
      </Title>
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

/** An uploaded picture reads as one, not as the id it has here. */
function changedValue(field: string, value: string | null, intl: IntlShape) {
  return field === "figure" && value ? glossaryFieldValue(field, value, intl) : value;
}

function ChangeList({ row }: { row: GlossaryImportPreviewRow }) {
  const intl = useIntl();
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? row.changes : row.changes.slice(0, VISIBLE_CHANGES);
  const hidden = row.changes.length - visible.length;
  return (
    <Rows spacing="1u" alignX="start">
      <List spacing="1u">
        {visible.map((change, index) => {
          const field = glossaryImportFieldMessage(change.field);
          const fieldLabel = field ? intl.formatMessage(field) : change.field;
          return (
            <ListItem key={index}>
              <Row
                tagName="span"
                width="auto"
                spacing="1u"
                spacingY="0"
                alignY="baseline"
                wrap="wrap"
              >
                <Text tagName="span" size="small" tone="subtle">
                  {change.locale ? (
                    <>
                      <Language locale={change.locale} show="name" /> · {fieldLabel}
                    </>
                  ) : (
                    fieldLabel
                  )}
                </Text>
                <bdi className="wrap-anywhere">
                  <ChangedText
                    before={changedValue(change.field, change.before, intl)}
                    after={changedValue(change.field, change.after, intl)}
                    locale={change.locale ?? undefined}
                    whole={!isGlossaryTextField(change.field)}
                  />
                </bdi>
              </Row>
            </ListItem>
          );
        })}
      </List>
      {hidden > 0 ? (
        <Button type="button" variant="link" size="sm" onClick={() => setExpanded(true)}>
          <FormattedMessage {...messages.moreChanges} values={{ count: hidden }} />
        </Button>
      ) : null}
    </Rows>
  );
}

/** What the import leaves out of the file, and why. */
function PreviewSkipped({
  title,
  skipped,
}: {
  title: MessageDescriptor;
  skipped: GlossaryImportPreview["skipped"];
}) {
  const intl = useIntl();
  return (
    <Box tagName="section" display="grid" spacing="1.5u">
      <Title tagName="h2" typographyRole="section-title">
        <FormattedMessage {...title} />
      </Title>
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
            <TableRow key={index} alignY="top">
              <TableCell
                numeric
                align="start"
                width="icon"
                tone="subtle"
                label={<FormattedMessage {...messages.rowHeader} />}
              >
                {entry.sourceRow === null ? <NoValue /> : intl.formatNumber(entry.sourceRow)}
              </TableCell>
              <TableCell
                weight="medium"
                overflow="anywhere"
                label={entry.term ? undefined : <FormattedMessage {...messages.termHeader} />}
              >
                {entry.term || <NoValue />}
              </TableCell>
              <TableCell>{reason ? <FormattedMessage {...reason} /> : entry.message}</TableCell>
            </TableRow>
          );
        })}
      </PreviewTable>
    </Box>
  );
}
