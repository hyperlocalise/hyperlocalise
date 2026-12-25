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
import { useFailureNotice } from "@/components/ui/failure-notice";
import { DescriptionItem, DescriptionList } from "@/components/ui/description-list";
import { useState } from "react";
import { PlusIcon, TrashIcon } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";
import { toast } from "sonner";
import { allocationBarMessages } from "@/packages/hyperlab/splitting-traffic/allocation-bar.messages";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { List } from "@/components/ui/list";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Text, TypographyP } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";

import { useUnsavedChangesLeaveGuard } from "../../_components/unsaved-changes-leave-guard";
import {
  CREATE_EXPERIMENT_STEPS,
  CreateExperimentStore,
  MAX_EXPERIMENT_VARIANTS,
  packsById,
  type CreateExperimentProblem,
  type CreateExperimentStep,
  type ExperimentFlagDraft,
  type ExperimentVariantDraft,
} from "@/packages/hyperlab/creating-experiments/create-experiment-store";
import { HyperlabAllocationBar } from "@/packages/hyperlab/splitting-traffic/allocation-bar";
import {
  hyperlabQueryKeys,
  readHyperlabJson,
  useHyperlabClient,
  type HyperlabExperiment,
  type HyperlabFlag,
  type HyperlabOtaDistribution,
  type HyperlabReadiness,
} from "./hyperlab-api";
import { HyperlabAudienceSelector } from "./hyperlab-audience-selector";
import { hyperlabMessages as sharedMessages } from "./hyperlab.messages";
import { hyperlabExperimentMessages as messages } from "./hyperlab-experiment.messages";
import { HyperlabIssues } from "./hyperlab-issues";
import { HyperlabPackComparison } from "./hyperlab-pack-comparison";
import { HyperlabPackSelect } from "@/packages/hyperlab/running-experiments/pack-select";
import { HyperlabPageShell } from "./hyperlab-page-shell";
import {
  useHyperlabAudiencesQuery,
  useHyperlabDistributionsQuery,
  useHyperlabFlagsQuery,
} from "./hyperlab-queries";
import { HyperlabRolloutControl } from "@/packages/hyperlab/splitting-traffic/rollout-control";
import { formatScheduleRange } from "@/packages/hyperlab/scheduling-experiments/experiment-schedule";
import { rolloutToPercent } from "@/packages/hyperlab/splitting-traffic/rollout";
import { HyperlabScheduleFields } from "@/packages/hyperlab/scheduling-experiments/schedule-fields";
import { HyperlabLoadError } from "./hyperlab-ui";

const STEP_MESSAGES: Record<CreateExperimentStep, MessageDescriptor> = {
  content: messages.stepContent,
  traffic: messages.stepTraffic,
  review: messages.stepReview,
};

const PROBLEM_MESSAGES: Record<CreateExperimentProblem, MessageDescriptor> = {
  name_required: messages.problemName,
  key_invalid: messages.problemKey,
  key_taken: messages.problemKeyTaken,
  flag_required: messages.problemFlag,
  flag_key_invalid: messages.problemFlagKey,
  flag_repeated: messages.problemFlagRepeated,
  value_invalid: messages.problemValue,
  split_total: messages.problemSplit,
  schedule_invalid: messages.problemSchedule,
  schedule_order: messages.problemScheduleOrder,
};

const EMPTY_FLAGS: HyperlabFlag[] = [];
const EMPTY_DISTRIBUTIONS: HyperlabOtaDistribution[] = [];

function Problem({ code }: { code: CreateExperimentProblem | null }) {
  return code ? (
    <FieldError>
      <FormattedMessage {...PROBLEM_MESSAGES[code]} />
    </FieldError>
  ) : null;
}

