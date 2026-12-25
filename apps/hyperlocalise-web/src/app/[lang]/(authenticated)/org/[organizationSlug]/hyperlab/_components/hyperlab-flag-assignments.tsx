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
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { useMemo, useState, type ReactNode } from "react";
import { PlusIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { useDoneMark, type DoneMarkState } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useRemovedRow, type RemovedRowState } from "@/hooks/use-removed-row";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Text, Title, TypographyP } from "@/components/ui/typography";

import { hyperlabMessages } from "./hyperlab.messages";
import {
  hyperlabQueryKeys,
  readHyperlabJson,
  useHyperlabClient,
  type HyperlabFlag,
  type HyperlabUsage,
  type HyperlabUsageExperiment,
  type HyperlabUsageVariant,
  type HyperlabVariant,
} from "./hyperlab-api";
import { experimentState } from "@/packages/hyperlab/running-experiments/experiment-state";
import { HyperlabIssues, issuesFromError } from "./hyperlab-issues";
import {
  formatJsonValue,
  parseOptionalJsonText,
} from "@/packages/hyperlab/editing-flags/flag-json";
import { JsonProblemText } from "@/packages/hyperlab/editing-flags/json-editor";
import { hyperlabLibraryMessages as messages } from "./hyperlab-library.messages";
import { useHyperlabExperimentsQuery } from "./hyperlab-queries";
import { rolloutToPercent } from "@/packages/hyperlab/splitting-traffic/rollout";
import { HyperlabStatusBadge } from "@/packages/hyperlab/running-experiments/status-badge";
import { HyperlabTable, HyperlabTableCell, HyperlabTableRow } from "./hyperlab-ui";
import { ExperimentLink, ExperimentProjects, SaveErrorAlert } from "./hyperlab-usage-ui";

type AssignmentTarget = { experiment: HyperlabUsageExperiment; variant: HyperlabUsageVariant };

const targetKey = ({ variant }: AssignmentTarget) => variant.assignmentId ?? variant.id;

function targetsOf(usage: HyperlabUsage): AssignmentTarget[] {
  return usage.experiments.flatMap((experiment) =>
    experiment.variants.map((variant) => ({ experiment, variant })),
  );
}

/** The other way round, so that a removed variant stays in its experiment for a moment. */
function groupByExperiment(targets: AssignmentTarget[]) {
  const groups = new Map<string, HyperlabUsageExperiment>();
  for (const { experiment, variant } of targets) {
    const variants = groups.get(experiment.id)?.variants ?? [];
    groups.set(experiment.id, { ...experiment, variants: [...variants, variant] });
  }
  return [...groups.values()];
}

/** The variants that turn a flag on, by experiment, with the dialogs that change them. */
export function HyperlabFlagAssignments({
  organizationSlug,
  flag,
  usage,
  canWrite,
}: {
  organizationSlug: string;
  flag: HyperlabFlag;
  usage: HyperlabUsage;
  canWrite: boolean;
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
              organizationSlug={organizationSlug}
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
      {editing ? (
        <AssignmentDialog
          organizationSlug={organizationSlug}
          flag={flag}
          target={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(variantId) =>
            done.show(
              intl.formatMessage(
                editing === "new" ? doneMarkMessages.added : doneMarkMessages.saved,
              ),
              variantId,
            )
          }
        />
      ) : null}
      {removing ? (
        <RemoveAssignmentDialog
          organizationSlug={organizationSlug}
          flag={flag}
          target={removing}
          onClose={() => setRemoving(null)}
          onRemoved={() => removed.remove(removing, intl.formatMessage(doneMarkMessages.removed))}
        />
      ) : null}
    </Rows>
  );
}

