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
import { WarningIcon } from "@phosphor-icons/react";
import { FormattedMessage, type MessageDescriptor } from "react-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Rows } from "@/components/ui/layout/rows";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Title } from "@/components/ui/typography";
import { SaveErrorAlert } from "@/packages/hyperlab/explaining-failures/save-error-alert";
import { experimentState } from "@/packages/hyperlab/running-experiments/experiment-state";
import { ExperimentList } from "@/packages/hyperlab/tracking-usage/experiment-list";
import {
  usageFromError,
  type HyperlabUsageExperiment,
  type RenderUsageLink,
} from "@/packages/hyperlab/tracking-usage/usage";
import { flagPageMessages } from "@/packages/hyperlab/editing-flags/flag-page.messages";

import { summarizeCriterion } from "../audience-criterion";
import { audiencePageMessages } from "../audience-page.messages";
import { audienceReviewDialogMessages as messages } from "./audience-review-dialog.messages";

/** What a save changes, and where, before it changes it. */
export function AudienceReviewDialog({
  renderExperimentLink,
  name,
  current,
  proposed,
  experiments,
  isPending,
  error,
  onCancel,
  onConfirm,
}: {
  renderExperimentLink: RenderUsageLink;
  name: string;
  current: unknown;
  proposed: unknown;
  experiments: readonly HyperlabUsageExperiment[];
  isPending: boolean;
  error: Error | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const groups: { title: MessageDescriptor; experiments: HyperlabUsageExperiment[] }[] = [
    { title: messages.confirmRunning, states: ["running"] },
    { title: messages.confirmLater, states: ["scheduled", "draft"] },
    { title: messages.confirmPast, states: ["ended", "archived"] },
  ].map(({ title, states }) => ({
    title,
    experiments: experiments.filter((experiment) => states.includes(experimentState(experiment))),
  }));

  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => !open && onCancel()}
      title={<FormattedMessage {...messages.confirmTitle} values={{ name }} />}
      description={<FormattedMessage {...messages.confirmDescription} />}
      confirmLabel={<FormattedMessage {...messages.confirmButton} />}
      cancelLabel={<FormattedMessage {...flagPageMessages.cancel} />}
      pending={isPending}
      failure={
        !error ? null : usageFromError(error) ? (
          <Alert intent="warning" announce="urgent">
            <WarningIcon weight="fill" />
            <AlertDescription>
              <FormattedMessage {...messages.usageChanged} />
            </AlertDescription>
          </Alert>
        ) : (
          <SaveErrorAlert error={error} />
        )
      }
      onConfirm={onConfirm}
    >
      <dl className="grid gap-3 rounded-lg border border-border p-3 text-sm sm:grid-cols-2">
        {(
          [
            [messages.currentRules, current],
            [messages.proposedRules, proposed],
          ] as const
        ).map(([label, criterion]) => (
          <Rows key={label.defaultMessage} spacing="0.5u" minWidth="0">
            <dt className="text-xs text-muted-foreground">
              <FormattedMessage {...label} />
            </dt>
            <dd className="wrap-anywhere">
              {summarizeCriterion(criterion) || (
                <FormattedMessage {...audiencePageMessages.everyone} />
              )}
            </dd>
          </Rows>
        ))}
      </dl>
      <ScrollArea maxHeight="medium">
        <Rows spacing="2u">
          {groups.map((group) =>
            group.experiments.length > 0 ? (
              <Rows key={group.title.defaultMessage as string} spacing="1u">
                <Title tagName="h3" typographyRole="row-title">
                  <FormattedMessage {...group.title} />
                </Title>
                <ExperimentList
                  renderExperimentLink={renderExperimentLink}
                  experiments={group.experiments}
                />
              </Rows>
            ) : null,
          )}
        </Rows>
      </ScrollArea>
    </ConfirmDialog>
  );
}
