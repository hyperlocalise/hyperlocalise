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
import { useMemo, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useDoneMark, type DoneMarkState } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title, TypographyP } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { useRemovedRow, type RemovedRowState } from "@/hooks/use-removed-row";
import type { RenderExperimentLink } from "@/packages/hyperlab/running-experiments/experiment-issues";
import { experimentState } from "@/packages/hyperlab/running-experiments/experiment-state";
import { HyperlabStatusBadge } from "@/packages/hyperlab/running-experiments/status-badge";
import {
  HyperlabTable,
  HyperlabTableCell,
  HyperlabTableRow,
} from "@/packages/hyperlab/showing-pages/table";
import { rolloutToPercent } from "@/packages/hyperlab/splitting-traffic/rollout";
import { ExperimentProjects } from "@/packages/hyperlab/tracking-usage/experiment-list";
import type {
  HyperlabUsage,
  HyperlabUsageExperiment,
  HyperlabUsageVariant,
  RenderUsageLink,
} from "@/packages/hyperlab/tracking-usage/usage";

import type { RenderAssignmentDialog } from "../assignment-dialog";
import type { HyperlabFlag } from "../flag";
import {
  groupByExperiment,
  targetKey,
  targetsOf,
  type AssignmentTarget,
} from "./assignment-targets";
import { RemoveAssignmentDialog } from "./remove-assignment-dialog";
import { flagAssignmentsMessages as messages } from "./flag-assignments.messages";

/** The variants that turn a flag on, by experiment, with the dialogs that change them. */
export function HyperlabFlagAssignments({
  flag,
  usage,
  canWrite,
  onRemove,
  onReload,
  renderAssignmentDialog,
  renderIssueLink,
  renderExperimentLink,
}: {
  flag: HyperlabFlag;
  usage: HyperlabUsage;
  canWrite: boolean;
  onRemove: (assignmentId: string) => Promise<unknown>;
  /** Loads the assignments again after a change to this experiment. */
  onReload: (experimentId: string) => Promise<unknown>;
  renderAssignmentDialog: RenderAssignmentDialog;
  /** Links to an experiment in a sentence about a problem. */
  renderIssueLink: RenderExperimentLink;
  renderExperimentLink: RenderUsageLink;
}) {
  const intl = useIntl();
  const done = useDoneMark();
  const targets = useMemo(() => targetsOf(usage), [usage]);
  const removed = useRemovedRow(targets, targetKey);
  const experiments = groupByExperiment(removed.rows);
  const [editing, setEditing] = useState<AssignmentTarget | "new" | null>(null);
  const [removing, setRemoving] = useState<AssignmentTarget | null>(null);
  const running = usage.experiments.filter(
    (experiment) => experimentState(experiment) === "running",
  ).length;

  return (
    <Rows spacing="2u">
      <Row spacing="1u" alignX="spaceBetween" alignY="center" wrap="wrap" constrainChildren={false}>
        <Title tagName="h2" typographyRole="section-title">
          <FormattedMessage {...messages.assignmentsTitle} />
        </Title>
        {canWrite ? (
          <Button type="button" size="sm" variant="outline" onClick={() => setEditing("new")}>
            <PlusIcon data-icon="inline-start" />
            <FormattedMessage {...messages.addAssignment} />
          </Button>
        ) : null}
      </Row>
      {running > 1 ? (
        <Alert intent="warning" announce="static">
          <AlertDescription>
            <FormattedMessage {...messages.overlap} values={{ count: running }} />
          </AlertDescription>
        </Alert>
      ) : null}
      {experiments.length === 0 ? (
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.assignmentsEmpty} />
        </TypographyP>
      ) : (
        <>
          {experiments.map((experiment) => (
            <ExperimentAssignments
              key={experiment.id}
              renderExperimentLink={renderExperimentLink}
              experiment={experiment}
              canWrite={canWrite}
              done={done}
              removed={removed}
              onEdit={(variant) => setEditing({ experiment, variant })}
              onRemove={(variant) => setRemoving({ experiment, variant })}
            />
          ))}
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.assignmentsNote} />
          </TypographyP>
        </>
      )}
      {editing
        ? renderAssignmentDialog({
            target: editing === "new" ? null : editing,
            onClose: () => setEditing(null),
            onSaved: (variantId) =>
              done.show(
                intl.formatMessage(
                  editing === "new" ? doneMarkMessages.added : doneMarkMessages.saved,
                ),
                variantId,
              ),
          })
        : null}
      {removing ? (
        <RemoveAssignmentDialog
          flag={flag}
          target={removing}
          onRemove={onRemove}
          onReload={onReload}
          renderIssueLink={renderIssueLink}
          onClose={() => setRemoving(null)}
          onRemoved={() => removed.remove(removing, intl.formatMessage(doneMarkMessages.removed))}
        />
      ) : null}
    </Rows>
  );
}

