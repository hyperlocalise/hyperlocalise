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
import {
  ArrowsSplitIcon,
  FlaskIcon,
  PlusIcon,
  ToggleLeftIcon,
  ToggleRightIcon,
} from "@phosphor-icons/react";
import { useState, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { FormDialog } from "@/components/ui/form-dialog";
import { OptionRow, OptionSelect, OptionText } from "@/components/ui/option-row";
import { PropertyMenu } from "@/components/ui/property-menu";
import { useAction } from "@/hooks/use-action";
import type {
  HyperlabExperimentListItem,
  HyperlabVariant,
} from "@/packages/hyperlab/running-experiments/experiment";
import type { RenderExperimentLink } from "@/packages/hyperlab/running-experiments/experiment-issues";
import { experimentState } from "@/packages/hyperlab/running-experiments/experiment-state";
import { HyperlabStatusBadge } from "@/packages/hyperlab/running-experiments/status-badge";
import type { Loaded } from "@/packages/hyperlab/showing-pages/loaded";
import { rolloutToPercent } from "@/packages/hyperlab/splitting-traffic/rollout";

import { AssignmentError } from "./assigning-flags/assignment-error";
import type { AssignmentTarget } from "./assigning-flags/assignment-targets";
import type { HyperlabFlag } from "./flag";
import { formatJsonValue, parseOptionalJsonText } from "./flag-json";
import { JsonProblemText } from "./json-editor";
import { flagAssignmentsMessages } from "./assigning-flags/flag-assignments.messages";
import { removeAssignmentDialogMessages } from "./assigning-flags/remove-assignment-dialog.messages";
import { assignmentDialogMessages as messages } from "./assignment-dialog.messages";
import { flagPageMessages } from "./flag-page.messages";

/** The app puts `AssignmentDialog` here, so what it needs is only loaded while it is open. */
export type RenderAssignmentDialog = (props: {
  /** Null adds the flag to a variant. */
  target: AssignmentTarget | null;
  onClose: () => void;
  onSaved: (variantId: string) => void;
}) => ReactNode;

/** Adds a flag to a variant, or changes the value a variant gives it. */
export function AssignmentDialog({
  flag,
  target,
  experiments: loadedExperiments,
  experimentId,
  onExperimentChange,
  variants,
  onSave,
  onReload,
  renderIssueLink,
  onClose,
  onSaved,
}: {
  flag: Pick<HyperlabFlag, "key">;
  /** Null adds the flag to a variant. */
  target: AssignmentTarget | null;
  experiments: Loaded<readonly HyperlabExperimentListItem[]>;
  /** The experiment whose variants are offered. */
  experimentId: string | null;
  onExperimentChange: (experimentId: string) => void;
  /** The variants of that experiment that don't have the flag. */
  variants: Loaded<readonly HyperlabVariant[]>;
  onSave: (assignment: {
    variantId: string;
    enabled: boolean;
    payload: unknown;
  }) => Promise<unknown>;
  onReload: (experimentId: string) => Promise<unknown>;
  renderIssueLink: RenderExperimentLink;
  onClose: () => void;
  /** Runs once the list has the new value. */
  onSaved: (variantId: string) => void;
}) {
  const intl = useIntl();
  const savedText = formatJsonValue(target?.variant.payload);
  const savedEnabled = target?.variant.enabled ?? true;
  const [variantId, setVariantId] = useState<string | null>(target?.variant.id ?? null);
  const [enabled, setEnabled] = useState(savedEnabled);
  const [text, setText] = useState(savedText);
  const [attempted, setAttempted] = useState(false);
  const value = parseOptionalJsonText(text);
  const isDirty =
    enabled !== savedEnabled || text !== savedText || (target === null && experimentId !== null);

  const experiments = (loadedExperiments.data ?? []).filter((item) => item.status !== "archived");
  const experiment =
    target?.experiment ?? experiments.find((item) => item.id === experimentId) ?? null;
  const isRunning = experiment !== null && experimentState(experiment) === "running";
  const saving = useAction({
    run: async (assignment: Parameters<typeof onSave>[0]) => {
      await onSave(assignment);
      if (experimentId) await onReload(experimentId);
    },
    onDone: (_result, assignment) => {
      onClose();
      onSaved(assignment.variantId);
    },
  });

  return (
    <FormDialog
      open
      onOpenChange={(open, details) => {
        const isAccidental =
          details?.reason === "outside-press" || details?.reason === "escape-key";
        if (!open && !saving.isPending && !(isDirty && isAccidental)) {
          onClose();
        }
      }}
      title={
        target ? (
          <FormattedMessage
            {...messages.editAssignmentTitle}
            values={{ variant: target.variant.key }}
          />
        ) : (
          <FormattedMessage {...messages.addAssignmentTitle} values={{ flag: flag.key }} />
        )
      }
      description={<FormattedMessage {...flagAssignmentsMessages.assignmentsNote} />}
      warning={
        isRunning ? (
          <FormattedMessage
            {...removeAssignmentDialogMessages.assignmentImpactRunning}
            values={{ experiment: experiment.name }}
          />
        ) : null
      }
      note={
        experiment && !isRunning ? (
          <FormattedMessage
            {...removeAssignmentDialogMessages.assignmentImpact}
            values={{ experiment: experiment.name }}
          />
        ) : null
      }
      failure={
        saving.error ? (
          <AssignmentError renderIssueLink={renderIssueLink} error={saving.error} />
        ) : null
      }
      submitIcon={target ? undefined : <PlusIcon data-icon="inline-start" />}
      submitLabel={<FormattedMessage {...(target ? flagPageMessages.saveChanges : messages.add)} />}
      submitDisabled={target !== null && !isDirty}
      pending={saving.isPending}
      onSubmit={() => {
        setAttempted(true);
        if (value.ok && variantId) {
          saving.start({ variantId, enabled, payload: value.value });
        }
      }}
    >
      {target ? null : (
        <>
          <OptionRow
            label={<FormattedMessage {...messages.pickExperiment} />}
            error={
              attempted && !experimentId
                ? intl.formatMessage(messages.pickExperimentPlaceholder)
                : null
            }
          >
            <PropertyMenu
              showCaret
              width="lg"
              name={intl.formatMessage(messages.pickExperiment)}
              icon={<FlaskIcon />}
              empty={!experiment}
              value={experiment?.name ?? intl.formatMessage(messages.pickExperimentPlaceholder)}
              searchPlaceholder={intl.formatMessage(messages.pickExperimentPlaceholder)}
              loading={loadedExperiments.isPending}
              error={loadedExperiments.error?.message}
              disabled={saving.isPending}
              groups={[
                {
                  id: "experiments",
                  options: experiments.map((item) => ({
                    value: item.id,
                    label: item.name,
                    icon: <FlaskIcon className="size-4" />,
                    description: <HyperlabStatusBadge experiment={item} />,
                    checked: item.id === experimentId,
                    onSelect: () => {
                      onExperimentChange(item.id);
                      setVariantId(null);
                    },
                  })),
                },
              ]}
            />
          </OptionRow>
          <OptionRow
            label={<FormattedMessage {...flagAssignmentsMessages.pickVariant} />}
            error={
              attempted && experimentId && !variantId
                ? intl.formatMessage(messages.pickVariantPlaceholder)
                : (variants.error?.message ?? null)
            }
            help={
              variants.data?.length === 0 ? <FormattedMessage {...messages.noFreeVariant} /> : null
            }
          >
            <PropertyMenu
              showCaret
              name={intl.formatMessage(flagAssignmentsMessages.pickVariant)}
              icon={<ArrowsSplitIcon />}
              empty={!variantId}
              value={
                variants.data?.find((variant) => variant.id === variantId)?.key ??
                intl.formatMessage(messages.pickVariantPlaceholder)
              }
              searchPlaceholder={intl.formatMessage(messages.pickVariantPlaceholder)}
              loading={variants.isPending}
              disabled={!experimentId || saving.isPending || variants.data?.length === 0}
              groups={[
                {
                  id: "variants",
                  options: (variants.data ?? []).map((variant) => ({
                    value: variant.id,
                    label: variant.key,
                    icon: <ArrowsSplitIcon className="size-4" />,
                    detail: intl.formatNumber(rolloutToPercent(variant.rolloutPercentage) / 100, {
                      style: "percent",
                      maximumFractionDigits: 2,
                    }),
                    checked: variant.id === variantId,
                    onSelect: () => setVariantId(variant.id),
                  })),
                },
              ]}
            />
          </OptionRow>
        </>
      )}
      <OptionRow label={<FormattedMessage {...flagAssignmentsMessages.columnFlagValue} />}>
        <OptionSelect
          label={intl.formatMessage(messages.assignmentEnabled)}
          value={enabled ? "on" : "off"}
          disabled={saving.isPending}
          onValueChange={(next) => setEnabled(next === "on")}
          options={[
            {
              value: "on",
              label: intl.formatMessage(flagAssignmentsMessages.flagOn),
              icon: <ToggleRightIcon aria-hidden weight="fill" className="size-4 text-success" />,
            },
            {
              value: "off",
              label: intl.formatMessage(flagAssignmentsMessages.flagOff),
              icon: <ToggleLeftIcon aria-hidden className="size-4 text-subtle-foreground" />,
            },
          ]}
        />
      </OptionRow>
      <OptionRow
        label={<FormattedMessage {...messages.assignmentValue} />}
        optional
        help={value.ok ? <FormattedMessage {...messages.assignmentValueHint} /> : null}
        error={value.ok ? null : <JsonProblemText problem={value.problem} />}
      >
        <OptionText
          label={intl.formatMessage(messages.assignmentValue)}
          font="mono"
          dir="ltr"
          spellCheck={false}
          value={text}
          invalid={!value.ok}
          disabled={saving.isPending}
          onValueChange={setText}
        />
      </OptionRow>
    </FormDialog>
  );
}
