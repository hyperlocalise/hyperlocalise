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
import { List } from "@/components/ui/list";
import Link from "next/link";
import { createElement, useState, type ReactNode } from "react";
import { ArrowClockwiseIcon } from "@phosphor-icons/react";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { FormattedMessage, useIntl } from "react-intl";

import { MarkdownPreview } from "@/packages/editing-markdown/markdown-content";
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, TypographyH2 } from "@/components/ui/typography";
import { agentRunHasReviewableProposals } from "@/lib/providers/agent-runs/agent-run-proposals";
import type { JobProviderActionId } from "@/lib/providers/jobs/job-provider-actions";
import { getTmsProviderBranding } from "@/lib/providers/shared/tms-provider-branding";

import {
  countGlossaryMatchesInUsage,
  parseGlossaryUsageFromOutputSummary,
} from "@/lib/translation/agent-run-glossary";
import {
  countTranslationMemoryMatchesInUsage,
  parseTranslationMemoryUsageFromOutputSummary,
} from "@/lib/translation/agent-run-translation-memory";

import {
  formatLocaleList,
  getCrowdinLanguageLabel,
  getCrowdinTargetLocales,
  getProviderPayloadString,
} from "../../../../../jobs/_components/provider-crowdin-job-display";

import {
  formatJobDetailDate,
  type AgentRunRecord,
  type ProviderActionAvailability,
  type ProviderBackedJobFields,
} from "./job-detail-types";
import { jobProviderDetailSectionViewMessages as messages } from "./job-provider-detail-section-view.messages";

export type JobProviderExternalLinkRenderer = (props: { href: string; label: string }) => ReactNode;

export type JobProviderSourceFilesRenderer = (props: {
  job: ProviderBackedJobFields;
  organizationSlug: string;
  projectId: string;
}) => ReactNode;

export type JobProviderDiffReviewRenderer = (props: {
  agentRuns?: AgentRunRecord[];
  agentRunsLoading: boolean;
  jobId: string;
  organizationSlug: string;
}) => ReactNode;

function DetailRow({ label, value }: { label: string; value: ReactNode }) {
  const intl = useIntl();

  return (
    <div className="grid gap-1 py-3 sm:grid-cols-[12rem_minmax(0,1fr)] sm:gap-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="min-w-0 wrap-break-word text-sm text-subtle-foreground">
        {value ?? intl.formatMessage(messages.emptyValue)}
      </dd>
    </div>
  );
}

const toolbarHiddenProviderActions = new Set<JobProviderActionId>([
  "translate_with_agent",
  "leave_provider_comment",
]);

function actionIcon(actionId: JobProviderActionId) {
  switch (actionId) {
    case "push_approved_changes":
      return ArrowClockwiseIcon;
    default:
      return UnicornIcon;
  }
}

function agentRunTone(status: AgentRunRecord["status"]) {
  switch (status) {
    case "succeeded":
      return "success";
    case "failed":
      return "destructive";
    case "queued":
      return "warning";
    default:
      return "info";
  }
}

function defaultRenderExternalLink({
  href,
  label,
}: Parameters<JobProviderExternalLinkRenderer>[0]) {
  return (
    <Link
      href={href}
      target="_blank"
      rel="noreferrer"
      className="text-foreground underline decoration-border underline-offset-4 hover:decoration-muted-foreground"
    >
      {label}
    </Link>
  );
}