function ExperimentAssignments({
  renderExperimentLink,
  experiment,
  canWrite,
  done,
  removed,
  onEdit,
  onRemove,
}: {
  renderExperimentLink: RenderUsageLink;
  experiment: HyperlabUsageExperiment;
  canWrite: boolean;
  /** What was just added or saved, by variant id. */
  done: DoneMarkState;
  removed: RemovedRowState<AssignmentTarget>;
  onEdit: (variant: HyperlabUsageVariant) => void;
  onRemove: (variant: HyperlabUsageVariant) => void;
}) {
  const intl = useIntl();
  return (
    <Rows tagName="section" spacing="1u">
      <Row
        spacing="1u"
        spacingY="0.5u"
        alignY="center"
        wrap="wrap"
        constrainChildren={false}
        textSize="small"
      >
        {renderExperimentLink(experiment)}
        <HyperlabStatusBadge experiment={experiment} />
        <Text tagName="span" size="xsmall" tone="subtlest">
          <ExperimentProjects experiment={experiment} />
          {" · "}
          {experiment.audienceName ?? <FormattedMessage {...messages.everyoneAudience} />}
        </Text>
      </Row>
      <HyperlabTable
        headers={[
          <FormattedMessage key="variant" {...messages.pickVariant} />,
          <FormattedMessage key="traffic" {...messages.columnTraffic} />,
          <FormattedMessage key="flag" {...messages.columnFlagValue} />,
          <FormattedMessage key="distribution" {...messages.columnDistribution} />,
          <FormattedMessage key="branch" {...messages.columnBranch} />,
          <FormattedMessage key="release" {...messages.columnRelease} />,
          ...(canWrite
            ? [
                <span key="actions" className="relative">
                  <VisuallyHidden>
                    <FormattedMessage {...messages.columnActions} />
                  </VisuallyHidden>
                </span>,
              ]
            : []),
        ]}
      >
        {experiment.variants.map((variant) => {
          const removedMark = removed.markAt(targetKey({ experiment, variant }));
          const names = { variant: variant.key, experiment: experiment.name };
          return (
            <HyperlabTableRow
              key={variant.assignmentId ?? variant.id}
              flash={done.labelAt(variant.id) !== null}
            >
              <HyperlabTableCell>
                <span className="flex flex-wrap items-center gap-2 wrap-anywhere">
                  {variant.key}
                  {variant.isControl ? (
                    <Badge variant="outline">
                      <FormattedMessage {...messages.control} />
                    </Badge>
                  ) : null}
                  {removedMark ?? done.markAt(variant.id)}
                </span>
              </HyperlabTableCell>
              <HyperlabTableCell>
                {intl.formatNumber(rolloutToPercent(variant.rolloutPercentage) / 100, {
                  style: "percent",
                  maximumFractionDigits: 2,
                })}
              </HyperlabTableCell>
              <HyperlabTableCell>
                <FormattedMessage {...(variant.enabled ? messages.flagOn : messages.flagOff)} />
                {variant.payload === null || variant.payload === undefined ? null : (
                  <code className="block max-w-48 truncate font-mono text-xs text-subtle-foreground">
                    {JSON.stringify(variant.payload)}
                  </code>
                )}
              </HyperlabTableCell>
              {variant.distribution ? (
                <>
                  <HyperlabTableCell>{variant.distribution.name}</HyperlabTableCell>
                  <HyperlabTableCell>{variant.distribution.branchName}</HyperlabTableCell>
                  <HyperlabTableCell>
                    {variant.distribution.releaseSequence === null ? (
                      <FormattedMessage {...messages.unreleased} />
                    ) : (
                      intl.formatNumber(variant.distribution.releaseSequence)
                    )}
                  </HyperlabTableCell>
                </>
              ) : (
                <>
                  <HyperlabTableCell>
                    <Text tagName="span" tone="subtlest" size="inherit">
                      <FormattedMessage
                        {...(variant.distributionHidden
                          ? messages.hiddenDistribution
                          : messages.noDistribution)}
                      />
                    </Text>
                  </HyperlabTableCell>
                  <HyperlabTableCell>{null}</HyperlabTableCell>
                  <HyperlabTableCell>{null}</HyperlabTableCell>
                </>
              )}
              {canWrite ? (
                <HyperlabTableCell>
                  {removedMark ? null : (
                    <Row tagName="span" spacing="0.5u" alignX="end" width="auto">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label={intl.formatMessage(messages.editLabel, names)}
                        onClick={() => onEdit(variant)}
                      >
                        <FormattedMessage {...messages.edit} />
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label={intl.formatMessage(messages.removeLabel, names)}
                        onClick={() => onRemove(variant)}
                      >
                        <FormattedMessage {...messages.remove} />
                      </Button>
                    </Row>
                  )}
                </HyperlabTableCell>
              ) : null}
            </HyperlabTableRow>
          );
        })}
      </HyperlabTable>
    </Rows>
  );
}
