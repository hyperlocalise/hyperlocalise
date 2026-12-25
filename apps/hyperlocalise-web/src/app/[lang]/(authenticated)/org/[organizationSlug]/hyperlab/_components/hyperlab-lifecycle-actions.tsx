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
import { useState } from "react";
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
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";
import { toast } from "sonner";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";

import { FailureNotice } from "@/components/ui/failure-notice";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Button } from "@/components/ui/button";

import {
  hyperlabQueryKeys,
  readHyperlabJson,
  useHyperlabClient,
  type HyperlabExperiment,
  type HyperlabReadiness,
} from "./hyperlab-api";
import { hyperlabMessages as sharedMessages } from "./hyperlab.messages";
import { hyperlabExperimentMessages as messages } from "./hyperlab-experiment.messages";
import {
  LIFECYCLE_ACTIONS,
  experimentState,
  type LifecycleAction,
} from "@/packages/hyperlab/running-experiments/experiment-state";
import { HyperlabIssues, issuesFromError } from "./hyperlab-issues";

const ACTIONS: Record<
  LifecycleAction,
  { button: MessageDescriptor; icon: Icon; title: MessageDescriptor; body: MessageDescriptor }
> = {
  activate: {
    button: messages.start,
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
    button: sharedMessages.delete,
    icon: TrashIcon,
    title: sharedMessages.deleteExperimentTitle,
    body: sharedMessages.deleteExperimentBody,
  },
};

const PRIMARY_ACTIONS: readonly LifecycleAction[] = ["activate", "restore"];
const DESTRUCTIVE_ACTIONS: readonly LifecycleAction[] = ["end", "delete"];

function ActionIcon({ icon: Icon }: { icon: Icon }) {
  return <Icon data-icon="inline-start" />;
}

export function HyperlabLifecycleActions({
  organizationSlug,
  experiment,
  readiness,
  versionCount,
  hasUnsavedChanges,
  onChanged,
  onDeleted,
}: {
  organizationSlug: string;
  experiment: HyperlabExperiment;
  readiness: HyperlabReadiness | undefined;
  /** How many versions are deleted with it. */
  versionCount: number;
  hasUnsavedChanges: boolean;
  onChanged: () => Promise<void>;
  onDeleted: () => void;
}) {
  const intl = useIntl();
  const client = useHyperlabClient();
  const queryClient = useQueryClient();
  const done = useDoneMark();
  const [open, setOpen] = useState(false);
  // Kept while the dialog closes, so its text does not change on the way out.
  const [action, setAction] = useState<LifecycleAction>("activate");
  const param = { organizationSlug, experimentId: experiment.id };
  const startsLater = new Date(experiment.startAt).getTime() > Date.now();

  const change = useMutation({
    mutationFn: async (next: LifecycleAction) => {
      const resource = client.experiments[":experimentId"];
      if (next === "delete") {
        const response = await resource.$delete({ param });
        if (!response.ok) {
          await readHyperlabJson(response, "");
        }
        return;
      }
      const json =
        next === "end"
          ? { endAt: new Date().toISOString() }
          : {
              status: next === "activate" ? "active" : next === "archive" ? "archived" : "draft",
            };
      await readHyperlabJson(await resource.$put({ param, json }), "");
    },
    onSuccess: async (_result, next) => {
      setOpen(false);
      void queryClient.invalidateQueries({
        queryKey: hyperlabQueryKeys.experiments(organizationSlug),
      });
      if (next === "delete") {
        // oxlint-disable-next-line hyperlocalise/no-success-toast -- The page closes with it.
        toast.success(intl.formatMessage(sharedMessages.deleteSuccess));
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
    intl.formatDate(iso, {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: experiment.timezone || "UTC",
    });
  const buttonMessage = (item: LifecycleAction) =>
    item === "activate" && startsLater ? messages.schedule : ACTIONS[item].button;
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
            change.reset();
            if (item === "activate") {
              void queryClient.invalidateQueries({
                queryKey: hyperlabQueryKeys.readiness(organizationSlug, experiment.id),
              });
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
            {...sharedMessages.deleteExperimentTitle}
            values={{ name: experiment.name }}
          />
        }
        description={
          <FormattedMessage
            {...sharedMessages.deleteExperimentBody}
            values={{ count: versionCount }}
          />
        }
        confirmLabel={<FormattedMessage {...sharedMessages.deleteExperiment} />}
        pending={change.isPending}
        failure={
          change.isError ? (
            <FailureNotice
              title={intl.formatMessage(sharedMessages.deleteExperimentFailed, {
                name: experiment.name,
              })}
              reason={change.error.message}
            />
          ) : null
        }
        onConfirm={() => change.mutate("delete")}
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
              end: formatMoment(experiment.endAt),
            }}
          />
        }
        cancelLabel={<FormattedMessage {...sharedMessages.cancel} />}
        confirmLabel={<FormattedMessage {...buttonMessage(action)} />}
        icon={buttonIcon(action)}
        destructive={DESTRUCTIVE_ACTIONS.includes(action)}
        pending={change.isPending}
        confirmDisabled={isBlocked}
        warning={
          hasUnsavedChanges ? <FormattedMessage {...messages.unsavedDiscarded} /> : undefined
        }
        failure={
          change.isError && refused.length === 0 ? (
            <FailureNotice
              title={intl.formatMessage(messages.lifecycleFailed)}
              reason={change.error.message}
              onDismiss={() => change.reset()}
            />
          ) : null
        }
        onConfirm={() => change.mutate(action)}
      >
        {issues.length > 0 ? (
          <HyperlabIssues organizationSlug={organizationSlug} issues={issues} />
        ) : null}
      </ConfirmDialog>
    </>
  );
}