export function JobProviderDetailSectionView({
  agentRuns,
  agentRunsError,
  agentRunsLoading = false,
  job,
  jobId,
  onStartAgentRun,
  organizationSlug,
  pendingActionId,
  projectId,
  renderDiffReview,
  renderExternalLink = defaultRenderExternalLink,
  renderSourceFiles,
  showAgentActions = true,
  showProviderMetadata = true,
}: {
  agentRuns?: AgentRunRecord[];
  agentRunsError?: unknown;
  agentRunsLoading?: boolean;
  job: ProviderBackedJobFields;
  jobId: string;
  onStartAgentRun?: (actionId: JobProviderActionId) => void;
  organizationSlug: string;
  pendingActionId?: JobProviderActionId | null;
  projectId: string | null;
  renderDiffReview?: JobProviderDiffReviewRenderer;
  renderExternalLink?: JobProviderExternalLinkRenderer;
  renderSourceFiles?: JobProviderSourceFilesRenderer;
  showAgentActions?: boolean;
  showProviderMetadata?: boolean;
}) {
  const intl = useIntl();
  const visibleActions = (job.providerActions ?? []).filter(
    (action) => action.visible && !toolbarHiddenProviderActions.has(action.id),
  );
  const crowdinDescription =
    getProviderPayloadString(job.externalProviderPayload, "description")?.trim() ?? "";
  const [sourceFilesExpanded, setSourceFilesExpanded] = useState(false);

  return (
    <>
      {showProviderMetadata ? (
        <Box
          display="flex"
          flexDirection="column"
          spacing="1.5u"
          tagName="section"
          borderRadius="medium"
          border="standard"
          background="muted"
          padding="2.5u"
        >
          <Row
            spacing="1.5u"
            alignX="spaceBetween"
            alignY="center"
            wrap="wrap"
            constrainChildren={false}
          >
            <TypographyH2 className="font-heading md:text-lg" weight="medium" tone="content">
              <FormattedMessage {...messages.providerDetailsHeading} />
            </TypographyH2>
            <Badge variant="outline" capitalization="capitalize">
              {job.externalProviderKind}
            </Badge>
          </Row>
          <dl className="divide-y divide-border">
            <DetailRow
              label={intl.formatMessage(messages.labelProviderTitle)}
              value={job.externalTitle}
            />
            <DetailRow
              label={intl.formatMessage(messages.labelProviderStatus)}
              value={job.externalStatus}
            />
            {job.externalProviderKind === "crowdin" ? (
              <>
                <DetailRow
                  label={intl.formatMessage(messages.labelLanguage)}
                  value={
                    getCrowdinLanguageLabel(job.externalProviderPayload) ??
                    intl.formatMessage(messages.emptyValue)
                  }
                />
                <DetailRow
                  label={intl.formatMessage(messages.labelTargetLocales)}
                  value={formatLocaleList(
                    getCrowdinTargetLocales(
                      job.externalProviderPayload,
                      job.externalTargetLocales ?? [],
                    ),
                  )}
                />
                <div className="grid gap-1 py-3 sm:grid-cols-[12rem_minmax(0,1fr)] sm:gap-4">
                  <dt className="text-sm text-muted-foreground">
                    <FormattedMessage {...messages.labelDescription} />
                  </dt>
                  <dd className="min-w-0 text-sm text-subtle-foreground">
                    {crowdinDescription ? (
                      <MarkdownPreview
                        value={crowdinDescription}
                        className="border-border bg-transparent"
                      />
                    ) : (
                      intl.formatMessage(messages.emptyValue)
                    )}
                  </dd>
                </div>
              </>
            ) : (
              <DetailRow
                label={intl.formatMessage(messages.labelTargetLocales)}
                value={job.externalTargetLocales?.join(", ")}
              />
            )}
            <DetailRow
              label={intl.formatMessage(messages.labelAssignees)}
              value={job.externalAssignedUsers?.join(", ")}
            />
            <DetailRow
              label={intl.formatMessage(messages.labelDeadline)}
              value={formatJobDetailDate(job.externalDueDate, intl)}
            />
            <DetailRow
              label={intl.formatMessage(messages.labelExternalJobId)}
              value={job.externalJobId}
            />
            <DetailRow
              label={intl.formatMessage(messages.labelExternalTaskId)}
              value={job.externalTaskId}
            />
            <DetailRow
              label={intl.formatMessage(messages.labelProviderLink)}
              value={
                job.externalUrl
                  ? renderExternalLink({
                      href: job.externalUrl,
                      label: intl.formatMessage(messages.openInProvider, {
                        providerKind: getTmsProviderBranding(job.externalProviderKind).name,
                      }),
                    })
                  : intl.formatMessage(messages.emptyValue)
              }
            />
            <DetailRow label={intl.formatMessage(messages.labelRawError)} value={job.lastError} />
          </dl>
        </Box>
      ) : null}

      {projectId && renderSourceFiles ? (
        <Box
          tagName="section"
          borderRadius="medium"
          border="standard"
          background="muted"
          padding="2.5u"
        >
          <Row
            spacing="1.5u"
            alignX="spaceBetween"
            alignY="center"
            wrap="wrap"
            constrainChildren={false}
          >
            <TypographyH2 className="font-heading md:text-lg" weight="medium" tone="content">
              <FormattedMessage {...messages.sourceFilesHeading} />
            </TypographyH2>
            {!sourceFilesExpanded ? (
              <Button size="sm" variant="outline" onClick={() => setSourceFilesExpanded(true)}>
                <FormattedMessage {...messages.showSourceFiles} />
              </Button>
            ) : null}
          </Row>
          {sourceFilesExpanded ? (
            renderSourceFiles({ job, organizationSlug, projectId })
          ) : (
            <Box tagName="p" textSize="small" textTone="subtle" paddingTop="1.5u">
              <FormattedMessage {...messages.sourceFilesCollapsedHint} />
            </Box>
          )}
        </Box>
      ) : null}

      {showAgentActions && visibleActions.length > 0 ? (
        <Box
          display="flex"
          flexDirection="column"
          spacing="2u"
          tagName="section"
          borderRadius="medium"
          border="standard"
          background="muted"
          padding="2.5u"
        >
          <TypographyH2 className="font-heading md:text-lg" weight="medium" tone="content">
            <FormattedMessage {...messages.agentActionsHeading} />
          </TypographyH2>
          <Row spacing="1u" wrap="wrap" constrainChildren={false}>
            {visibleActions.map((action: ProviderActionAvailability) => (
              <Button
                key={action.id}
                size="sm"
                variant={action.id === "push_approved_changes" ? "outline" : "default"}
                disabled={!action.enabled || Boolean(pendingActionId) || !onStartAgentRun}
                disabledReason={action.enabled ? undefined : action.disabledReason}
                onClick={() => onStartAgentRun?.(action.id)}
              >
                {createElement(actionIcon(action.id), {})}
                {pendingActionId === action.id ? (
                  <FormattedMessage {...messages.starting} />
                ) : (
                  action.label
                )}
              </Button>
            ))}
          </Row>
        </Box>
      ) : null}

      {renderDiffReview
        ? renderDiffReview({
            agentRuns,
            agentRunsLoading,
            jobId,
            organizationSlug,
          })
        : null}

      <Box
        tagName="section"
        borderRadius="medium"
        border="standard"
        background="muted"
        padding="2.5u"
      >
        <TypographyH2 className="font-heading md:text-lg" weight="medium" tone="content">
          <FormattedMessage {...messages.agentActivityHeading} />
        </TypographyH2>
        {agentRunsLoading ? (
          <Box paddingTop="2u">
            <Skeleton height={20} width="full" />
          </Box>
        ) : null}
        {agentRunsError ? (
          <Box tagName="p" textSize="small" textTone="critical" paddingTop="2u">
            {agentRunsError instanceof Error ? (
              agentRunsError.message
            ) : (
              <FormattedMessage {...messages.unableToLoadAgentRuns} />
            )}
          </Box>
        ) : null}
        {agentRuns && agentRuns.length > 0 ? (
          <Box paddingTop="2u">
            <List spacing="1u">
              {agentRuns.map((run) => {
                const hasProposals = agentRunHasReviewableProposals({
                  kind: run.kind,
                  status: run.status,
                  changedItems: run.changedItems,
                });
                const proposedCount =
                  typeof run.outputSummary.proposedCount === "number"
                    ? run.outputSummary.proposedCount
                    : run.changedItems.length;
                const translationMemoryUsage = parseTranslationMemoryUsageFromOutputSummary(
                  run.outputSummary,
                );
                const translationMemoryMatchCount =
                  countTranslationMemoryMatchesInUsage(translationMemoryUsage);
                const glossaryUsage = parseGlossaryUsageFromOutputSummary(run.outputSummary);
                const glossaryMatchCount = countGlossaryMatchesInUsage(glossaryUsage);

                return (
                  <Box
                    tagName="li"
                    key={run.id}
                    display="flex"
                    flexWrap="wrap"
                    alignY="center"
                    alignX="spaceBetween"
                    spacing="1u"
                    borderRadius="standard"
                    border="standard"
                    background="muted"
                    paddingX="1.5u"
                    paddingY="1u"
                  >
                    <Box minWidth="0">
                      <p className="text-sm font-medium capitalize text-foreground">
                        {run.kind.replaceAll("_", " ")}
                      </p>
                      <Text size="xsmall" tone="subtle">
                        {[
                          intl.formatMessage(messages.startedAt, {
                            date: formatJobDetailDate(run.createdAt, intl),
                          }),
                          hasProposals
                            ? intl.formatMessage(messages.proposalsCount, {
                                count: proposedCount,
                              })
                            : null,
                          translationMemoryMatchCount > 0
                            ? intl.formatMessage(messages.tmMatchesCount, {
                                count: translationMemoryMatchCount,
                              })
                            : null,
                          glossaryMatchCount > 0
                            ? intl.formatMessage(messages.glossaryMatchesCount, {
                                count: glossaryMatchCount,
                              })
                            : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </Text>
                    </Box>
                    <Row
                      spacing="1u"
                      alignY="center"
                      wrap="wrap"
                      constrainChildren={false}
                      width="auto"
                    >
                      {hasProposals ? (
                        <Badge variant="outline">
                          <FormattedMessage {...messages.reviewProposals} />
                        </Badge>
                      ) : null}
                      <Badge
                        intent={agentRunTone(run.status)}
                        appearance="muted"
                        capitalization="capitalize"
                      >
                        {run.status}
                      </Badge>
                    </Row>
                  </Box>
                );
              })}
            </List>
          </Box>
        ) : null}
        {agentRuns && agentRuns.length === 0 ? (
          <Box tagName="p" textSize="small" textTone="subtle" paddingTop="2u">
            <FormattedMessage {...messages.noAgentRunsYet} />
          </Box>
        ) : null}
      </Box>
    </>
  );
}
