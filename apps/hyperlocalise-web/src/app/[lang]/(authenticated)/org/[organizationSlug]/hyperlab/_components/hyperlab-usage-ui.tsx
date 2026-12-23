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
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { TrashIcon } from "@phosphor-icons/react";
import { useMutation } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { buildHyperlabPath } from "@/components/app-shell/navigation-config";
import { Row } from "@/components/ui/layout/row";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { Box } from "@/components/ui/layout/box";
import { Text, TypographyP } from "@/components/ui/typography";

import {
  HyperlabRequestError,
  type HyperlabUsage,
  type HyperlabUsageExperiment,
} from "./hyperlab-api";
import { hyperlabLibraryMessages as messages } from "./hyperlab-library.messages";
import { HyperlabStatusBadge } from "./hyperlab-status-badge";
import { HyperlabTable, HyperlabTableCell, HyperlabTableRow } from "./hyperlab-ui";
import { usageFromError } from "./hyperlab-usage";

export function ExperimentLink({
  organizationSlug,
  experiment,
}: {
  organizationSlug: string;
  experiment: { id: string; name: string };
}) {
  return (
    <Link
      href={buildHyperlabPath(organizationSlug, `experiments/${encodeURIComponent(experiment.id)}`)}
      className="font-medium break-words underline-offset-4 hover:underline"
    >
      {experiment.name}
    </Link>
  );
}

export function ExperimentProjects({ experiment }: { experiment: HyperlabUsageExperiment }) {
  const intl = useIntl();
  const names = [
    ...experiment.projects.map((project) => project.name),
    ...(experiment.hiddenProjectCount > 0
      ? [intl.formatMessage(messages.hiddenProjects, { count: experiment.hiddenProjectCount })]
      : []),
  ];
  return names.length > 0
    ? intl.formatList(names, { type: "unit" })
    : intl.formatMessage(messages.noProject);
}

/** The experiments that use a shared audience, across every project. */
export function AudienceUsageTable({
  organizationSlug,
  experiments,
}: {
  organizationSlug: string;
  experiments: readonly HyperlabUsageExperiment[];
}) {
  const intl = useIntl();
  return (
    <HyperlabTable
      headers={[
        <FormattedMessage key="experiment" {...messages.columnExperiment} />,
        <FormattedMessage key="variants" {...messages.columnVariants} />,
        <FormattedMessage key="project" {...messages.columnProject} />,
        <FormattedMessage key="status" {...messages.columnStatus} />,
      ]}
    >
      {experiments.map((experiment) => (
        <HyperlabTableRow key={experiment.id}>
          <HyperlabTableCell>
            <ExperimentLink organizationSlug={organizationSlug} experiment={experiment} />
          </HyperlabTableCell>
          <HyperlabTableCell>
            {experiment.wholeExperiment ? (
              <FormattedMessage {...messages.wholeExperiment} />
            ) : (
              <Text tagName="span" breakBehavior="word" size="inherit">
                {intl.formatList(
                  experiment.variants.map((variant) => variant.key),
                  { type: "unit" },
                )}
              </Text>
            )}
          </HyperlabTableCell>
          <HyperlabTableCell>
            <ExperimentProjects experiment={experiment} />
          </HyperlabTableCell>
          <HyperlabTableCell>
            <HyperlabStatusBadge experiment={experiment} />
          </HyperlabTableCell>
        </HyperlabTableRow>
      ))}
    </HyperlabTable>
  );
}

/** Why a save failed. What was entered stays in the form. */
export function SaveErrorAlert({ error }: { error: Error }) {
  return (
    <Alert variant="destructive" announce="urgent">
      <AlertTitle>
        <FormattedMessage {...messages.saveFailedTitle} />
      </AlertTitle>
      <AlertDescription>
        <RequestErrorText error={error} fallback={<FormattedMessage {...messages.saveFailed} />} />
      </AlertDescription>
    </Alert>
  );
}

/** The API's reason for refusing, or the fallback when the API could not answer. */
export function RequestErrorText({ error, fallback }: { error: Error; fallback: ReactNode }) {
  return error instanceof HyperlabRequestError && error.status < 500 ? error.message : fallback;
}

/**
 * Deletes a shared item, or shows what still uses it. The server decides: an experiment may have
 * started using the item since the page loaded, and its answer then carries the new usage.
 */
