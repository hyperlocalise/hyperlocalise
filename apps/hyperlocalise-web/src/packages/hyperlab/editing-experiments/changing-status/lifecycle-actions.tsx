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
  ArchiveIcon,
  ArrowCounterClockwiseIcon,
  CalendarBlankIcon,
  PencilSimpleIcon,
  PlayIcon,
  StopCircleIcon,
  TrashIcon,
  type Icon,
} from "@phosphor-icons/react";
import { useState } from "react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { FailureNotice } from "@/components/ui/failure-notice";
import { useAction } from "@/hooks/use-action";
import { issuesFromError } from "@/packages/hyperlab/explaining-failures/request-error";
import type {
  HyperlabExperiment,
  HyperlabReadiness,
} from "@/packages/hyperlab/running-experiments/experiment";
import {
  ExperimentIssues,
  type RenderExperimentLink,
} from "@/packages/hyperlab/running-experiments/experiment-issues";
import {
  LIFECYCLE_ACTIONS,
  experimentState,
  type LifecycleAction,
} from "@/packages/hyperlab/running-experiments/experiment-state";
import { experimentWordsMessages } from "@/packages/hyperlab/running-experiments/experiment-words.messages";

import type { ExperimentChanges } from "../experiment-changes";
import { lifecycleActionsMessages as messages } from "./lifecycle-actions.messages";
import { formatTimeZone, formatTimestamp } from "@/lib/time-zone/format-timestamp";

const ACTIONS: Record<
  LifecycleAction,
  { button: MessageDescriptor; icon: Icon; title: MessageDescriptor; body: MessageDescriptor }
> = {
  activate: {
    button: experimentWordsMessages.start,
    icon: PlayIcon,
    title: messages.activateTitle,
    body: messages.activateBodyNow,
  },
  return_to_draft: {
    button: messages.actionReturnToDraft,
    icon: PencilSimpleIcon,
    title: messages.returnToDraftTitle,
    body: messages.returnToDraftBody,
  },
  end: {
    button: messages.actionEnd,
    icon: StopCircleIcon,
    title: messages.endTitle,
    body: messages.endBody,
  },
  archive: {
    button: messages.actionArchive,
    icon: ArchiveIcon,
    title: messages.archiveTitle,
    body: messages.archiveBody,
  },
  restore: {
    button: messages.actionRestore,
    icon: ArrowCounterClockwiseIcon,
    title: messages.restoreTitle,
    body: messages.restoreBody,
  },
  delete: {
    button: messages.delete,
    icon: TrashIcon,
    title: messages.deleteExperimentTitle,
    body: messages.deleteExperimentBody,
  },
};

const PRIMARY_ACTIONS: readonly LifecycleAction[] = ["activate", "restore"];

const DESTRUCTIVE_ACTIONS: readonly LifecycleAction[] = ["end", "delete"];

function ActionIcon({ icon: Icon }: { icon: Icon }) {
  return <Icon data-icon="inline-start" />;
}

