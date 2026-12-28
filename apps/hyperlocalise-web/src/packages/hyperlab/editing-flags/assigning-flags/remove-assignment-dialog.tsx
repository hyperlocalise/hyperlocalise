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
import { FormattedMessage } from "react-intl";

import { DeleteDialog } from "@/components/ui/delete-dialog";
import { useAction } from "@/hooks/use-action";
import type { RenderExperimentLink } from "@/packages/hyperlab/running-experiments/experiment-issues";
import { experimentState } from "@/packages/hyperlab/running-experiments/experiment-state";

import type { HyperlabFlag } from "../flag";
import { AssignmentError } from "./assignment-error";
import type { AssignmentTarget } from "./assignment-targets";
import { removeAssignmentDialogMessages as messages } from "./remove-assignment-dialog.messages";

export function RemoveAssignmentDialog({
  flag,
  target: { experiment, variant },
  onRemove,
  onReload,
  onClose,
  onRemoved,
  renderIssueLink,
}: {
  flag: HyperlabFlag;
  target: AssignmentTarget;
  onRemove: (assignmentId: string) => Promise<unknown>;
  onReload: (experimentId: string) => Promise<unknown>;
  onClose: () => void;
  /** Runs before the list is fetched again, so that the row keeps its place. */
  onRemoved: () => void;
  renderIssueLink: RenderExperimentLink;
}) {
  const removal = useAction({
    run: () => onRemove(variant.assignmentId ?? ""),
    onDone: async (_result, _input: void) => {
      onRemoved();
      onClose();
      await onReload(experiment.id);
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
      pending={removal.isPending}
      failure={
        removal.error ? (
          <AssignmentError renderIssueLink={renderIssueLink} error={removal.error} />
        ) : null
      }
      onConfirm={() => removal.start()}
    />
  );
}
