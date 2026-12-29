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
import { FormattedMessage, useIntl } from "react-intl";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { LanguageFlag } from "@/components/ui/language";
import { LoadError } from "@/components/ui/load-error";
import { PageHeader } from "@/components/ui/page-header";
import { PageShell } from "@/components/ui/page-shell";
import { RowName } from "@/components/ui/row-name";
import { Section } from "@/components/ui/section";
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

import { isEvalWorking, type NamedEvalRun } from "./eval";
import { EvalBadge } from "./eval-badges";
import { evalLanguagesMessages as messages } from "./eval-languages.messages";
import { evalListMessages } from "./eval-list.messages";

/** The same two versions compared in several languages, with a result for each. */
export function EvalLanguages({
  loaded,
  error,
  onRetry,
  onCancel,
  languageName,
  renderLink,
}: {
  /** Undefined while it loads. */
  loaded: { evals: readonly NamedEvalRun[]; skippedLocales: readonly string[] } | undefined;
  /** It didn't load. */
  error: boolean;
  onRetry: () => void;
  /** Cancels every eval that hasn't ended. */
  onCancel: () => Promise<void>;
  /** The name of a language in the app's language. */
  languageName: (locale: string) => string;
  /** Links the name of a language to its eval. */
  renderLink: (evalRun: NamedEvalRun, name: string) => ReactNode;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const [cancelling, setCancelling] = useState(false);
  const first = loaded?.evals[0];
  if (!loaded || !first) {
    return (
      <PageShell data-testid="page-eval-languages">
        {error || loaded ? (
          <LoadError
            titleTagName="h1"
            title={intl.formatMessage(messages.loadFailed)}
            onRetry={onRetry}
          />
        ) : (
          <Skeleton height={240} width="full" />
        )}
      </PageShell>
    );
  }

  async function cancel() {
    failure.clear();
    setCancelling(true);
    try {
      await onCancel();
    } catch (cause) {
      failure.show(intl.formatMessage(messages.cancelFailed), cause);
    } finally {
      setCancelling(false);
    }
  }

  const { evals, skippedLocales } = loaded;
  const working = evals.filter(({ run }) => isEvalWorking(run)).length;
  const done = evals.filter(({ run }) => run.status === "done");
  const better = done.filter(
    ({ run, judgeCheck }) =>
      run.summary?.outcome === "better" && judgeCheck?.status !== "not_trusted",
  ).length;
  const percent = (share: number) =>
    intl.formatNumber(share, { style: "percent", maximumFractionDigits: 0 });

  return (
    <PageShell data-testid="page-eval-languages" spacing="3u">
      <PageHeader
        titleVisibility="visible"
        title={intl.formatMessage(evalListMessages.versus, {
          candidate: first.candidate.name,
          baseline: first.baseline.name,
        })}
        meta={
          <>
            <Text tagName="span" size="small" tone="subtle" breakBehavior="anywhere">
              {first.testSet.projectName}
            </Text>
            <Text tagName="span" size="small" tone="subtle">
              <FormattedMessage {...messages.languageCount} values={{ count: evals.length }} />
            </Text>
          </>
        }
      />
      {skippedLocales.length > 0 ? (
        <Alert intent="neutral" announce="static">
          <AlertTitle>
            <FormattedMessage
              {...messages.skipped}
              values={{ languages: intl.formatList(skippedLocales.map(languageName)) }}
            />
          </AlertTitle>
          <AlertDescription>
            <FormattedMessage {...messages.skippedWhy} values={{ count: skippedLocales.length }} />
          </AlertDescription>
        </Alert>
      ) : null}
      <Section
        title={
          done.length === 0 ? (
            <FormattedMessage {...messages.noResults} />
          ) : (
            <FormattedMessage
              {...(better > 0 ? messages.betterIn : messages.notBetter)}
              values={{ better, count: done.length, name: first.candidate.name }}
            />
          )
        }
        description={
          working > 0 ? (
            <FormattedMessage {...messages.working} values={{ count: working }} />
          ) : undefined
        }
        actions={
          working > 0 ? (
            <Button
              type="button"
              variant="outline"
              pending={cancelling}
              onClick={() => void cancel()}
            >
              <FormattedMessage {...messages.cancel} />
            </Button>
          ) : undefined
        }
      >
        {failure.notice}
        <Table
          stickyFirstColumn
          aria-label={intl.formatMessage(messages.languages)}
          frame="outline"
        >
          <TableHeader>
            <TableRow>
              {(["language", "result", "wins", "editing", "strings"] as const).map((column) => (
                <TableHead key={column}>
                  <FormattedMessage {...messages[column]} />
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {evals.map((evalRun) => {
              const { run, testSet, judgeCheck } = evalRun;
              const { summary } = run;
              const hasEffort = Boolean(
                summary?.references && summary.candidate.editEffort !== undefined,
              );
              return (
                <TableRow key={run.id}>
                  <TableRowHeader weight="regular">
                    <RowName
                      leading={<LanguageFlag locale={testSet.targetLocale} />}
                      name={renderLink(evalRun, languageName(testSet.targetLocale))}
                      fullName={languageName(testSet.targetLocale)}
                    />
                  </TableRowHeader>
                  <TableCell>
                    <EvalBadge run={run} judgeCheck={judgeCheck} />
                  </TableCell>
                  <TableCell>
                    {summary ? (
                      <FormattedMessage
                        {...messages.winsValue}
                        values={{
                          candidate: summary.candidate.wins,
                          baseline: summary.baseline.wins,
                        }}
                      />
                    ) : null}
                  </TableCell>
                  <TableCell>
                    {summary && hasEffort ? (
                      <FormattedMessage
                        {...messages.editingValue}
                        values={{
                          candidate: percent((summary.candidate.editEffort ?? 0) / 100),
                          baseline: percent((summary.baseline.editEffort ?? 0) / 100),
                        }}
                      />
                    ) : null}
                  </TableCell>
                  <TableCell>{intl.formatNumber(testSet.stringCount)}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Section>
    </PageShell>
  );
}