export const HyperlabCreateExperimentPage = observer(function HyperlabCreateExperimentPage({
  organizationSlug,
}: {
  organizationSlug: string;
}) {
  const intl = useIntl();
  const client = useHyperlabClient();
  const queryClient = useQueryClient();
  const [store] = useState(() => new CreateExperimentStore());
  const { leaveGuardDialog, leaveTo } = useUnsavedChangesLeaveGuard(store.isDirty);
  const flagsQuery = useHyperlabFlagsQuery(organizationSlug);
  const distributionsQuery = useHyperlabDistributionsQuery(organizationSlug);
  const flags = flagsQuery.data ?? EMPTY_FLAGS;
  const distributions = distributionsQuery.data ?? EMPTY_DISTRIBUTIONS;
  const issues = store.readinessIssues(packsById(distributions));
  const isBlocked = issues.some((issue) => issue.blocking);

  const failure = useFailureNotice();
  const save = useMutation({
    onMutate: failure.clear,
    mutationFn: async (activate: boolean) => {
      // The notice's title already says that it failed.
      const fallback = "";
      const created = await readHyperlabJson<{ experiment: HyperlabExperiment }>(
        await client.experiments.$post({ param: { organizationSlug }, json: store.payload }),
        fallback,
      );
      const { experiment } = created;
      if (!activate) {
        return { experiment, outcome: "draft" as const };
      }
      // The draft exists now, so nothing below may fail as if it did not: a retry would save a
      // second one. Only the server sees experiments that use the same flags, so its answer comes
      // before this one starts.
      try {
        const param = { organizationSlug, experimentId: experiment.id };
        const { readiness } = await readHyperlabJson<{ readiness: HyperlabReadiness }>(
          await client.experiments[":experimentId"].readiness.$get({ param }),
          fallback,
        );
        const unseen = readiness.issues.some(
          (issue) => issue.blocking || issue.code === "flag_conflict",
        );
        if (unseen) {
          return { experiment, outcome: "needs_review" as const };
        }
        await readHyperlabJson(
          await client.experiments[":experimentId"].$put({ param, json: { status: "active" } }),
          fallback,
        );
        return { experiment, outcome: "active" as const };
      } catch {
        return { experiment, outcome: "needs_review" as const };
      }
    },
    onSuccess: ({ experiment, outcome }) => {
      // The experiment opens and shows its status. That it was not turned on needs a word.
      if (outcome === "needs_review") {
        toast.warning(intl.formatMessage(messages.draftNeedsReview));
      }
      for (const queryKey of [
        hyperlabQueryKeys.experiments(organizationSlug),
        hyperlabQueryKeys.flags(organizationSlug),
        hyperlabQueryKeys.assignments(organizationSlug),
      ]) {
        void queryClient.invalidateQueries({ queryKey });
      }
      leaveTo(`/org/${organizationSlug}/hyperlab/experiments/${experiment.id}`);
    },
    onError: (error) => failure.show(intl.formatMessage(messages.createExperimentFailed), error),
  });

  function submit(activate: boolean) {
    if (store.validateAll()) {
      save.mutate(activate);
    }
  }

  const stepIndex = CREATE_EXPERIMENT_STEPS.indexOf(store.step);
  const nextStep = CREATE_EXPERIMENT_STEPS[stepIndex + 1];
  const previousStep = CREATE_EXPERIMENT_STEPS[stepIndex - 1];
  const loadError = flagsQuery.error ?? distributionsQuery.error;
  // Once saved, the page is on its way to the experiment; a second click must not save again.
  const isSaving = save.isPending || save.isSuccess;
  const startsLater =
    store.startWall.iso !== null && new Date(store.startWall.iso).getTime() > Date.now();

  return (
    <>
      {leaveGuardDialog}
      <HyperlabPageShell
        testId="page-hyperlab-experiment-new"
        title={intl.formatMessage(sharedMessages.createExperimentTitle)}
        backHref={`/org/${organizationSlug}/hyperlab/experiments`}
      >
        <Rows spacing="3u">
          <Box tagName="nav" aria-label={intl.formatMessage(messages.stepsLabel)}>
            <List ordered direction="row" spacing="0.5u">
              {CREATE_EXPERIMENT_STEPS.map((step, index) => (
                <Box tagName="li" key={step}>
                  <button
                    type="button"
                    aria-current={step === store.step ? "step" : undefined}
                    onClick={() => store.goTo(step)}
                    className={cn(
                      "inline-flex h-8 items-center gap-2 rounded-full px-3 text-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50",
                      step === store.step
                        ? "bg-primary-muted text-primary"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <Text tagName="span" numeric="tabular" size="inherit">
                      {intl.formatNumber(index + 1)}
                    </Text>
                    <FormattedMessage {...STEP_MESSAGES[step]} />
                  </button>
                </Box>
              ))}
            </List>
          </Box>

          {loadError ? (
            <HyperlabLoadError
              size="compact"
              error={loadError}
              onRetry={() => {
                void flagsQuery.refetch();
                void distributionsQuery.refetch();
              }}
            />
          ) : null}

          {store.step === "content" ? (
            <ContentStep
              organizationSlug={organizationSlug}
              store={store}
              flags={flags}
              distributions={distributions}
            />
          ) : null}
          {store.step === "traffic" ? (
            <TrafficStep organizationSlug={organizationSlug} store={store} />
          ) : null}
          {store.step === "review" ? (
            <ReviewStep
              organizationSlug={organizationSlug}
              store={store}
              flags={flags}
              distributions={distributions}
              issues={<HyperlabIssues organizationSlug={organizationSlug} issues={issues} />}
            />
          ) : null}

          {failure.notice}
          <Row spacing="1u" align="spaceBetween" alignY="center">
            {previousStep ? (
              <Button type="button" variant="ghost" onClick={() => store.goTo(previousStep)}>
                <FormattedMessage {...messages.back} />
              </Button>
            ) : (
              <Text tagName="span" size="inherit" />
            )}
            <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
              <Button
                type="button"
                variant="secondary"
                onClick={() => submit(false)}
                pending={isSaving && save.variables === false}
                disabled={isSaving}
              >
                <FormattedMessage {...messages.saveDraft} />
              </Button>
              {nextStep ? (
                <Button type="button" onClick={() => store.goTo(nextStep)}>
                  <FormattedMessage {...messages.next} />
                </Button>
              ) : (
                <Button
                  type="button"
                  onClick={() => submit(true)}
                  pending={isSaving && save.variables}
                  disabled={isSaving || isBlocked || distributionsQuery.isPending}
                >
                  <FormattedMessage {...(startsLater ? messages.schedule : messages.start)} />
                </Button>
              )}
            </Row>
          </Row>
        </Rows>
      </HyperlabPageShell>
    </>
  );
});

const ContentStep = observer(function ContentStep({
  organizationSlug,
  store,
  flags,
  distributions,
}: {
  organizationSlug: string;
  store: CreateExperimentStore;
  flags: HyperlabFlag[];
  distributions: HyperlabOtaDistribution[];
}) {
  const intl = useIntl();
  const kindItems = [
    { value: "toggle", label: intl.formatMessage(sharedMessages.experimentKindToggle) },
    { value: "ab", label: intl.formatMessage(sharedMessages.experimentKindAb) },
  ];
  const isAb = store.kind === "ab";

  return (
    <Rows spacing="3u">
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="hyperlab-new-experiment-name">
            <FormattedMessage {...sharedMessages.experimentNameLabel} />
          </FieldLabel>
          <Input
            id="hyperlab-new-experiment-name"
            width="xl"
            value={store.name}
            maxLength={255}
            onChange={(event) => store.setName(event.target.value)}
            placeholder={intl.formatMessage(sharedMessages.experimentNamePlaceholder)}
            aria-invalid={store.problemFor(null, ["name_required"]) !== null}
          />
          <Problem code={store.problemFor(null, ["name_required"])} />
        </Field>
        <Field>
          <FieldLabel htmlFor="hyperlab-new-experiment-kind">
            <FormattedMessage {...sharedMessages.experimentKindLabel} />
          </FieldLabel>
          <Select
            value={store.kind}
            items={kindItems}
            onValueChange={(next) => {
              if (next === "toggle" || next === "ab") {
                store.setKind(next);
              }
            }}
          >
            <SelectTrigger id="hyperlab-new-experiment-kind" width="xl">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {kindItems.map((item) => (
                  <SelectItem key={item.value} value={item.value} label={item.label}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          <FieldDescription>
            <FormattedMessage
              {...(isAb
                ? sharedMessages.experimentKindAbHint
                : sharedMessages.experimentKindToggleHint)}
            />
          </FieldDescription>
        </Field>
      </FieldGroup>

      <Rows spacing="1.5u">
        <Row spacing="1u" align="spaceBetween" alignY="center">
          <TypographyP weight="medium">
            <FormattedMessage {...sharedMessages.variantsTitle} />
          </TypographyP>
          {isAb ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => store.addVariant()}
              disabled={store.variants.length >= MAX_EXPERIMENT_VARIANTS}
            >
              <PlusIcon data-icon="inline-start" />
              <FormattedMessage {...sharedMessages.addVariant} />
            </Button>
          ) : null}
        </Row>
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...(isAb ? messages.versionsHint : messages.toggleHint)} />
        </TypographyP>
        {store.activeVariants.map((variant) => (
          <VariantDraftCard
            key={variant.id}
            store={store}
            variant={variant}
            flags={flags}
            distributions={distributions}
          />
        ))}
      </Rows>

      {isAb ? (
        <HyperlabPackComparison
          organizationSlug={organizationSlug}
          variants={comparedVariants(store.activeVariants, distributions)}
        />
      ) : null}
    </Rows>
  );
});

function comparedVariants(
  variants: readonly ExperimentVariantDraft[],
  distributions: readonly HyperlabOtaDistribution[],
) {
  return variants.map((variant) => {
    const pack = distributions.find((item) => item.id === variant.distributionId);
    return {
      key: variant.key,
      isControl: variant.isControl,
      pack: pack ? { ...pack, distributionId: pack.id, revoked: false } : null,
    };
  });
}

const VariantDraftCard = observer(function VariantDraftCard({
  store,
  variant,
  flags,
  distributions,
}: {
  store: CreateExperimentStore;
  variant: ExperimentVariantDraft;
  flags: HyperlabFlag[];
  distributions: HyperlabOtaDistribution[];
}) {
  const isAb = store.kind === "ab";
  const problem = store.problemFor(variant.id);
  return (
    <Card role="group" aria-label={variant.key}>
      <CardHeader>
        <Row spacing="1u" align="spaceBetween" alignY="center">
          <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
            <CardTitle tagName="h2">{variant.key}</CardTitle>
            {variant.isControl ? (
              <Badge variant="outline">
                <FormattedMessage {...messages.controlBadge} />
              </Badge>
            ) : null}
          </Row>
          {isAb ? (
            <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
              {variant.isControl ? null : (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => store.setControl(variant.id)}
                >
                  <FormattedMessage {...messages.makeControl} />
                </Button>
              )}
              {store.variants.length > 2 ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => store.removeVariant(variant.id)}
                >
                  <TrashIcon data-icon="inline-start" />
                  <FormattedMessage {...sharedMessages.deleteVariant} />
                </Button>
              ) : null}
            </Row>
          ) : null}
        </Row>
      </CardHeader>
      <CardContent>
        <Rows spacing="2u">
          <Field>
            <FieldLabel htmlFor={`${variant.id}-key`}>
              <FormattedMessage {...sharedMessages.variantKeyLabel} />
            </FieldLabel>
            <Input
              id={`${variant.id}-key`}
              width="xl"
              value={variant.key}
              onChange={(event) => store.patchVariant(variant.id, { key: event.target.value })}
              aria-invalid={problem !== null}
            />
            <Problem code={problem} />
          </Field>
          <HyperlabPackSelect
            id={`${variant.id}-pack`}
            distributions={distributions}
            value={variant.distributionId}
            onChange={(distributionId) => store.patchVariant(variant.id, { distributionId })}
          />
          <Rows spacing="1u">
            <TypographyP size="small" weight="medium">
              <FormattedMessage {...sharedMessages.variantFlagsTitle} />
            </TypographyP>
            {variant.flags.length === 0 ? (
              <TypographyP size="small" tone="subtle">
                <FormattedMessage {...sharedMessages.noVariantFlags} />
              </TypographyP>
            ) : null}
            {variant.flags.map((flag) => (
              <FlagDraftRow
                key={flag.id}
                store={store}
                variantId={variant.id}
                flag={flag}
                flags={flags}
              />
            ))}
            <Row spacing="1u">
              {flags.some((flag) => flag.kind === "experiment") ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => store.addFlag(variant.id, false)}
                >
                  <PlusIcon data-icon="inline-start" />
                  <FormattedMessage {...messages.useExistingFlag} />
                </Button>
              ) : null}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => store.addFlag(variant.id, true)}
              >
                <PlusIcon data-icon="inline-start" />
                <FormattedMessage {...messages.useNewFlag} />
              </Button>
            </Row>
          </Rows>
        </Rows>
      </CardContent>
    </Card>
  );
});

