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
import { FailureNotice } from "@/components/ui/failure-notice";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { FlaskIcon, TrashIcon } from "@phosphor-icons/react";
import { useMutation } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { buildHyperlabPath } from "@/components/app-shell/navigation-config";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { ProjectsIcon } from "@/components/ui/app-icons";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { List, ListItem } from "@/components/ui/list";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Text, TypographyP } from "@/components/ui/typography";

import {
  HyperlabRequestError,
  type HyperlabUsage,
  type HyperlabUsageExperiment,
} from "./hyperlab-api";
import { hyperlabLibraryMessages as messages } from "./hyperlab-library.messages";
import { HyperlabStatusBadge } from "@/packages/hyperlab/running-experiments/status-badge";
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

/** Experiments in a dialog, each with its state, the variants it is about, and its projects. */
export function ExperimentList({
  organizationSlug,
  experiments,
}: {
  organizationSlug: string;
  experiments: readonly HyperlabUsageExperiment[];
}) {
  const intl = useIntl();
  return (
    <List spacing="1.5u" size="small">
      {experiments.map((experiment) => {
        const variants = experiment.wholeExperiment
          ? []
          : experiment.variants.map((variant) => variant.key);
        return (
          <ListItem key={experiment.id}>
            <Row spacing="1u" alignY="start">
              <FlaskIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-subtle-foreground" />
              <Rows spacing="0.25u" minWidth="0">
                <Row
                  spacing="1u"
                  spacingY="0.25u"
                  alignY="center"
                  wrap="wrap"
                  constrainChildren={false}
                  width="auto"
                >
                  <ExperimentLink organizationSlug={organizationSlug} experiment={experiment} />
                  <HyperlabStatusBadge experiment={experiment} />
                </Row>
                {variants.length > 0 ? (
                  <Text tagName="span" size="xsmall" tone="subtle" breakBehavior="anywhere">
                    {intl.formatList(variants, { type: "unit" })}
                  </Text>
                ) : null}
                <Row spacing="0.5u" alignY="start">
                  <ProjectsIcon
                    aria-hidden
                    className="mt-px size-3.5 shrink-0 text-subtle-foreground"
                  />
                  <Text tagName="span" size="xsmall" tone="subtle" breakBehavior="anywhere">
                    <ExperimentProjects experiment={experiment} />
                  </Text>
                </Row>
              </Rows>
            </Row>
          </ListItem>
        );
      })}
    </List>
  );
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
  return requestErrorReason(error) ?? fallback;
}

/** The same as `RequestErrorText`, for a `FailureNotice`. Null when the API could not answer. */
export function requestErrorReason(error: Error) {
  return error instanceof HyperlabRequestError && error.status < 500 ? error.message : null;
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
      // oxlint-disable-next-line hyperlocalise/no-success-toast -- The page closes with it.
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
      <ConfirmDialog
        open={open && inUse}
        onOpenChange={setOpen}
        title={<FormattedMessage {...messages.blockedTitle} values={{ name }} />}
        description={
          <FormattedMessage {...(isAudience ? messages.blockedAudience : messages.blockedFlag)} />
        }
        confirmLabel={buttonLabel}
        cancelLabel={<FormattedMessage {...messages.close} />}
        insteadOfConfirm={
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
        }
        onConfirm={() => undefined}
      >
        <ScrollArea maxHeight="medium" frame="outline">
          <Box padding="1.5u">
            <ExperimentList organizationSlug={organizationSlug} experiments={usage.experiments} />
          </Box>
        </ScrollArea>
      </ConfirmDialog>
      <DeleteDialog
        open={open && !inUse}
        onOpenChange={setOpen}
        title={<FormattedMessage {...messages.deleteTitle} values={{ name }} />}
        description={
          <FormattedMessage
            {...(kind === "config"
              ? messages.deleteConfigBody
              : isAudience
                ? messages.deleteAudienceBody
                : messages.deleteFlagBody)}
          />
        }
        confirmLabel={buttonLabel}
        pending={deleteMutation.isPending}
        failure={
          deleteMutation.isError && !inUse ? (
            <FailureNotice
              title={intl.formatMessage(messages.deleteFailedTitle, { name })}
              reason={
                requestErrorReason(deleteMutation.error) ??
                intl.formatMessage(messages.deleteFailed)
              }
            />
          ) : null
        }
        onConfirm={() => deleteMutation.mutate()}
      />
    </Box>
  );
}
