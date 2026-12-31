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
import { ScalesIcon } from "@phosphor-icons/react";
import { useState, type ReactElement, type ReactNode } from "react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { CopyButton } from "@/components/ui/copy-button";
import { Estimate } from "@/components/ui/estimate";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { LanguageRoute } from "@/components/ui/language";
import { Rows } from "@/components/ui/layout/rows";
import { LoadError } from "@/components/ui/load-error";
import { Meter } from "@/components/ui/meter";
import { OperationProgress } from "@/components/ui/operation-progress";
import { PageHeader } from "@/components/ui/page-header";
import { PageShell } from "@/components/ui/page-shell";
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

import {
  isEvalWorking,
  isMissingStrings,
  isTranslationEngine,
  isWinningModel,
  isWinningPrompt,
  type EvalJudgeCheck,
  type EvalProblem,
  type EvalSummary,
  type NamedEvalRun,
} from "./eval";
import { EvalBadge } from "./eval-badges";
import { evalListMessages } from "./eval-list.messages";
import { evalReportMessages as messages } from "./eval-report.messages";
import { evalProblemMessages } from "./eval-problems.messages";
import { UseWinningModel, type WinningModel } from "./use-winning-model";
import { UseWinningPrompt, type WinningPrompt } from "./use-winning-prompt";

/** Two digits that count, because a model may cost less than a cent. */
const COST_FORMAT = { style: "currency", currency: "USD", maximumSignificantDigits: 2 } as const;

const FAILURE_MESSAGES: Partial<Record<string, (typeof messages)[keyof typeof messages]>> = {
  queue_unavailable: messages.queue_unavailable,
  prepare_failed: messages.prepare_failed,
  prepare_timed_out: messages.prepare_timed_out,
  stalled: messages.stalled,
  call_limit_reached: messages.call_limit_reached,
  engine_unavailable: messages.engine_unavailable,
  model_language_unsupported: messages.model_language_unsupported,
};