const FlagDraftRow = observer(function FlagDraftRow({
  store,
  variantId,
  flag,
  flags,
}: {
  store: CreateExperimentStore;
  variantId: string;
  flag: ExperimentFlagDraft;
  flags: HyperlabFlag[];
}) {
  const intl = useIntl();
  const items = flags
    .filter((item) => item.kind === "experiment")
    .map((item) => ({ value: item.id, label: item.key }));
  const name = flag.isNew
    ? flag.newFlagKey
    : (items.find((item) => item.value === flag.flagId)?.label ?? "");
  const patch = (next: Parameters<CreateExperimentStore["patchFlag"]>[2]) =>
    store.patchFlag(variantId, flag.id, next);
  const keyProblem = store.problemFor(flag.id, [
    "flag_required",
    "flag_key_invalid",
    "flag_repeated",
  ]);
  const valueProblem = store.problemFor(flag.id, ["value_invalid"]);

  return (
    <div className="flex flex-wrap items-end gap-3 rounded-lg p-3 ring-1 ring-border">
      <Field width="md">
        <FieldLabel htmlFor={`${flag.id}-key`}>
          <FormattedMessage
            {...(flag.isNew ? sharedMessages.flagKeyLabel : sharedMessages.pickFlagLabel)}
          />
        </FieldLabel>
        {flag.isNew ? (
          <Input
            id={`${flag.id}-key`}
            value={flag.newFlagKey}
            onChange={(event) => patch({ newFlagKey: event.target.value })}
            placeholder="japan-checkout-cta"
            aria-invalid={keyProblem !== null}
          />
        ) : (
          <Select
            value={flag.flagId}
            items={items}
            onValueChange={(next) => patch({ flagId: next ?? null })}
          >
            <SelectTrigger id={`${flag.id}-key`} width="full" aria-invalid={keyProblem !== null}>
              <SelectValue placeholder={intl.formatMessage(messages.problemFlag)} />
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
        )}
        <Problem code={keyProblem} />
      </Field>
      <Field width="sm">
        <FieldLabel htmlFor={`${flag.id}-value`}>
          <FormattedMessage {...messages.flagValueLabel} />
        </FieldLabel>
        <Input
          id={`${flag.id}-value`}
          font="mono"
          value={flag.valueText}
          onChange={(event) => patch({ valueText: event.target.value })}
          placeholder={intl.formatMessage(messages.flagValuePlaceholder)}
          disabled={!flag.enabled}
          aria-invalid={valueProblem !== null}
        />
        <Problem code={valueProblem} />
      </Field>
      <div className="flex h-9 items-center gap-2">
        <Switch
          checked={flag.enabled}
          onCheckedChange={(enabled) => patch({ enabled })}
          aria-label={intl.formatMessage(messages.flagEnabledLabel, { flag: name })}
        />
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => store.removeFlag(variantId, flag.id)}
        >
          <FormattedMessage {...sharedMessages.removeFlag} />
        </Button>
      </div>
    </div>
  );
});

