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
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";
import { toast } from "sonner";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";

import { FailureNotice } from "@/components/ui/failure-notice";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { TypographyP } from "@/components/ui/typography";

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
} from "./hyperlab-experiment-state";
import { HyperlabIssues, issuesFromError } from "./hyperlab-issues";

const ACTIONS: Record<
  LifecycleAction,
  { button: MessageDescriptor; title: MessageDescriptor; body: MessageDescriptor }
> = {
  activate: {
    button: messages.start,
    title: messages.activateTitle,
    body: messages.activateBodyNow,
  },
  return_to_draft: {
    button: messages.actionReturnToDraft,
    title: messages.returnToDraftTitle,
    body: messages.returnToDraftBody,
  },
  end: { button: messages.actionEnd, title: messages.endTitle, body: messages.endBody },
  archive: {
    button: messages.actionArchive,
    title: messages.archiveTitle,
    body: messages.archiveBody,
  },
  restore: {
    button: messages.actionRestore,
    title: messages.restoreTitle,
    body: messages.restoreBody,
  },
  delete: {
    button: sharedMessages.delete,
    title: sharedMessages.deleteExperimentTitle,
    body: sharedMessages.deleteExperimentBody,
  },
};

const PRIMARY_ACTIONS: readonly LifecycleAction[] = ["activate", "restore"];
const DESTRUCTIVE_ACTIONS: readonly LifecycleAction[] = ["end", "delete"];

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
        // The experiment's page is about to close.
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
      <AlertDialog
        open={open && action !== "delete"}
        onOpenChange={(next) => {
          if (!change.isPending) {
            setOpen(next);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <FormattedMessage {...ACTIONS[action].title} />
            </AlertDialogTitle>
            <AlertDialogDescription>
              <FormattedMessage
                {...body}
                values={{
                  name: experiment.name,
                  start: formatMoment(experiment.startAt),
                  end: formatMoment(experiment.endAt),
                }}
              />
            </AlertDialogDescription>
          </AlertDialogHeader>
          <HyperlabIssues organizationSlug={organizationSlug} issues={issues} />
          {hasUnsavedChanges ? (
            <TypographyP size="small" tone="critical">
              <FormattedMessage {...messages.unsavedDiscarded} />
            </TypographyP>
          ) : null}
          {change.isError && refused.length === 0 ? (
            <FailureNotice
              title={intl.formatMessage(messages.lifecycleFailed)}
              reason={change.error.message}
              onDismiss={() => change.reset()}
            />
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={change.isPending}>
              <FormattedMessage {...sharedMessages.cancel} />
            </AlertDialogCancel>
            <Button
              type="button"
              variant={DESTRUCTIVE_ACTIONS.includes(action) ? "destructive" : "default"}
              onClick={() => change.mutate(action)}
              pending={change.isPending}
              disabled={isBlocked}
            >
              <FormattedMessage {...buttonMessage(action)} />
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
