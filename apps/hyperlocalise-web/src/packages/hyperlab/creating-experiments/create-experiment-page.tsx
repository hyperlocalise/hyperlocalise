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
import { observer } from "mobx-react-lite";
import { useState, type ReactElement, type ReactNode } from "react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Button } from "@/components/ui/button";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List } from "@/components/ui/list";
import { Text } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";
import { cn } from "@/lib/primitives/cn";
import type { HyperlabAudience } from "@/packages/hyperlab/building-audiences/audience";
import type { ComparedVariant } from "@/packages/hyperlab/comparing-packs/compared-packs";
import type { HyperlabFlag } from "@/packages/hyperlab/editing-flags/flag";
import type { HyperlabOtaDistribution } from "@/packages/hyperlab/running-experiments/experiment";
import {
  ExperimentIssues,
  type RenderExperimentLink,
} from "@/packages/hyperlab/running-experiments/experiment-issues";
import { HyperlabLoadError } from "@/packages/hyperlab/showing-pages/load-error";
import type { Loaded } from "@/packages/hyperlab/showing-pages/loaded";
import { HyperlabPageShell } from "@/packages/hyperlab/showing-pages/page-shell";
import { experimentWordsMessages } from "@/packages/hyperlab/running-experiments/experiment-words.messages";

import { ContentStep } from "./choosing-content/content-step";
import { TrafficStep } from "./choosing-traffic/traffic-step";
import {
  CREATE_EXPERIMENT_STEPS,
  packsById,
  type CreateExperimentStep,
  type CreateExperimentStore,
} from "./create-experiment-store";
import { ReviewStep } from "./reviewing-drafts/review-step";
import { createExperimentPageMessages as messages } from "./create-experiment-page.messages";

const STEP_MESSAGES: Record<CreateExperimentStep, MessageDescriptor> = {
  content: messages.stepContent,
  traffic: messages.stepTraffic,
  review: messages.stepReview,
};

const EMPTY_FLAGS: HyperlabFlag[] = [];

const EMPTY_DISTRIBUTIONS: HyperlabOtaDistribution[] = [];

/** Creates an experiment in three steps, as a draft or running at once. */
export const HyperlabCreateExperimentPage = observer(function HyperlabCreateExperimentPage({
  store,
  flags: loadedFlags,
  distributions: loadedDistributions,
  audiences,
  onSave,
  renderIssueLink,
  renderAudienceLink,
  renderPackComparison,
}: {
  store: CreateExperimentStore;
  flags: Loaded<HyperlabFlag[]>;
  distributions: Loaded<HyperlabOtaDistribution[]>;
  audiences: readonly HyperlabAudience[];
  /** Saves the draft, starts it when asked to, and leaves the page. */
  onSave: (draft: CreateExperimentStore["payload"], activate: boolean) => Promise<unknown>;
  renderIssueLink: RenderExperimentLink;
  renderAudienceLink: (audienceId: string) => ReactElement;
  renderPackComparison: (variants: readonly ComparedVariant[]) => ReactNode;
}) {
  const intl = useIntl();
  const flags = loadedFlags.data ?? EMPTY_FLAGS;
  const distributions = loadedDistributions.data ?? EMPTY_DISTRIBUTIONS;
  const issues = store.readinessIssues(packsById(distributions));
  const isBlocked = issues.some((issue) => issue.blocking);

  const failure = useFailureNotice();
  // Once saved, the page is on its way to the experiment; a second click must not save again.
  const [isSaved, setIsSaved] = useState(false);
  const save = useAction({
    onStart: failure.clear,
    run: (activate: boolean) => onSave(store.payload, activate),
    onDone: () => setIsSaved(true),
    onFail: (_activate, error) =>
      failure.show(intl.formatMessage(messages.createExperimentFailed), error),
  });

  function submit(activate: boolean) {
    if (store.validateAll()) {
      save.start(activate);
    }
  }

  const stepIndex = CREATE_EXPERIMENT_STEPS.indexOf(store.step);
  const nextStep = CREATE_EXPERIMENT_STEPS[stepIndex + 1];
  const previousStep = CREATE_EXPERIMENT_STEPS[stepIndex - 1];
  const loadError = loadedFlags.error ?? loadedDistributions.error;
  const isSaving = save.isPending || isSaved;
  const startsLater =
    store.startWall.iso !== null && new Date(store.startWall.iso).getTime() > Date.now();

  return (
    <HyperlabPageShell
      testId="page-hyperlab-experiment-new"
      isDetail
      title={intl.formatMessage(messages.createExperimentTitle)}
    >
      <Box maxWidth="article">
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
                      "relative touch-area inline-flex h-8 items-center gap-2 rounded-full px-3 text-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50",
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
                loadedFlags.onRetry();
                loadedDistributions.onRetry();
              }}
            />
          ) : null}

          {store.step === "content" ? (
            <ContentStep
              renderPackComparison={renderPackComparison}
              store={store}
              flags={flags}
              distributions={distributions}
            />
          ) : null}
          {store.step === "traffic" ? (
            <TrafficStep
              store={store}
              audiences={audiences}
              renderAudienceLink={renderAudienceLink}
            />
          ) : null}
          {store.step === "review" ? (
            <ReviewStep
              audiences={audiences}
              renderPackComparison={renderPackComparison}
              store={store}
              flags={flags}
              distributions={distributions}
              issues={<ExperimentIssues renderExperimentLink={renderIssueLink} issues={issues} />}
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
                variant="outline"
                onClick={() => submit(false)}
                pending={isSaving && save.input === false}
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
                  pending={isSaving && save.input}
                  disabled={isSaving || isBlocked || loadedDistributions.isPending}
                >
                  <FormattedMessage
                    {...(startsLater
                      ? experimentWordsMessages.schedule
                      : experimentWordsMessages.start)}
                  />
                </Button>
              )}
            </Row>
          </Row>
        </Rows>
      </Box>
    </HyperlabPageShell>
  );
});