const TrafficStep = observer(function TrafficStep({
  organizationSlug,
  store,
}: {
  organizationSlug: string;
  store: CreateExperimentStore;
}) {
  const intl = useIntl();
  const splitProblem = store.problemFor(null, ["split_total"]);
  return (
    <Rows spacing="4u">
      <Rows spacing="2u">
        <HyperlabAudienceSelector
          organizationSlug={organizationSlug}
          value={store.audienceId}
          onChange={(value) => store.setAudienceId(value)}
          hint={intl.formatMessage(sharedMessages.audienceRolloutHint)}
        />
        <HyperlabRolloutControl
          id="hyperlab-new-rollout"
          value={store.rolloutPercentage}
          onChange={(value) => store.setRolloutPercentage(value)}
        />
      </Rows>
      {store.kind === "ab" ? (
        <Rows spacing="2u">
          <Row spacing="1u" align="spaceBetween" alignY="center">
            <TypographyP weight="medium">
              <FormattedMessage {...sharedMessages.variantSplitTitle} />
            </TypographyP>
            <Button type="button" variant="outline" size="sm" onClick={() => store.splitEvenly()}>
              <FormattedMessage {...messages.splitEvenly} />
            </Button>
          </Row>
          {store.variants.map((variant) => (
            <Rows key={variant.id} spacing="1u">
              <HyperlabRolloutControl
                id={`${variant.id}-share`}
                label={variant.key}
                value={variant.rolloutPercentage}
                onChange={(rolloutPercentage) =>
                  store.patchVariant(variant.id, { rolloutPercentage })
                }
              />
              {store.audienceId ? null : (
                <HyperlabAudienceSelector
                  organizationSlug={organizationSlug}
                  value={variant.audienceId}
                  onChange={(audienceId) => store.patchVariant(variant.id, { audienceId })}
                  hint={intl.formatMessage(sharedMessages.variantAudienceHint)}
                />
              )}
            </Rows>
          ))}
          <TypographyP size="small" tone={store.splitTotal === 10_000 ? "subtle" : "critical"}>
            <FormattedMessage
              {...messages.allocated}
              values={{ value: rolloutToPercent(store.splitTotal) }}
            />
          </TypographyP>
          <Problem code={splitProblem} />
        </Rows>
      ) : null}
      <Rows spacing="1u">
        <HyperlabScheduleFields
          value={store.schedule}
          onChange={(patch) => store.patchSchedule(patch)}
        />
        <Problem code={store.problemFor(null, ["schedule_invalid"])} />
      </Rows>
    </Rows>
  );
});

