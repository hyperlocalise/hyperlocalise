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
import type { ReactNode } from "react";
import { useIntl } from "react-intl";
import { DownloadSimpleIcon } from "@phosphor-icons/react";

import { FormDialog } from "@/components/ui/form-dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { StatusBadge } from "@/components/ui/status-badge";

import { contentEditorIngestButtonMessages as messages } from "./ingest.messages";

export type ContentEditorIngestCandidate = {
  automationId: string;
  name: string;
  runInProgress: boolean;
};

/** Picks which automation ingests, when several read from the same tool. */
export function ContentEditorChooseIngestDialog({
  open,
  onOpenChange,
  automations,
  icon,
  chosenId,
  onChoose,
  pending,
  failure,
  onIngest,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  automations: readonly ContentEditorIngestCandidate[];
  /** The logo of the tool. */
  icon: ReactNode;
  chosenId: string | null;
  onChoose: (automationId: string) => void;
  pending: boolean;
  failure: ReactNode;
  onIngest: (automationId: string) => void;
}) {
  const intl = useIntl();

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title={intl.formatMessage(messages.chooseAutomationTitle)}
      description={intl.formatMessage(messages.chooseAutomationDescription)}
      showDescription
      failure={failure}
      submitLabel={intl.formatMessage(messages.ingestButton)}
      submitIcon={<DownloadSimpleIcon data-icon="inline-start" />}
      submitDisabled={chosenId === null}
      pending={pending}
      onSubmit={() => {
        if (chosenId !== null) onIngest(chosenId);
      }}
    >
      <RadioGroup
        variant="menu"
        aria-label={intl.formatMessage(messages.chooseAutomationTitle)}
        value={chosenId}
        disabled={pending}
        onValueChange={onChoose}
      >
        {automations.map((candidate) => (
          <RadioGroupItem
            key={candidate.automationId}
            value={candidate.automationId}
            icon={icon}
            disabled={candidate.runInProgress}
            trailing={
              candidate.runInProgress ? (
                <StatusBadge status="running">
                  {intl.formatMessage(messages.automationRunning)}
                </StatusBadge>
              ) : null
            }
          >
            {candidate.name}
          </RadioGroupItem>
        ))}
      </RadioGroup>
    </FormDialog>
  );
}