/** One eval: which version did better, what that rests on, and how far it is. */
export function EvalReport({
  loaded,
  error,
  onRetry,
  onCancel,
  formatModel,
  reviewLink,
  reviewUrl,
  winner,
  winningPrompt,
  languagesLink,
  children,
}: {
  /** Undefined while it loads. */
  loaded: (NamedEvalRun & { judgeCheck: EvalJudgeCheck }) | undefined;
  /** It didn't load. */
  error: boolean;
  onRetry: () => void;
  onCancel: () => Promise<void>;
  /** Turns `openai/gpt-6-luna` into a name. */
  formatModel: (model: string) => string;
  reviewLink: ReactElement;
  /** The whole address of the same page, to send to people who can approve the translations. */
  reviewUrl: string;
  /** Lets people use the new model. Left out while that isn't known, or when it isn't possible. */
  winner?: WinningModel;
  /** Lets people use the new prompt. Left out like `winner`. */
  winningPrompt?: WinningPrompt;
  /** Leads to the languages that were compared together. Left out for an eval of one language. */
  languagesLink?: ReactElement;
  /** The `EvalStrings`, once there are some. */
  children?: ReactNode;
}) {
  const intl = useIntl();
  if (!loaded) {
    return (
      <PageShell data-testid="page-eval">
        {error ? (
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

  const { run, baseline, candidate, testSet, judgeCheck } = loaded;
  return (
    <PageShell data-testid="page-eval" spacing="3u">
      <PageHeader
        titleVisibility="visible"
        title={intl.formatMessage(evalListMessages.versus, {
          candidate: candidate.name,
          baseline: baseline.name,
        })}
        actions={
          languagesLink ? (
            <Button variant="outline" render={languagesLink}>
              <FormattedMessage {...messages.allLanguages} />
            </Button>
          ) : undefined
        }
        // The result has a heading of its own.
        badge={run.status === "done" ? undefined : <EvalBadge run={run} />}
        meta={
          <>
            <Text tagName="span" size="small" tone="subtle" breakBehavior="anywhere">
              {testSet.projectName}
            </Text>
            <Text tagName="span" size="small" tone="subtle">
              <LanguageRoute
                source={testSet.sourceLocale}
                targets={[testSet.targetLocale]}
                show="name"
              />
            </Text>
            <Text tagName="span" size="small" tone="subtle">
              <FormattedMessage
                {...evalListMessages.stringCount}
                values={{ count: testSet.stringCount }}
              />
            </Text>
          </>
        }
      />
      {isEvalWorking(run) ? <EvalProgress evalRun={loaded} onCancel={onCancel} /> : null}
      {run.status === "failed" || run.status === "cancelled" ? (
        <Alert intent={run.status === "failed" ? "destructive" : "neutral"} announce="static">
          <AlertTitle>
            <FormattedMessage {...messages[run.status]} />
          </AlertTitle>
          <AlertDescription>
            {run.failureCode && FAILURE_MESSAGES[run.failureCode] ? (
              <>
                <FormattedMessage {...FAILURE_MESSAGES[run.failureCode]!} />{" "}
              </>
            ) : null}
            <FormattedMessage {...messages.startAgain} />
          </AlertDescription>
        </Alert>
      ) : null}
      {run.status === "done" && run.summary ? (
        <>
          <Section
            title={
              <FormattedMessage
                {...messages[run.summary.outcome]}
                values={{ name: candidate.name }}
              />
            }
            description={<OutcomeReason summary={run.summary} />}
            actions={
              <>
                <CopyButton value={reviewUrl} size="default">
                  <FormattedMessage {...messages.copyReviewLink} />
                </CopyButton>
                <Button
                  variant={
                    judgeCheck.status === "unchecked" && judgeCheck.possible !== false
                      ? "default"
                      : "outline"
                  }
                  render={reviewLink}
                >
                  <FormattedMessage {...messages.review} />
                </Button>
              </>
            }
          >
            <JudgeCheck check={judgeCheck} judge={formatModel(run.judgeModel)} />
            {winner && isWinningModel(loaded) ? (
              <UseWinningModel
                model={formatModel(candidate.model)}
                locale={testSet.targetLocale}
                emphasis={judgeCheck.status === "trusted"}
                winner={winner}
              />
            ) : null}
            {winningPrompt && isWinningPrompt(loaded) ? (
              <UseWinningPrompt emphasis={judgeCheck.status === "trusted"} winner={winningPrompt} />
            ) : null}
          </Section>
          <VersionTable evalRun={loaded} summary={run.summary} formatModel={formatModel} />
        </>
      ) : null}
      {children}
    </PageShell>
  );
}

function EvalProgress({
  evalRun: { run },
  onCancel,
}: {
  evalRun: NamedEvalRun;
  onCancel: () => Promise<void>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const [cancelling, setCancelling] = useState(false);

  async function cancel() {
    failure.clear();
    setCancelling(true);
    try {
      await onCancel();
    } catch (error) {
      failure.show(intl.formatMessage(messages.cancelFailed), error);
    } finally {
      setCancelling(false);
    }
  }

  const preparing = run.status === "preparing";
  return (
    <Card>
      <CardContent spacing="1.5u">
        <OperationProgress
          key={run.waiting ? "waiting" : run.status}
          label={
            <FormattedMessage
              {...messages[run.waiting ? "waiting" : preparing ? "preparing" : "progress"]}
            />
          }
          completed={preparing ? undefined : run.chunksSettled}
          total={preparing ? undefined : run.chunksTotal}
          slowHint={<FormattedMessage {...messages.progressHint} />}
          onStop={() => void cancel()}
          isStopping={cancelling}
        />
        {failure.notice}
      </CardContent>
    </Card>
  );
}

const percent = (intl: IntlShape, share: number) =>
  intl.formatNumber(share, { style: "percent", maximumFractionDigits: 0 });

function OutcomeReason({ summary }: { summary: EvalSummary }) {
  const intl = useIntl();
  const { outcome, winRate, passMark, baseline, candidate } = summary;
  if (outcome === "too_few" && isMissingStrings(summary)) {
    return (
      <FormattedMessage
        {...messages.notComparedWhy}
        values={{ compared: summary.compared, strings: summary.strings }}
      />
    );
  }
  if (outcome === "too_few") {
    return (
      <FormattedMessage
        {...messages.tooFewWhy}
        values={{ decided: baseline.wins + candidate.wins }}
      />
    );
  }
  if (outcome === "no_clear_difference" && winRate >= passMark) {
    return <FormattedMessage {...messages.brokenMore} />;
  }
  return (
    <FormattedMessage
      {...messages.winRate}
      values={{ rate: percent(intl, winRate), passMark: percent(intl, passMark) }}
    />
  );
}

/** The result counts only as far as the AI judge picks as people do. */
function JudgeCheck({ check, judge }: { check: EvalJudgeCheck; judge: string }) {
  const intl = useIntl();
  const { status, choices, choicesNeeded } = check;
  const canCheck = status === "unchecked" && check.possible !== false;
  const agreement = percent(intl, check.agreement);
  const progress = intl.formatMessage(messages.judgeProgress, { choices, needed: choicesNeeded });
  return (
    <Alert
      intent={status === "trusted" ? "success" : status === "unchecked" ? "warning" : "destructive"}
      announce="static"
    >
      <ScalesIcon />
      <AlertDescription>
        <Rows spacing="1.5u">
          <Text size="small">
            {canCheck ? (
              <FormattedMessage
                {...messages.judgeUnchecked}
                values={{ left: Math.max(1, choicesNeeded - choices) }}
              />
            ) : status === "unchecked" ? (
              <FormattedMessage {...messages.judgeCannotBeChecked} />
            ) : (
              <FormattedMessage
                {...(status === "trusted" ? messages.judgeTrusted : messages.judgeNotTrusted)}
                values={{ agreement, choices }}
              />
            )}{" "}
            {check.people ? (
              <>
                <FormattedMessage {...messages.people} values={{ people: check.people }} />{" "}
              </>
            ) : null}
            <FormattedMessage {...messages.judgeModel} values={{ model: judge }} />
          </Text>
          {canCheck ? (
            <Rows spacing="0.5u">
              <Meter
                label={intl.formatMessage(messages.judgeTitle)}
                valueLabel={progress}
                value={choices}
                max={choicesNeeded}
                tone="warning"
              />
              <Text size="xsmall" tone="subtle" numeric="tabular">
                {progress}
              </Text>
            </Rows>
          ) : null}
        </Rows>
      </AlertDescription>
    </Alert>
  );
}

/** Why a version lost, the most frequent reason first. */
function Problems({ counts }: { counts: Partial<Record<EvalProblem, number>> }) {
  const problems = (Object.keys(evalProblemMessages) as EvalProblem[])
    .map((problem) => ({ problem, count: counts[problem] ?? 0 }))
    .filter(({ count }) => count > 0)
    .sort((a, b) => b.count - a.count);
  if (problems.length === 0) return <FormattedMessage {...messages.none} />;
  return (
    <Rows spacing="0">
      {problems.map(({ problem, count }) => (
        <Text size="small" key={problem}>
          <FormattedMessage
            {...messages.problemCount}
            values={{ kind: <FormattedMessage {...evalProblemMessages[problem]} />, count }}
          />
        </Text>
      ))}
    </Rows>
  );
}

function VersionTable({
  evalRun: { baseline, candidate, costs },
  summary,
  formatModel,
}: {
  evalRun: NamedEvalRun;
  summary: EvalSummary;
  formatModel: (model: string) => string;
}) {
  const intl = useIntl();
  const roles = [
    { role: "baseline", version: baseline, result: summary.baseline },
    { role: "candidate", version: candidate, result: summary.candidate },
  ] as const;
  type Role = (typeof roles)[number];

  const { references } = summary;
  type MeasureRow = {
    key: keyof typeof messages;
    note?: ReactNode;
    value: (role: Role) => ReactNode;
  };
  const measured = (value: ReactNode) =>
    references === 0 ? <FormattedMessage {...messages.notMeasured} /> : value;
  /** Older evals have it in place of the editing effort. */
  const closeness: MeasureRow = {
    key: "similarity",
    note:
      references === undefined ? undefined : (
        <FormattedMessage {...messages.similarityNote} values={{ count: references }} />
      ),
    value: ({ result }) => measured(percent(intl, result.similarity / 100)),
  };
  const editing: MeasureRow[] = [
    {
      key: "editEffort",
      note: <FormattedMessage {...messages.editEffortNote} values={{ count: references ?? 0 }} />,
      value: ({ result }) => measured(percent(intl, (result.editEffort ?? 0) / 100)),
    },
    {
      key: "unedited",
      value: ({ result }) =>
        measured(
          <FormattedMessage
            {...messages.uneditedOf}
            values={{ unedited: result.unedited ?? 0, count: references ?? 0 }}
          />,
        ),
    },
  ];
  const rows: MeasureRow[] = [
    { key: "wins", value: ({ result }) => intl.formatNumber(result.wins) },
    { key: "broken", value: ({ result }) => intl.formatNumber(result.broken) },
    ...(summary.baseline.editEffort === undefined ? [closeness] : editing),
    ...(costs
      ? [
          {
            key: "cost" as const,
            note: <FormattedMessage {...messages.costNote} />,
            value: ({ role }: Role) => {
              const cost = costs[role];
              return cost === null ? (
                <FormattedMessage {...messages.costUnknown} />
              ) : (
                <Estimate value={cost} precision="exact" format={COST_FORMAT} />
              );
            },
          },
        ]
      : []),
    // Older evals didn't ask the judge why.
    ...(summary.baseline.problems && summary.candidate.problems
      ? [
          {
            key: "problems" as const,
            note: <FormattedMessage {...messages.problemsNote} />,
            value: ({ result }: Role) => <Problems counts={result.problems ?? {}} />,
          },
        ]
      : []),
    { key: "model", value: ({ version }) => formatModel(version.model) },
    { key: "examples", value: ({ version }) => intl.formatNumber(version.exampleCount) },
    {
      key: "prompt",
      value: ({ version }) => (
        <FormattedMessage
          {...(isTranslationEngine(version.model)
            ? messages.noPrompt
            : version.basePrompt === null
              ? messages.standardPrompt
              : messages.ownPrompt)}
        />
      ),
    },
    {
      key: "instructions",
      value: ({ version }) => version.instructions || <FormattedMessage {...messages.none} />,
    },
    {
      key: "tokens",
      value: ({ result }) =>
        intl.formatNumber(result.usage.inputTokens + result.usage.outputTokens),
    },
    {
      key: "time",
      value: ({ result }) =>
        intl.formatMessage(messages.seconds, {
          seconds:
            Math.round(result.usage.milliseconds / Math.max(1, result.usage.calls) / 100) / 10,
        }),
    },
  ];

  return (
    <Section
      title={<FormattedMessage {...messages.versions} />}
      description={
        <FormattedMessage
          {...messages.comparedNote}
          values={{ compared: summary.compared, strings: summary.strings, ties: summary.ties }}
        />
      }
    >
      <Table
        stickyFirstColumn
        aria-label={intl.formatMessage(messages.versions)}
        layout="fixed"
        frame="outline"
      >
        <TableHeader>
          <TableRow>
            <TableHead width="third" hideLabel>
              <FormattedMessage {...messages.measure} />
            </TableHead>
            {roles.map(({ role, version }) => (
              <TableHead key={role}>
                <FormattedMessage {...messages[role]} values={{ name: version.name }} />
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map(({ key, note, value }) => (
            <TableRow key={key} alignY="top">
              <TableRowHeader weight="regular" tone="subtle" overflow="wrap">
                <FormattedMessage {...messages[key]} />
                {note ? (
                  <Text size="xsmall" tone="subtle">
                    {note}
                  </Text>
                ) : null}
              </TableRowHeader>
              {roles.map((role) => (
                <TableCell key={role.role} overflow="anywhere">
                  {value(role)}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Section>
  );
}