const ReviewStep = observer(function ReviewStep({
  organizationSlug,
  store,
  flags,
  distributions,
  issues,
}: {
  organizationSlug: string;
  store: CreateExperimentStore;
  flags: HyperlabFlag[];
  distributions: HyperlabOtaDistribution[];
  issues: React.ReactNode;
}) {
  const intl = useIntl();
  const audiences = useHyperlabAudiencesQuery(organizationSlug).data ?? [];
  const audienceName = (id: string) =>
    audiences.find((audience) => audience.id === id)?.name ??
    intl.formatMessage(sharedMessages.audienceEveryone);
  const hasOwnAudiences =
    !store.audienceId && store.activeVariants.some((variant) => variant.audienceId);
  const { startWall, endWall, schedule } = store;

  return (
    <Rows spacing="3u">
      {issues}
      <Card>
        <CardHeader>
          <CardTitle tagName="h2">{store.name}</CardTitle>
        </CardHeader>
        <CardContent>
          <Rows spacing="2u">
            <DescriptionList>
              <DescriptionItem label={<FormattedMessage {...messages.summaryAudience} />}>
                {hasOwnAudiences ? (
                  <FormattedMessage {...messages.summaryPerVersion} />
                ) : (
                  audienceName(store.audienceId)
                )}
              </DescriptionItem>
              <DescriptionItem label={<FormattedMessage {...messages.summaryTraffic} />}>
                <FormattedMessage
                  {...allocationBarMessages.percent}
                  values={{ value: rolloutToPercent(store.rolloutPercentage) }}
                />
              </DescriptionItem>
              <DescriptionItem label={<FormattedMessage {...messages.summarySchedule} />}>
                {startWall.iso && endWall.iso
                  ? formatScheduleRange(startWall.iso, endWall.iso, schedule.timezone, intl.locale)
                  : null}
              </DescriptionItem>
            </DescriptionList>
            <HyperlabAllocationBar
              rolloutPercentage={store.rolloutPercentage}
              variants={store.activeVariants}
            />
            <List variant="divided">
              {store.activeVariants.map((variant) => {
                const pack = distributions.find((item) => item.id === variant.distributionId);
                return (
                  <Box
                    tagName="li"
                    key={variant.id}
                    display="flex"
                    flexDirection="column"
                    spacing="0.5u"
                    paddingY="1u"
                    textSize="small"
                  >
                    <Text tagName="span" weight="medium" size="inherit">
                      {variant.key}
                    </Text>
                    <Text tagName="span" tone="subtle" size="inherit">
                      {pack ? (
                        `${pack.name} · ${pack.projectName}`
                      ) : (
                        <FormattedMessage {...messages.flagOnly} />
                      )}
                      {hasOwnAudiences ? ` · ${audienceName(variant.audienceId)}` : null}
                    </Text>
                    {variant.flags.map((flag) => (
                      <code key={flag.id} className="text-xs break-all">
                        {flag.isNew
                          ? flag.newFlagKey
                          : flags.find((item) => item.id === flag.flagId)?.key}
                        {": "}
                        {flag.enabled
                          ? flag.valueText.trim() ||
                            intl.formatMessage(messages.flagValuePlaceholder)
                          : intl.formatMessage(messages.flagTurnedOff)}
                      </code>
                    ))}
                  </Box>
                );
              })}
            </List>
          </Rows>
        </CardContent>
      </Card>
      {store.kind === "ab" ? (
        <HyperlabPackComparison
          organizationSlug={organizationSlug}
          variants={comparedVariants(store.activeVariants, distributions)}
        />
      ) : null}
    </Rows>
  );
});