export function DeleteSharedItem({
  organizationSlug,
  kind,
  name,
  usage,
  request,
  onUsage,
  onReview,
  onDeleted,
}: {
  organizationSlug: string;
  kind: "audience" | "flag" | "config";
  name: string;
  usage: HyperlabUsage;
  /** Sends the delete, and throws when it was refused. */
  request: () => Promise<void>;
  onUsage: (usage: HyperlabUsage) => void;
  onReview?: () => void;
  onDeleted: () => void;
}) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const inUse = usage.experiments.length > 0;
  const deleteMutation = useMutation({
    mutationFn: request,
    onSuccess: () => {
      toast.success(intl.formatMessage(messages.deleted, { name }));
      onDeleted();
    },
    onError: (error) => {
      const current = usageFromError(error);
      if (current) {
        onUsage(current);
      }
    },
  });
  const isAudience = kind === "audience";
  const buttonLabel = (
    <FormattedMessage {...(isAudience ? messages.deleteAudience : messages.deleteFlag)} />
  );

  return (
    <Box
      tagName="section"
      display="flex"
      flexWrap="wrap"
      alignY="center"
      alignX="spaceBetween"
      spacing="1.5u"
      border="top"
      paddingTop="2u"
    >
      <TypographyP size="small" tone="subtle">
        <FormattedMessage
          {...(kind === "config"
            ? messages.deleteConfigHint
            : isAudience
              ? inUse
                ? messages.deleteAudienceUsed
                : messages.deleteUnusedAudience
              : inUse
                ? messages.deleteFlagUsed
                : messages.deleteUnusedFlag)}
        />
      </TypographyP>
      <Button
        type="button"
        size="sm"
        variant="outline"
        tone="critical"
        onClick={() => {
          deleteMutation.reset();
          setOpen(true);
        }}
      >
        <TrashIcon data-icon="inline-start" />
        {buttonLabel}
      </Button>
      <AlertDialog open={open} onOpenChange={(next) => !deleteMutation.isPending && setOpen(next)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <FormattedMessage
                {...(inUse ? messages.blockedTitle : messages.deleteTitle)}
                values={{ name }}
              />
            </AlertDialogTitle>
            <AlertDialogDescription>
              <FormattedMessage
                {...(inUse
                  ? isAudience
                    ? messages.blockedAudience
                    : messages.blockedFlag
                  : kind === "config"
                    ? messages.deleteConfigBody
                    : isAudience
                      ? messages.deleteAudienceBody
                      : messages.deleteFlagBody)}
              />
            </AlertDialogDescription>
          </AlertDialogHeader>
          {inUse ? (
            <ScrollArea maxHeight="medium" frame="outline">
              <ul className="flex flex-col gap-2 p-3 text-sm">
                {usage.experiments.map((experiment) => (
                  <Row
                    tagName="li"
                    key={experiment.id}
                    spacing="1u"
                    spacingY="0.5u"
                    alignY="center"
                    wrap="wrap"
                    constrainChildren={false}
                    width="auto"
                  >
                    <ExperimentLink organizationSlug={organizationSlug} experiment={experiment} />
                    <HyperlabStatusBadge experiment={experiment} />
                    {experiment.wholeExperiment || experiment.variants.length === 0 ? null : (
                      <span className="w-full text-xs break-words text-subtle-foreground">
                        {intl.formatList(
                          experiment.variants.map((variant) => variant.key),
                          { type: "unit" },
                        )}
                      </span>
                    )}
                  </Row>
                ))}
              </ul>
            </ScrollArea>
          ) : deleteMutation.isError ? (
            <Alert variant="destructive" announce="urgent">
              <AlertTitle>
                <FormattedMessage {...messages.deleteFailedTitle} />
              </AlertTitle>
              <AlertDescription>
                <RequestErrorText
                  error={deleteMutation.error}
                  fallback={<FormattedMessage {...messages.deleteFailed} />}
                />
              </AlertDescription>
            </Alert>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteMutation.isPending}>
              <FormattedMessage {...(inUse ? messages.close : messages.cancel)} />
            </AlertDialogCancel>
            {inUse ? (
              onReview ? (
                <Button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onReview();
                  }}
                >
                  <FormattedMessage {...messages.reviewAssignments} />
                </Button>
              ) : null
            ) : (
              <Button
                type="button"
                variant="destructive"
                pending={deleteMutation.isPending}
                pendingLabel={<FormattedMessage {...messages.deleting} />}
                onClick={() => deleteMutation.mutate()}
              >
                {buttonLabel}
              </Button>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Box>
  );
}
