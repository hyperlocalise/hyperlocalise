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
"use client";

import { useState, type ReactNode } from "react";
import { ArrowsClockwiseIcon, CloudIcon, GlobeIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { CopyField } from "@/components/ui/copy-button";
import { FormDialog } from "@/components/ui/form-dialog";
import { OptionRow } from "@/components/ui/option-row";
import { PropertyMenu } from "@/components/ui/property-menu";
import { TypographyP } from "@/components/ui/typography";
import type {
  DistributionDestination,
  Distribution,
} from "@/packages/releases/browsing-distributions/distribution";
import { distributionsMessages } from "@/packages/releases/browsing-distributions/distributions.messages";
import type { ReleaseLoad } from "@/packages/releases/browsing-distributions/release-load";

import { AffectedExperiments } from "./affected-experiments";
import { CacheNotice, CleanupNotice } from "./asking-first/change-notices";
import {
  ChangeProblem,
  ChangeQuestion,
  DoneTitle,
  isOver,
  useDistributionChange,
} from "./asking-first/change-question";
import type {
  ChangedDistribution,
  DistributionImpact,
  ExperimentLink,
  MovedDistribution,
} from "./distribution-change";
import { distributionChangeDialogsMessages as messages } from "./distribution-change-dialogs.messages";

const HOSTED = "hosted";

type ChangeDialogProps = {
  distribution: Distribution;
  /** What the change would reach. Load it each time a dialog opens. */
  impact: ReleaseLoad<DistributionImpact>;
  renderExperimentLink: (link: ExperimentLink) => ReactNode;
  onClose: () => void;
  /** Reloads the page behind, whatever the outcome. */
  onChanged: () => Promise<void>;
};

/** Gives a distribution a new hash, so that apps with the old one get nothing. */
export function RotateHashDialog({
  distribution,
  impact,
  renderExperimentLink,
  onClose,
  onRotate,
  onChanged,
}: ChangeDialogProps & {
  /** Rejects with a `DistributionRefusal` when nothing changed. */
  onRotate: (expected: { publicHash: string }) => Promise<ChangedDistribution>;
}) {
  const intl = useIntl();
  // The hash on screen: the list reloads with the new one while this dialog is still open.
  const [current] = useState(distribution);
  const { state, start } = useDistributionChange(
    () => onRotate({ publicHash: current.publicHash }),
    onChanged,
  );

  const rotated = state.kind === "done" ? state.result.distribution : null;
  return (
    <ChangeQuestion
      state={state}
      icon={ArrowsClockwiseIcon}
      confirm={messages.rotate}
      confirmDisabled={!impact.data || impact.isError}
      liveManifestUrl={current.manifestUrl}
      onClose={onClose}
      onConfirm={() => void start()}
      title={
        rotated ? (
          <DoneTitle message={messages.rotatedTitle} />
        ) : (
          <FormattedMessage {...messages.rotateTitle} />
        )
      }
      description={
        rotated ? (
          rotated.manifestUrl ? (
            <FormattedMessage {...messages.rotatedNextStep} />
          ) : null
        ) : current.manifestUrl ? (
          <FormattedMessage {...messages.rotateDescription} />
        ) : (
          <FormattedMessage {...messages.rotateUnreleasedDescription} />
        )
      }
    >
      {state.kind === "done" ? (
        <>
          <CopyField
            label={intl.formatMessage(messages.newHash)}
            value={state.result.distribution.publicHash}
          />
          {state.result.distribution.manifestUrl ? (
            <CopyField
              label={intl.formatMessage(messages.newManifest)}
              value={state.result.distribution.manifestUrl}
            />
          ) : null}
          <CleanupNotice cleanup={state.result.cleanup} />
          <CacheNotice cachePurge={state.result.cachePurge} />
        </>
      ) : (
        <>
          <CopyField label={intl.formatMessage(messages.currentHash)} value={current.publicHash} />
          <AffectedExperiments impact={impact} renderExperimentLink={renderExperimentLink} />
        </>
      )}
    </ChangeQuestion>
  );
}

/** Stops a distribution for good. */
export function RevokeDistributionDialog({
  distribution,
  impact,
  renderExperimentLink,
  onClose,
  onRevoke,
  onChanged,
}: ChangeDialogProps & {
  /** Rejects with a `DistributionRefusal` when nothing changed. */
  onRevoke: () => Promise<ChangedDistribution>;
}) {
  const intl = useIntl();
  const [current] = useState(distribution);
  const { state, start } = useDistributionChange(onRevoke, onChanged);

  const isRevoked = state.kind === "done";
  return (
    <ChangeQuestion
      state={state}
      destructive
      confirm={messages.revokeConfirm}
      confirmDisabled={!impact.data || impact.isError}
      liveManifestUrl={current.manifestUrl}
      onClose={onClose}
      onConfirm={() => void start()}
      title={
        isRevoked ? (
          <DoneTitle message={messages.revokedTitle} />
        ) : (
          <FormattedMessage {...messages.revokeTitle} values={{ name: current.name }} />
        )
      }
      description={
        <FormattedMessage
          {...(isRevoked ? messages.revokedDescription : messages.revokeDescription)}
        />
      }
      warning={<FormattedMessage {...messages.revokeWarning} />}
    >
      {state.kind === "done" ? (
        <>
          <CleanupNotice cleanup={state.result.cleanup} />
          <CacheNotice cachePurge={state.result.cachePurge} />
        </>
      ) : (
        <>
          {current.manifestUrl ? (
            <CopyField
              label={intl.formatMessage(messages.currentManifest)}
              value={current.manifestUrl}
            />
          ) : null}
          <AffectedExperiments impact={impact} renderExperimentLink={renderExperimentLink} />
        </>
      )}
    </ChangeQuestion>
  );
}

function manifestUrlAt(publicBaseUrl: string, hash: string) {
  return `${publicBaseUrl.replace(/\/+$/, "")}/${hash}/manifest.json`;
}

/** Copies the live files to another address and serves them from there. */
export function MoveDistributionDialog({
  distribution,
  impact,
  renderExperimentLink,
  destinations,
  hostedPublicBaseUrl,
  onClose,
  onMove,
  onChanged,
}: ChangeDialogProps & {
  /** `impact` was read once more, so `isFetching` keeps the button off until it is there. */
  impact: { isFetching: boolean };
  destinations: DistributionDestination[];
  hostedPublicBaseUrl: string | null;
  /** Null is the hosted CDN. Rejects with a `DistributionRefusal` when nothing changed. */
  onMove: (destinationId: string | null) => Promise<MovedDistribution>;
}) {
  const intl = useIntl();
  const [current] = useState(distribution);
  const [target, setTarget] = useState<string | null>(null);
  const [attempted, setAttempted] = useState(false);
  const { state, start } = useDistributionChange(
    () => onMove(target === HOSTED ? null : target),
    async () => {
      // A release published meanwhile makes the reviewed one stale: read it again before a retry.
      await Promise.all([onChanged(), impact.refetch()]);
    },
  );

  const options = [
    ...(current.destinationId === null
      ? []
      : [
          {
            value: HOSTED,
            name: intl.formatMessage(distributionsMessages.hostedCdn),
            publicBaseUrl: hostedPublicBaseUrl,
          },
        ]),
    ...destinations
      .filter((destination) => destination.id !== current.destinationId)
      .map((destination) => ({
        value: destination.id,
        name: destination.name,
        publicBaseUrl: destination.publicBaseUrl,
      })),
  ];
  const chosen = options.find((option) => option.value === target);
  const placeIcon = (value: string) =>
    value === HOSTED ? <GlobeIcon className="size-4" /> : <CloudIcon className="size-4" />;
  const isRunning = state.kind === "running";

  const over = isOver(state);
  const hasProblem = over || state.kind === "failed";

  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        // Kept open while a change runs, so its outcome has somewhere to show.
        if (!open && !isRunning) onClose();
      }}
      title={
        state.kind === "done" ? (
          <DoneTitle message={messages.movedTitle} />
        ) : (
          <FormattedMessage {...messages.moveTitle} values={{ name: current.name }} />
        )
      }
      description={
        <FormattedMessage
          {...(state.kind === "done" ? messages.movedNextStep : messages.moveDescription)}
        />
      }
      showDescription
      warning={
        over || options.length === 0 ? undefined : (
          <FormattedMessage {...messages.appChangesDescription} />
        )
      }
      failure={
        hasProblem && state.kind !== "done" ? (
          <ChangeProblem state={state} liveManifestUrl={current.manifestUrl} />
        ) : undefined
      }
      closeOnly={
        over || options.length === 0 ? <FormattedMessage {...messages.close} /> : undefined
      }
      submitLabel={
        <FormattedMessage {...(state.kind === "failed" ? messages.retry : messages.moveConfirm)} />
      }
      submitDisabled={!impact.data || impact.isError || impact.isFetching}
      pending={isRunning}
      note={isRunning ? <FormattedMessage {...messages.moving} /> : undefined}
      onSubmit={() => {
        setAttempted(true);
        if (target !== null) void start();
      }}
    >
      {state.kind === "done" ? (
        <>
          {state.result.distribution.manifestUrl ? (
            <CopyField
              label={intl.formatMessage(messages.newManifest)}
              value={state.result.distribution.manifestUrl}
            />
          ) : null}
          <CopyField
            label={intl.formatMessage(messages.oldManifest)}
            value={state.result.previousManifestUrl}
          />
          <CacheNotice cachePurge={state.result.cachePurge} />
        </>
      ) : (
        <>
          {options.length === 0 ? (
            <TypographyP size="small" tone="subtle">
              <FormattedMessage {...messages.noDestinations} />
            </TypographyP>
          ) : (
            <OptionRow
              label={<FormattedMessage {...messages.moveTo} />}
              error={
                attempted && target === null
                  ? intl.formatMessage(messages.moveToRequired)
                  : undefined
              }
            >
              <PropertyMenu
                showCaret
                width="lg"
                name={intl.formatMessage(messages.moveTo)}
                icon={chosen ? placeIcon(chosen.value) : <CloudIcon />}
                empty={!chosen}
                value={chosen?.name ?? intl.formatMessage(messages.moveToPlaceholder)}
                searchPlaceholder={intl.formatMessage(messages.moveToPlaceholder)}
                disabled={isRunning}
                groups={[
                  {
                    id: "destinations",
                    options: options.map((option) => ({
                      value: option.value,
                      label: option.name,
                      description: option.publicBaseUrl,
                      icon: placeIcon(option.value),
                      checked: option.value === target,
                      onSelect: () => setTarget(option.value),
                    })),
                  },
                ]}
              />
            </OptionRow>
          )}
          {current.manifestUrl ? (
            <CopyField
              label={intl.formatMessage(messages.currentManifest)}
              value={current.manifestUrl}
            />
          ) : null}
          {chosen?.publicBaseUrl ? (
            <CopyField
              label={intl.formatMessage(messages.proposedManifest)}
              value={manifestUrlAt(chosen.publicBaseUrl, current.publicHash)}
            />
          ) : null}
          <AffectedExperiments impact={impact} renderExperimentLink={renderExperimentLink} />
        </>
      )}
    </FormDialog>
  );
}