function ExperimentAssignments({
  organizationSlug,
  experiment,
  canWrite,
  done,
  removed,
  onEdit,
  onRemove,
}: {
  organizationSlug: string;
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
        <ExperimentLink organizationSlug={organizationSlug} experiment={experiment} />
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
                <span className="flex flex-wrap items-center gap-2 break-all">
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

function useRefreshAssignments(organizationSlug: string, flagId: string) {
  const queryClient = useQueryClient();
  return (experimentId: string) =>
    Promise.all(
      [
        hyperlabQueryKeys.flag(organizationSlug, flagId),
        hyperlabQueryKeys.flags(organizationSlug),
        hyperlabQueryKeys.assignments(organizationSlug),
        hyperlabQueryKeys.experiments(organizationSlug),
        hyperlabQueryKeys.experiment(organizationSlug, experimentId),
      ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
    );
}

/** A refused change to a running experiment lists its problems; anything else gives one reason. */
function AssignmentError({ organizationSlug, error }: { organizationSlug: string; error: Error }) {
  const issues = issuesFromError(error);
  return issues.length > 0 ? (
    <Box role="alert">
      <HyperlabIssues
        organizationSlug={organizationSlug}
        issues={issues}
        title={<FormattedMessage {...messages.saveFailedTitle} />}
      />
    </Box>
  ) : (
    <SaveErrorAlert error={error} />
  );
}

function AssignmentDialog({
  organizationSlug,
  flag,
  target,
  onClose,
  onSaved,
}: {
  organizationSlug: string;
  flag: HyperlabFlag;
  /** Null adds the flag to a variant. */
  target: AssignmentTarget | null;
  onClose: () => void;
  /** Runs once the list has the new value. */
  onSaved: (variantId: string) => void;
}) {
  const intl = useIntl();
  const client = useHyperlabClient();
  const refresh = useRefreshAssignments(organizationSlug, flag.id);
  const savedText = formatJsonValue(target?.variant.payload);
  const savedEnabled = target?.variant.enabled ?? true;
  const [experimentId, setExperimentId] = useState<string | null>(target?.experiment.id ?? null);
  const [variantId, setVariantId] = useState<string | null>(target?.variant.id ?? null);
  const [enabled, setEnabled] = useState(savedEnabled);
  const [text, setText] = useState(savedText);
  const value = parseOptionalJsonText(text);
  const isDirty =
    enabled !== savedEnabled || text !== savedText || (target === null && experimentId !== null);

  const experimentsQuery = useHyperlabExperimentsQuery(organizationSlug);
  const experiments = (experimentsQuery.data ?? []).filter((item) => item.status !== "archived");
  const experiment =
    target?.experiment ?? experiments.find((item) => item.id === experimentId) ?? null;
  const isRunning = experiment !== null && experimentState(experiment) === "running";

  const mutation = useMutation({
    mutationFn: async () => {
      if (!value.ok || !variantId || !experimentId) {
        return;
      }
      const json = { enabled, payload: value.value };
      const response = target?.variant.assignmentId
        ? await client.assignments[":assignmentId"].$put({
            param: { organizationSlug, assignmentId: target.variant.assignmentId },
            json,
          })
        : await client.assignments.$post({
            param: { organizationSlug },
            json: { flagId: flag.id, variantId, ...json },
          });
      await readHyperlabJson(response, intl.formatMessage(messages.saveFailed));
      await refresh(experimentId);
    },
    onSuccess: () => {
      onClose();
      if (variantId) onSaved(variantId);
    },
  });

  return (
    <Dialog
      open
      onOpenChange={(open, details) => {
        const isAccidental = details.reason === "outside-press" || details.reason === "escape-key";
        if (!open && !mutation.isPending && !(isDirty && isAccidental)) {
          onClose();
        }
      }}
    >
      <DialogContent>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            mutation.mutate();
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {target ? (
                <FormattedMessage
                  {...messages.editAssignmentTitle}
                  values={{ variant: target.variant.key }}
                />
              ) : (
                <FormattedMessage {...messages.addAssignmentTitle} values={{ flag: flag.key }} />
              )}
            </DialogTitle>
            <DialogDescription>
              {experiment ? (
                <FormattedMessage
                  {...(isRunning ? messages.assignmentImpactRunning : messages.assignmentImpact)}
                  values={{ experiment: experiment.name }}
                />
              ) : (
                <FormattedMessage {...messages.createFlagIntro} />
              )}
            </DialogDescription>
          </DialogHeader>
          <FieldGroup>
            {target ? null : (
              <>
                <PickField
                  label={<FormattedMessage {...messages.pickExperiment} />}
                  placeholder={intl.formatMessage(messages.pickExperimentPlaceholder)}
                  value={experimentId}
                  items={experiments.map((item) => ({ value: item.id, label: item.name }))}
                  onChange={(next) => {
                    setExperimentId(next);
                    setVariantId(null);
                  }}
                />
                {experimentId ? (
                  <VariantField
                    organizationSlug={organizationSlug}
                    experimentId={experimentId}
                    flagId={flag.id}
                    value={variantId}
                    onChange={setVariantId}
                  />
                ) : null}
              </>
            )}
            <Field orientation="horizontal">
              <Switch
                id="hyperlab-assignment-enabled"
                checked={enabled}
                onCheckedChange={setEnabled}
              />
              <FieldLabel htmlFor="hyperlab-assignment-enabled">
                <FormattedMessage {...messages.assignmentEnabled} />
              </FieldLabel>
            </Field>
            <Field>
              <FieldLabel htmlFor="hyperlab-assignment-value">
                <FormattedMessage {...messages.assignmentValue} />
              </FieldLabel>
              <Textarea
                id="hyperlab-assignment-value"
                font="mono"
                rows={5}
                spellCheck={false}
                value={text}
                aria-invalid={!value.ok}
                onChange={(event) => setText(event.target.value)}
              />
              {value.ok ? (
                <FieldDescription>
                  <FormattedMessage {...messages.assignmentValueHint} />
                </FieldDescription>
              ) : (
                <FieldError>
                  <JsonProblemText problem={value.problem} />
                </FieldError>
              )}
            </Field>
          </FieldGroup>
          {mutation.error ? (
            <AssignmentError organizationSlug={organizationSlug} error={mutation.error} />
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={mutation.isPending} onClick={onClose}>
              <FormattedMessage {...messages.cancel} />
            </Button>
            <Button
              type="submit"
              pending={mutation.isPending}
              pendingLabel={<FormattedMessage {...messages.saving} />}
              disabled={!value.ok || !variantId || !isDirty}
            >
              <FormattedMessage {...(target ? messages.saveChanges : messages.add)} />
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function VariantField({
  organizationSlug,
  experimentId,
  flagId,
  value,
  onChange,
}: {
  organizationSlug: string;
  experimentId: string;
  flagId: string;
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  const intl = useIntl();
  const client = useHyperlabClient();
  // Both lists are read when an experiment is picked, so a variant that already has the flag is
  // not offered. The server refuses a second assignment too.
  const variantsQuery = useQuery({
    queryKey: ["hyperlab-assignable-variants", organizationSlug, experimentId, flagId],
    staleTime: 0,
    queryFn: async () => {
      const param = { organizationSlug, experimentId };
      const loadError = intl.formatMessage(hyperlabMessages.loadError);
      const [detail, all] = await Promise.all([
        client.experiments[":experimentId"]
          .$get({ param })
          .then((response) =>
            readHyperlabJson<{ variants: HyperlabVariant[] }>(response, loadError),
          ),
        client.assignments
          .$get({ param: { organizationSlug } })
          .then((response) =>
            readHyperlabJson<{ assignments: { flagId: string; variantId: string }[] }>(
              response,
              loadError,
            ),
          ),
      ]);
      const taken = new Set(
        all.assignments.filter((item) => item.flagId === flagId).map((item) => item.variantId),
      );
      return detail.variants.filter((variant) => !taken.has(variant.id));
    },
  });

  if (variantsQuery.isPending) {
    return <Spinner />;
  }
  if (variantsQuery.isError) {
    return <FieldError>{variantsQuery.error.message}</FieldError>;
  }
  if (variantsQuery.data.length === 0) {
    return (
      <TypographyP size="small" tone="subtle">
        <FormattedMessage {...messages.noFreeVariant} />
      </TypographyP>
    );
  }
  return (
    <PickField
      label={<FormattedMessage {...messages.pickVariant} />}
      placeholder={intl.formatMessage(messages.pickVariantPlaceholder)}
      value={value}
      items={variantsQuery.data.map((variant) => ({ value: variant.id, label: variant.key }))}
      onChange={onChange}
    />
  );
}

function PickField({
  label,
  placeholder,
  value,
  items,
  onChange,
}: {
  label: ReactNode;
  placeholder: string;
  value: string | null;
  items: { value: string; label: string }[];
  onChange: (value: string | null) => void;
}) {
  return (
    <Field>
      <FieldLabel>{label}</FieldLabel>
      <Select value={value} items={items} onValueChange={onChange}>
        <SelectTrigger width="full">
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value} label={item.label}>
                {item.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  );
}

function RemoveAssignmentDialog({
  organizationSlug,
  flag,
  target: { experiment, variant },
  onClose,
  onRemoved,
}: {
  organizationSlug: string;
  flag: HyperlabFlag;
  target: AssignmentTarget;
  onClose: () => void;
  /** Runs before the list is fetched again, so that the row keeps its place. */
  onRemoved: () => void;
}) {
  const intl = useIntl();
  const client = useHyperlabClient();
  const refresh = useRefreshAssignments(organizationSlug, flag.id);
  const mutation = useMutation({
    mutationFn: async () => {
      const response = await client.assignments[":assignmentId"].$delete({
        param: { organizationSlug, assignmentId: variant.assignmentId ?? "" },
      });
      if (!response.ok) {
        await readHyperlabJson(response, intl.formatMessage(messages.saveFailed));
      }
    },
    onSuccess: async () => {
      onRemoved();
      onClose();
      await refresh(experiment.id);
    },
  });
  return (
    <DeleteDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={
        <FormattedMessage
          {...messages.removeTitle}
          values={{ flag: flag.key, variant: variant.key }}
        />
      }
      description={
        <FormattedMessage
          {...(experimentState(experiment) === "running"
            ? messages.assignmentImpactRunning
            : messages.assignmentImpact)}
          values={{ experiment: experiment.name }}
        />
      }
      warning={<FormattedMessage {...messages.removeWarning} />}
      confirmLabel={<FormattedMessage {...messages.removeConfirm} />}
      pending={mutation.isPending}
      failure={
        mutation.error ? (
          <AssignmentError organizationSlug={organizationSlug} error={mutation.error} />
        ) : null
      }
      onConfirm={() => mutation.mutate()}
    />
  );
}