export function HyperlabLifecycleActions({
  changes,
  experiment,
  readiness,
  versionCount,
  hasUnsavedChanges,
  onCheckReadiness,
  onChanged,
  onDeleted,
  renderIssueLink,
}: {
  changes: Pick<ExperimentChanges, "update" | "remove">;
  experiment: HyperlabExperiment;
  readiness: HyperlabReadiness | undefined;
  /** How many versions are deleted with it. */
  versionCount: number;
  hasUnsavedChanges: boolean;
  /** Asks again what stops it from running, before the dialog that starts it opens. */
  onCheckReadiness: () => void;
  onChanged: () => Promise<unknown>;
  onDeleted: () => void;
  renderIssueLink: RenderExperimentLink;
}) {
  const intl = useIntl();
  const done = useDoneMark();
  const [open, setOpen] = useState(false);
  // Kept while the dialog closes, so its text does not change on the way out.
  const [action, setAction] = useState<LifecycleAction>("activate");
  const startsLater = new Date(experiment.startAt).getTime() > Date.now();

  const change = useAction({
    run: async (next: LifecycleAction) => {
      if (next === "delete") {
        await changes.remove();
      } else if (next === "end") {
        await changes.update({ endAt: new Date().toISOString() });
      } else {
        await changes.update({
          status: next === "activate" ? "active" : next === "archive" ? "archived" : "draft",
        });
      }
    },
    onDone: async (_result, next) => {
      setOpen(false);
      if (next === "delete") {
        // oxlint-disable-next-line hyperlocalise/no-success-toast -- The page closes with it.
        toast.success(intl.formatMessage(messages.deleteSuccess));
        onDeleted();
        return;
      }
      await onChanged();
      done.show(
        intl.formatMessage(
          next === "archive"
            ? doneMarkMessages.archived
            : next === "restore"
              ? doneMarkMessages.restored
              : doneMarkMessages.updated,
        ),
      );
    },
  });

  // What the server just refused is newer than what the page loaded.
  const refused = issuesFromError(change.error);
  const known = action === "activate" ? (readiness?.issues ?? []) : [];
  const issues = refused.length > 0 ? refused : known;
  const isBlocked = issues.some((issue) => issue.blocking);
  const formatMoment = (iso: string) =>
    formatTimestamp(iso, {
      // In the experiment's own time zone, which is named after the end.
      formatDate: (at, options) =>
        // oxlint-disable-next-line hyperlocalise/one-date-look -- The shared function gives the options.
        intl.formatDate(at, { ...options, timeZone: experiment.timezone || "UTC" }),
    });
  const buttonMessage = (item: LifecycleAction) =>
    item === "activate" && startsLater ? experimentWordsMessages.schedule : ACTIONS[item].button;
  const buttonIcon = (item: LifecycleAction) =>
    item === "activate" && startsLater ? CalendarBlankIcon : ACTIONS[item].icon;
  const body =
    action === "activate" && startsLater ? messages.activateBodyLater : ACTIONS[action].body;

  return (
    <>
      {done.markAt()}
      {LIFECYCLE_ACTIONS[experimentState(experiment)].map((item) => (
        <Button
          key={item}
          type="button"
          variant={
            PRIMARY_ACTIONS.includes(item)
              ? "default"
              : DESTRUCTIVE_ACTIONS.includes(item)
                ? "destructive"
                : "secondary"
          }
          onClick={() => {
            change.clearError();
            if (item === "activate") {
              onCheckReadiness();
            }
            setAction(item);
            setOpen(true);
          }}
        >
          <ActionIcon icon={buttonIcon(item)} />
          <FormattedMessage {...buttonMessage(item)} />
        </Button>
      ))}
      <DeleteDialog
        open={open && action === "delete"}
        onOpenChange={setOpen}
        title={
          <FormattedMessage
            {...messages.deleteExperimentTitle}
            values={{ name: experiment.name }}
          />
        }
        description={
          <FormattedMessage {...messages.deleteExperimentBody} values={{ count: versionCount }} />
        }
        confirmLabel={<FormattedMessage {...messages.deleteExperiment} />}
        pending={change.isPending}
        failure={
          change.error ? (
            <FailureNotice
              title={intl.formatMessage(messages.deleteExperimentFailed, {
                name: experiment.name,
              })}
              reason={change.error.message}
            />
          ) : null
        }
        onConfirm={() => change.start("delete")}
      />
      <ConfirmDialog
        open={open && action !== "delete"}
        onOpenChange={setOpen}
        title={<FormattedMessage {...ACTIONS[action].title} />}
        description={
          <FormattedMessage
            {...body}
            values={{
              name: experiment.name,
              start: formatMoment(experiment.startAt),
              end: `${formatMoment(experiment.endAt)}, ${formatTimeZone(experiment.endAt, { locale: intl.locale, timeZone: experiment.timezone || "UTC" })}`,
            }}
          />
        }
        cancelLabel={<FormattedMessage {...messages.cancel} />}
        confirmLabel={<FormattedMessage {...buttonMessage(action)} />}
        icon={buttonIcon(action)}
        destructive={DESTRUCTIVE_ACTIONS.includes(action)}
        pending={change.isPending}
        confirmDisabled={isBlocked}
        warning={
          hasUnsavedChanges ? <FormattedMessage {...messages.unsavedDiscarded} /> : undefined
        }
        failure={
          change.error && refused.length === 0 ? (
            <FailureNotice
              title={intl.formatMessage(messages.lifecycleFailed)}
              reason={change.error.message}
              onDismiss={() => change.clearError()}
            />
          ) : null
        }
        onConfirm={() => change.start(action)}
      >
        {issues.length > 0 ? (
          <ExperimentIssues renderExperimentLink={renderIssueLink} issues={issues} />
        ) : null}
      </ConfirmDialog>
    </>
  );
}
